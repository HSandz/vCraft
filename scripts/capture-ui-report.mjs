/**
 * Chụp ảnh toàn bộ màn hình công khai, xác thực và mọi vai trò trên bản build production
 * kèm dữ liệu demo thực (CSDL `_e2e` cô lập), thu thập chỉ số UI/UX và tạo HTML report
 * tự chứa tại `reports/ui-review/index.html`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { e2eDatabaseUrl, e2eUploadsDir } from './e2e-database.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT_DIR = join(ROOT, 'reports', 'ui-review');
const SHOTS_DIR = join(OUT_DIR, 'screenshots');
const MANIFEST_PATH = join(OUT_DIR, 'manifest.json');
const HTML_PATH = join(OUT_DIR, 'index.html');
// CSDL `_e2e` luôn được seed bằng mật khẩu demo mặc định (scripts/e2e-prepare.mjs), không phụ thuộc .env.
// Khi chụp một máy chủ khác bằng `--url`, truyền mật khẩu của bộ demo ở đó qua UI_REPORT_PASSWORD.
const DEMO_PASSWORD = process.env.UI_REPORT_PASSWORD || 'Demo12345';

/** Tài khoản đại diện từng vai trò. `--showcase` dùng khách, vườn và nhân viên của bộ trình diễn 13 tháng. */
const showcase = process.argv.includes('--showcase');
const demoEmail = (key) => `${key}@demo.vbloom.example`;
const ACCOUNTS = showcase
  ? {
      buyer: demoEmail('khach'),
      farm: demoEmail('nhavuon'),
      retailFarm: demoEmail('hongleo'),
      disputeFarm: demoEmail('cattuongdung'),
      pendingFarm: demoEmail('hoso1'),
      staff: demoEmail('nhanvien'),
    }
  : {
      buyer: demoEmail('khachmua1'),
      farm: demoEmail('vuoncuclam'),
      retailFarm: demoEmail('hongbahanh'),
      disputeFarm: demoEmail('vuonlycothu'),
      pendingFarm: demoEmail('vuonhoamoi'),
      staff: demoEmail('nhanvien-ui'),
    };

// Khóa cố định của báo cáo cục bộ: mã nhận hàng do bước seed trình diễn niêm phong phải mở được khi chụp.
const REPORT_KEY = createHash('sha256').update('vbloom-ui-report').digest('base64');

// Ảnh QR giả cho bảng chuyển khoản SePay: báo cáo không gọi qr.sepay.vn để chụp ổn định và không cần mạng ngoài.
const FAKE_QR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" shape-rendering="crispEdges"><rect width="240" height="240" fill="#fff"/><path fill="#111" d="M16 16h64v64H16zM160 16h64v64h-64zM16 160h64v64H16zM96 96h16v16H96zM128 112h16v32h-16zM96 144h32v16H96zM160 128h16v16h-16zM192 160h32v16h-32zM176 192h16v32h-16zM96 32h16v16H96zM112 64h16v16h-16z"/></svg>`;
const FAKE_TILE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#ebe7dc"/><path d="M0 128h256M128 0v256" stroke="#dcd6c6" stroke-width="1"/><path d="M0 64h256M0 192h256M64 0v256M192 0v256" stroke="#e4dfd1" stroke-width="1"/></svg>`;

function parseArgs(argv) {
  const opts = {
    only: '',
    build: true,
    seed: true,
    port: 3105,
    url: '',
    concurrency: 5,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-build') opts.build = false;
    else if (arg === '--no-seed') opts.seed = false;
    else if (arg === '--only' && argv[i + 1]) opts.only = argv[++i];
    else if (arg.startsWith('--only=')) opts.only = arg.slice(7);
    else if (arg === '--port' && argv[i + 1]) opts.port = Number(argv[++i]);
    else if (arg.startsWith('--port=')) opts.port = Number(arg.slice(7));
    else if (arg === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (arg.startsWith('--url=')) opts.url = arg.slice(6);
    else if (arg === '--concurrency' && argv[i + 1]) opts.concurrency = Number(argv[++i]);
    else if (arg.startsWith('--concurrency=')) opts.concurrency = Number(arg.slice(14));
  }
  opts.concurrency = Math.max(1, Math.floor(opts.concurrency) || 1);
  return opts;
}

function runSync(cmd, args, env = process.env) {
  const res = spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`Command failed: ${cmd} ${args.join(' ')}`);
  }
}

async function waitForHealth(baseUrl, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // ignore until server listens
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`API server at ${baseUrl} did not become healthy within ${timeoutMs}ms`);
}

function startServer(port) {
  const databaseUrl = e2eDatabaseUrl(process.env, { compareEnv: false });
  const mailpitSmtpPort = process.env.MAILPIT_SMTP_PORT || '1025';
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PAYMENT_SANDBOX: 'true',
    TWO_FACTOR_KEY: REPORT_KEY,
    HOST: '127.0.0.1',
    PORT: String(port),
    TRUST_PROXY_HOPS: '1',
    DATABASE_URL: databaseUrl,
    UPLOADS_DIR: e2eUploadsDir,
    MEDIA_S3_BUCKET: '',
    PUBLIC_BASE_URL: baseUrl,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: mailpitSmtpPort,
    SMTP_SECURE: 'false',
    SMTP_FROM: 'vBloom <no-reply@vbloom.example>',
    // Bật SePay (tài khoản giả) để chụp được bảng chuyển khoản; không có giao dịch thật nào xảy ra.
    SEPAY_WEBHOOK_API_KEY: 'ui-report-sepay-webhook-key-0123',
    SEPAY_BANK_CODE: 'VPBank',
    SEPAY_ACCOUNT_NUMBER: '0123456789',
    SEPAY_ACCOUNT_NAME: 'CONG TY DEMO VBLOOM',
  };
  const entry = join(ROOT, 'apps', 'api', 'dist', 'main.js');
  const child = spawn(process.execPath, [entry], {
    cwd: join(ROOT, 'apps', 'api'),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (chunk) => {
    const line = chunk.toString().trim();
    if (line.includes('ERROR') || line.includes('Listening')) {
      console.log(`[api] ${line}`);
    }
  });
  child.stderr?.on('data', (chunk) => {
    const line = chunk.toString().trim();
    if (line) console.error(`[api:err] ${line}`);
  });
  return { child, baseUrl };
}

class ApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
    // Như tests/e2e/fixtures.ts: mỗi client một IP giả qua proxy tin cậy (TRUST_PROXY_HOPS=1), để chạy
    // báo cáo nhiều lần liên tiếp không chạm giới hạn đăng nhập 30 lần/15 phút/IP lưu trong CSDL.
    const [a, b, c] = randomBytes(3);
    this.forwardedFor = `10.${a}.${b}.${c}`;
  }

  _cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  _storeCookies(headers) {
    const raw = headers.getSetCookie ? headers.getSetCookie() : [];
    for (const entry of raw) {
      const pair = entry.split(';')[0];
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const name = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (val) this.cookies.set(name, val);
        else this.cookies.delete(name);
      }
    }
  }

  async req(method, path, body) {
    const headers = { Accept: 'application/json', 'X-Forwarded-For': this.forwardedFor };
    if (method !== 'GET' && method !== 'HEAD') {
      headers['X-vCraft-Request'] = '1';
      headers['Idempotency-Key'] = randomUUID();
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const cookie = this._cookieHeader();
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this._storeCookies(res.headers);
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { ok: res.ok, status: res.status, body: json };
  }

  get(path) {
    return this.req('GET', path);
  }

  post(path, body) {
    return this.req('POST', path, body);
  }

  put(path, body) {
    return this.req('PUT', path, body);
  }

  async login(email, password) {
    const res = await this.post('/api/auth/login', { email, password });
    if (!res.ok) {
      throw new Error(`Login failed for ${email}: HTTP ${res.status} ${JSON.stringify(res.body)}`);
    }
    return res.body;
  }
}

async function addStaffAccount(baseUrl, farmOwner) {
  const staffAccount = new ApiClient(baseUrl);
  const staffRegister = await staffAccount.post('/api/auth/register', {
    email: ACCOUNTS.staff,
    password: DEMO_PASSWORD,
    fullName: 'Nguyễn Thị Lan (Nhân viên vườn)',
    privacyConsent: true,
  });
  // Chạy lại với `--no-seed`: tài khoản đã có sẵn nên đăng ký bị từ chối (409/422), không phải lỗi.
  if (!staffRegister.ok && ![409, 422].includes(staffRegister.status)) {
    console.warn(`Warning registering UI staff account: ${staffRegister.status}`);
  }
  const staffCreate = await farmOwner.post('/api/artisans/me/staff', {
    email: ACCOUNTS.staff,
    title: 'Nhân viên đóng gói & quét vé',
  });
  if (!staffCreate.ok && staffCreate.status !== 409) {
    console.warn(`Warning adding UI staff member: ${staffCreate.status}`);
  }
}

async function resolveSampleData(baseUrl) {
  const guest = new ApiClient(baseUrl);
  const [productsRes, retailProdsRes, artisansRes, toursRes, newsRes] = await Promise.all([
    guest.get('/api/products?pageSize=20'),
    guest.get('/api/products?channel=retail&pageSize=20'),
    guest.get('/api/artisans?pageSize=20'),
    guest.get('/api/tour-experiences'),
    guest.get('/api/news?pageSize=10'),
  ]);

  const products = productsRes.body?.items ?? [];
  const retailProds = retailProdsRes.body?.items ?? [];
  const primaryProductSlug =
    retailProds[0]?.slug ||
    products.find((p) => p.slug === 'cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam')?.slug ||
    products[0]?.slug ||
    'cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam';

  const artisanItems = artisansRes.body?.items ?? [];
  const primaryFarmSlug =
    artisanItems.find((a) => a.slug === 'vuon-cuc-ong-lam')?.slug ||
    artisanItems[0]?.slug ||
    'vuon-cuc-ong-lam';

  // Fetch 2 retail variants from 2 different farms to populate carts cleanly
  const sampleCartItems = [];
  const seenFarms = new Set();
  for (const item of [...retailProds, ...products].slice(0, 15)) {
    const detail = await guest.get(`/api/products/${item.slug}`);
    const prod = detail.body;
    if (!prod || !Array.isArray(prod.variants)) continue;
    const farmSlug = prod.artisan?.slug || item.artisanSlug || '';
    const v = prod.variants.find((x) => x.isActive && Number(x.retailPrice) > 0 && x.stockQty > 0);
    if (v && (!farmSlug || !seenFarms.has(farmSlug))) {
      seenFarms.add(farmSlug);
      sampleCartItems.push({ variantId: v.id, quantity: 1 });
      if (sampleCartItems.length >= 2) break;
    }
  }

  // Fallback batch code from product detail or farm detail
  const prodDetail = await guest.get(`/api/products/${primaryProductSlug}`);
  const sampleBatchCode = prodDetail.body?.batches?.[0]?.code || null;

  const tourItems = toursRes.body?.items ?? [];
  const sampleTourSlug = tourItems[0]?.slug || tourItems[0]?.id || null;

  const newsItems = newsRes.body?.items ?? [];
  const sampleNewsSlug = newsItems[0]?.slug || null;

  // Buyer resolution & cart seeding
  const buyer = new ApiClient(baseUrl);
  await buyer.login(ACCOUNTS.buyer, DEMO_PASSWORD);
  for (const ci of sampleCartItems) {
    await buyer.put('/api/cart/items', ci);
  }
  const [
    buyerRfqs,
    buyerOrders,
    buyerRetail,
    buyerTours,
    buyerDisputes,
    buyerRetailDisputes,
    buyerInbox,
  ] = await Promise.all([
    buyer.get('/api/quotation-requests?pageSize=20'),
    buyer.get('/api/orders?pageSize=20'),
    buyer.get('/api/retail-orders'),
    buyer.get('/api/tour-bookings'),
    buyer.get('/api/disputes?as=buyer'),
    buyer.get('/api/retail-disputes?as=buyer'),
    buyer.get('/api/inbox'),
  ]);

  const rfqList = buyerRfqs.body?.items ?? [];
  const preferredRfq = rfqList.find((r) => r.status === 'bidding') || rfqList[0];
  const sampleRfqId = preferredRfq?.id || null;

  const orderList = buyerOrders.body?.items ?? [];
  const sampleBuyerOrderId =
    orderList.find((o) => o.status === 'delivered' || o.status === 'awaiting_deposit')?.id ||
    orderList[0]?.id ||
    null;

  const retailList = [...(buyerRetail.body?.items ?? [])];
  // Tình huống hộp mẫu và đã hoàn có thể nằm xa hơn trang đầu sau khi seed 13 tháng.
  for (let page = 2; retailList.length < buyerRetail.body?.total; page += 1) {
    if (
      retailList.some((o) => o.isSampleOrder && o.status === 'completed') &&
      retailList.some((o) => o.status === 'refunded')
    )
      break;
    const next = await buyer.get(`/api/retail-orders?page=${page}`);
    if (!next.body?.items?.length || next.body.page !== page) break;
    retailList.push(...next.body.items);
  }
  const sampleRetailOrderId =
    retailList.find((o) => o.isSampleOrder && o.status === 'completed')?.id ||
    retailList[0]?.id ||
    null;

  const tourBookings = buyerTours.body?.items ?? [];
  const sampleTourCode =
    tourBookings.find((b) => b.status === 'confirmed')?.code || tourBookings[0]?.code || null;

  // Một vé tham quan chờ thanh toán qua SePay để chụp bảng chuyển khoản (ngân hàng, số tiền, nội dung, QR).
  let sampleSepayTourCode = null;
  const sepayTour = sampleTourSlug
    ? await guest.get(`/api/tour-experiences/${sampleTourSlug}`)
    : null;
  const sepaySlot = (sepayTour?.body?.slots ?? []).find((slot) => slot.spotsLeft > 0);
  if (sepaySlot) {
    const booked = await buyer.post(`/api/tour-slots/${sepaySlot.id}/bookings`, {
      guests: 1,
      paymentMethod: 'sepay',
    });
    sampleSepayTourCode = booked.body?.booking?.code || null;
    if (!sampleSepayTourCode)
      console.warn(
        `[ui-report] Không tạo được vé SePay mẫu: HTTP ${booked.status} ${JSON.stringify(booked.body)}`,
      );
  }

  const disputesList = Array.isArray(buyerDisputes.body)
    ? buyerDisputes.body
    : (buyerDisputes.body?.items ?? []);
  const sampleDisputeId = disputesList[0]?.id || null;

  const retailDisputesList = buyerRetailDisputes.body?.items ?? [];
  const sampleRetailDisputeId = retailDisputesList[0]?.id || null;

  const buyerInboxItems = buyerInbox.body?.items ?? [];
  const sampleBuyerThreadId = buyerInboxItems[0]?.id || null;

  // Farm Owner resolution + Staff creation
  const farmOwner = new ApiClient(baseUrl);
  await farmOwner.login(ACCOUNTS.farm, DEMO_PASSWORD);
  // Nhân viên vườn là thành viên thường được chủ vườn thêm bằng email: đăng ký tối thiểu rồi thêm.
  // Bộ trình diễn đã có sẵn nhân viên.
  if (!showcase) await addStaffAccount(baseUrl, farmOwner);
  const farmMe = await farmOwner.get('/api/auth/me');
  const ownFarmSlug = farmMe.body?.user?.farm?.slug;
  const ownProducts = ownFarmSlug
    ? await guest.get(`/api/products?artisan=${encodeURIComponent(ownFarmSlug)}&pageSize=1`)
    : null;
  const primaryOwnProductSlug = ownProducts?.body?.items?.[0]?.slug || null;
  const [
    farmBatches,
    farmInvitations,
    farmOrders,
    farmRetail,
    farmDisputes,
    farmInbox,
    farmRetailClaims,
  ] = await Promise.all([
    farmOwner.get('/api/my/batches?page=1'),
    farmOwner.get('/api/my/invitations?page=1'),
    farmOwner.get('/api/orders?as=farm&pageSize=20'),
    farmOwner.get('/api/my/retail-orders'),
    farmOwner.get('/api/disputes?as=farm'),
    farmOwner.get('/api/inbox'),
    farmOwner.get('/api/retail-disputes?as=farm'),
  ]);
  const farmBatchList = farmBatches.body?.items ?? [];
  const sampleFarmBatchId = farmBatchList[0]?.id || null;
  const fallbackTraceCode =
    sampleBatchCode || farmBatchList.find((batch) => batch.status === 'published')?.code || null;

  const farmInvList = farmInvitations.body?.items ?? [];
  const sampleInvitationId = farmInvList[0]?.id || null;

  const farmOrderList = farmOrders.body?.items ?? [];
  const sampleFarmOrderId =
    farmOrderList.find((order) => order.workStatus === 'in_production')?.id ||
    farmOrderList.find((order) => order.workStatus === 'packed')?.id ||
    farmOrderList[0]?.id ||
    null;

  const farmRetailList = farmRetail.body?.items ?? [];
  const sampleFarmRetailId =
    farmRetailList.find((order) => ['confirmed', 'preparing', 'in_transit'].includes(order.status))
      ?.id ||
    farmRetailList[0]?.id ||
    null;

  const farmDisputeList = Array.isArray(farmDisputes.body)
    ? farmDisputes.body
    : (farmDisputes.body?.items ?? []);
  const sampleFarmDisputeId = farmDisputeList[0]?.id || null;

  const farmInboxList = farmInbox.body?.items ?? [];
  const sampleFarmThreadId = farmInboxList[0]?.id || null;

  // Vườn cúc Ông Lâm không có đơn bán lẻ/khiếu nại trong dữ liệu demo: lấy mẫu từ vườn khác để vẫn
  // chụp được màn chi tiết có dữ liệu thật.
  const retailFarm = new ApiClient(baseUrl);
  await retailFarm.login(ACCOUNTS.retailFarm, DEMO_PASSWORD);
  const retailFarmOrders = await retailFarm.get('/api/my/retail-orders');
  const sampleAltRetailId = retailFarmOrders.body?.items?.[0]?.id || null;
  const disputeFarm = new ApiClient(baseUrl);
  await disputeFarm.login(ACCOUNTS.disputeFarm, DEMO_PASSWORD);
  const disputeFarmList = await disputeFarm.get('/api/disputes?as=farm');
  const sampleAltDisputeId =
    (Array.isArray(disputeFarmList.body) ? disputeFarmList.body : disputeFarmList.body?.items)?.[0]
      ?.id || null;

  // Moderator & Coordinator sample IDs
  const moderator = new ApiClient(baseUrl);
  await moderator.login('moderator@demo.vbloom.example', DEMO_PASSWORD);
  const modArtisans = await moderator.get('/api/admin/artisans?pageSize=20');
  const sampleAdminArtisanId =
    modArtisans.body?.items?.find((a) => a.status === 'pending')?.id ||
    modArtisans.body?.items?.[0]?.id ||
    null;

  const coordinator = new ApiClient(baseUrl);
  await coordinator.login('coordinator@demo.vbloom.example', DEMO_PASSWORD);
  const [coordReqs, coordOrders, coordDisputes, coordInbox] = await Promise.all([
    coordinator.get('/api/admin/quotation-requests?coordination=1&pageSize=20'),
    coordinator.get('/api/orders?pageSize=20'),
    coordinator.get('/api/disputes'),
    coordinator.get('/api/inbox'),
  ]);
  const sampleCoordReqId = coordReqs.body?.items?.[0]?.id || sampleRfqId;
  const sampleAdminOrderId = coordOrders.body?.items?.[0]?.id || sampleBuyerOrderId;
  const coordDisputesList = Array.isArray(coordDisputes.body)
    ? coordDisputes.body
    : (coordDisputes.body?.items ?? []);
  const sampleAdminDisputeId = coordDisputesList[0]?.id || sampleDisputeId;
  const sampleCoordThreadId = coordInbox.body?.items?.[0]?.id || null;

  // Mở dưới quyền quản trị để nhìn được cả ba bên, không ghép dữ liệu từ các phiên.
  const superAdmin = new ApiClient(baseUrl);
  await superAdmin.login('super-admin@demo.vbloom.example', DEMO_PASSWORD);
  const adminInbox = await superAdmin.get('/api/inbox');
  let sampleThreePartyThreadId = null;
  for (const thread of adminInbox.body?.items ?? []) {
    if (thread.contextType !== 'dispute_thread') continue;
    const { body } = await superAdmin.get(`/api/inbox/${thread.id}`);
    const messages = body?.messages ?? [];
    if (
      new Set(messages.map((message) => message.senderId)).size >= 3 &&
      messages.some((message) => message.senderRole && message.senderRole !== 'member')
    ) {
      sampleThreePartyThreadId = thread.id;
      break;
    }
  }

  const roleClients = new Map([
    [ACCOUNTS.buyer, buyer],
    [ACCOUNTS.farm, farmOwner],
    ['moderator@demo.vbloom.example', moderator],
    ['coordinator@demo.vbloom.example', coordinator],
    ['super-admin@demo.vbloom.example', superAdmin],
    [ACCOUNTS.retailFarm, retailFarm],
    [ACCOUNTS.disputeFarm, disputeFarm],
  ]);

  if (sampleCartItems.length > 0) {
    for (const ci of sampleCartItems) {
      await guest.put('/api/cart/items', ci);
    }
  }

  return {
    guestCookies: [...guest.cookies.entries()],
    roleClients,
    sampleCartItems,
    primaryProductSlug,
    primaryOwnProductSlug,
    primaryFarmSlug,
    sampleBatchCode: fallbackTraceCode,
    sampleTourSlug,
    sampleNewsSlug,
    sampleRfqId,
    sampleBuyerOrderId,
    sampleRetailOrderId,
    sampleRefundedRetailId: retailList.find((order) => order.status === 'refunded')?.id ?? null,
    sampleThreePartyThreadId,
    sampleTourCode,
    sampleSepayTourCode,
    sampleDisputeId,
    sampleRetailDisputeId,
    sampleBuyerThreadId,
    sampleFarmBatchId,
    sampleInvitationId,
    sampleFarmOrderId,
    sampleFarmRetailId,
    sampleFarmDisputeId,
    sampleFarmRetailClaimId: farmRetailClaims.body?.items?.[0]?.id ?? null,
    sampleFarmThreadId,
    sampleAltRetailId,
    sampleAltDisputeId,
    sampleAdminArtisanId,
    sampleCoordReqId,
    sampleAdminOrderId,
    sampleAdminDisputeId,
    sampleCoordThreadId,
  };
}

function buildRoleConfigs(samples) {
  // `email` riêng cho một màn hình ghi đè tài khoản của vai trò (dùng khi dữ liệu mẫu nằm ở vườn khác).
  const item = (id, title, path, note = '', email = undefined) => ({
    id,
    title,
    path,
    note,
    email,
  });

  const roles = [
    {
      roleId: 'public',
      roleLabel: 'Public / Guest',
      email: null,
      seedGuestCart: true,
      screens: [
        item('pub-home', 'Trang chủ', '/'),
        item('pub-catalog', 'Chợ hoa', '/hoa'),
        item('pub-catalog-retail', 'Chợ hoa · Mua lẻ', '/hoa?kenh=retail'),
        item('pub-catalog-wholesale', 'Chợ hoa · Mua sỉ', '/hoa?kenh=wholesale'),
        item('pub-catalog-sample', 'Chợ hoa · Hộp mẫu', '/hoa?kenh=sample'),
        item('pub-product', 'Chi tiết sản phẩm', `/hoa/${samples.primaryProductSlug}`),
        item('pub-artisans', 'Danh sách nhà vườn', '/nha-vuon'),
        item('pub-artisan-store', 'Gian hàng nhà vườn', `/nha-vuon/${samples.primaryFarmSlug}`),
        item(
          'pub-store-visit',
          'Gian hàng · Lịch đón',
          `/nha-vuon/${samples.primaryFarmSlug}?muc=lich-don`,
        ),
        item(
          'pub-store-journal',
          'Gian hàng · Nhật ký',
          `/nha-vuon/${samples.primaryFarmSlug}?muc=nhat-ky`,
        ),
        item(
          'pub-store-reviews',
          'Gian hàng · Đánh giá',
          `/nha-vuon/${samples.primaryFarmSlug}?muc=danh-gia`,
        ),
        item('pub-map', 'Bản đồ làng hoa & trải nghiệm', '/ban-do'),
        item('pub-village', 'Làng hoa Tây Tựu', '/lang-hoa'),
        item('pub-tours', 'Danh sách trải nghiệm', '/trai-nghiem'),
        ...(samples.sampleTourSlug
          ? [
              item(
                'pub-tour',
                'Chi tiết trải nghiệm tham quan',
                `/trai-nghiem/${samples.sampleTourSlug}`,
              ),
            ]
          : []),
        item('pub-lookup', 'Tra cứu lô hoa', '/tra-cuu'),
        ...(samples.sampleBatchCode
          ? [item('pub-trace', 'Trang truy xuất lô QR', `/lo/${samples.sampleBatchCode}`)]
          : []),
        item('pub-prices', 'Bảng giá sỉ tham khảo', '/gia-hoa'),
        item('pub-news', 'Tin tức làng hoa', '/tin-tuc'),
        ...(samples.sampleNewsSlug
          ? [item('pub-news-detail', 'Chi tiết tin tức', `/tin-tuc/${samples.sampleNewsSlug}`)]
          : []),
        item('pub-credits', 'Nguồn ảnh', '/nguon-anh'),
        item('pub-cart', 'Giỏ hàng khách vãng lai', '/gio-hang', '2 nhà vườn demo'),
        item('pub-404', 'Trang không tồn tại (404)', '/duong-dan-khong-ton-tai'),
      ],
    },
    {
      roleId: 'auth',
      roleLabel: 'Auth (Khách chưa đăng nhập)',
      email: null,
      screens: [
        item('auth-login', 'Đăng nhập', '/dang-nhap'),
        item('auth-register', 'Đăng ký thành viên (một form)', '/dang-ky'),
        item(
          'auth-open-farm-redirect',
          'Mở nhà vườn khi chưa đăng nhập (về đăng nhập)',
          '/mo-nha-vuon',
        ),
        item(
          'auth-old-apply',
          'Liên kết đăng ký vườn cũ (chuyển qua Mở nhà vườn)',
          '/dang-ky/nha-vuon',
        ),
        item('auth-forgot', 'Quên mật khẩu', '/quen-mat-khau'),
        item('auth-reset', 'Đặt lại mật khẩu', '/dat-lai-mat-khau'),
        item('auth-verify', 'Xác minh email', '/xac-minh-email'),
      ],
    },
    {
      roleId: 'buyer',
      roleLabel: 'Member (Thành viên chưa có nhà vườn)',
      email: ACCOUNTS.buyer,
      screens: [
        item('buyer-dash', 'Bảng điều khiển thành viên', '/khach-hang'),
        item('buyer-open-farm', 'Mở nhà vườn (nộp hồ sơ)', '/mo-nha-vuon'),
        item('buyer-cart', 'Giỏ hàng đã đăng nhập', '/gio-hang'),
        item('buyer-checkout', 'Thanh toán nhiều nhà vườn', '/thanh-toan'),
        item('buyer-rfqs', 'Danh sách YCBG sỉ', '/yeu-cau-bao-gia'),
        item('buyer-rfq-new', 'Tạo YCBG sỉ mới', '/yeu-cau-bao-gia/tao'),
        ...(samples.sampleRfqId
          ? [
              item(
                'buyer-rfq-detail',
                'Chi tiết YCBG & tự chia đơn',
                `/yeu-cau-bao-gia/${samples.sampleRfqId}`,
              ),
            ]
          : []),
        item('buyer-orders', 'Danh sách đơn sỉ', '/don-hang'),
        ...(samples.sampleBuyerOrderId
          ? [
              item(
                'buyer-order-detail',
                'Chi tiết đơn sỉ & ký quỹ',
                `/don-hang/${samples.sampleBuyerOrderId}`,
              ),
            ]
          : []),
        item('buyer-retail', 'Danh sách đơn bán lẻ / mẫu', '/don-mua'),
        ...(samples.sampleRefundedRetailId
          ? [
              item(
                'buyer-refunded-detail',
                'Đối chiếu khoản hoàn của đơn lẻ',
                `/don-mua/${samples.sampleRefundedRetailId}`,
              ),
            ]
          : []),
        ...(samples.sampleRetailOrderId
          ? [
              item(
                'buyer-retail-detail',
                'Chi tiết đơn bán lẻ / mẫu',
                `/don-mua/${samples.sampleRetailOrderId}`,
              ),
            ]
          : []),
        item('buyer-tours', 'Vé tham quan của tôi', '/ve-tham-quan'),
        ...(samples.sampleTourCode
          ? [
              item(
                'buyer-tour-detail',
                'Chi tiết vé QR tham quan',
                `/ve-tham-quan/${samples.sampleTourCode}`,
              ),
            ]
          : []),
        ...(samples.sampleSepayTourCode
          ? [
              item(
                'buyer-tour-sepay',
                'Vé chờ thanh toán SePay (bảng chuyển khoản)',
                `/ve-tham-quan/${samples.sampleSepayTourCode}`,
              ),
            ]
          : []),
        item('buyer-disputes', 'Khiếu nại đơn sỉ', '/khieu-nai'),
        ...(samples.sampleDisputeId
          ? [
              item(
                'buyer-dispute-detail',
                'Chi tiết khiếu nại đơn sỉ',
                `/khieu-nai/${samples.sampleDisputeId}`,
              ),
            ]
          : []),
        item('buyer-retail-disputes', 'Khiếu nại đơn bán lẻ', '/khieu-nai/ban-le'),
        ...(samples.sampleRetailDisputeId
          ? [
              item(
                'buyer-retail-dispute-detail',
                'Chi tiết khiếu nại bán lẻ',
                `/khieu-nai/ban-le/${samples.sampleRetailDisputeId}`,
              ),
            ]
          : []),
        item('buyer-inbox', 'Hộp thư', '/hop-thu'),
        ...(samples.sampleBuyerThreadId
          ? [item('buyer-thread', 'Chi tiết hội thoại', `/hop-thu/${samples.sampleBuyerThreadId}`)]
          : []),
        item('buyer-notif', 'Thông báo', '/thong-bao'),
        item('buyer-account', 'Tài khoản, 2FA & NĐ 13', '/tai-khoan'),
        item('buyer-refunds', 'Hoàn tiền & tài khoản nhận', '/tai-khoan?muc=hoan-tien'),
      ],
    },
    {
      roleId: 'artisan',
      roleLabel: 'Member có nhà vườn (chủ vườn, Kênh nhà vườn)',
      email: ACCOUNTS.farm,
      screens: [
        item('farm-member-home', 'Khu mua hàng của chủ vườn (có nút Kênh nhà vườn)', '/khach-hang'),
        item('farm-open-farm', 'Mở nhà vườn khi đã có vườn (chuyển về hồ sơ)', '/mo-nha-vuon'),
        ...(samples.primaryOwnProductSlug
          ? [
              item(
                'farm-own-product',
                'Sản phẩm của chính nhà vườn (ghi chú thay nút mua)',
                `/hoa/${samples.primaryOwnProductSlug}`,
              ),
            ]
          : []),
        item('farm-overview', 'Tổng quan nhà vườn', '/quan-ly'),
        item('farm-analytics', 'Thống kê doanh thu & vận hành', '/quan-ly/thong-ke'),
        item('farm-profile', 'Hồ sơ gian hàng, ngân hàng & nhân viên', '/quan-ly/ho-so'),
        item('farm-profile-anh', 'Hồ sơ vườn: Ảnh nhà vườn', '/quan-ly/ho-so?muc=anh'),
        item('farm-profile-vi-tri', 'Hồ sơ vườn: Vị trí vườn', '/quan-ly/ho-so?muc=vi-tri'),
        item('farm-profile-ngan-hang', 'Hồ sơ vườn: Ngân hàng', '/quan-ly/ho-so?muc=ngan-hang'),
        item('farm-profile-nhan-vien', 'Hồ sơ vườn: Nhân viên', '/quan-ly/ho-so?muc=nhan-vien'),
        item('farm-profile-lich', 'Hồ sơ vườn: Đón khách', '/quan-ly/ho-so?muc=lich'),
        item('farm-profile-chung-nhan', 'Hồ sơ vườn: Chứng nhận', '/quan-ly/ho-so?muc=chung-nhan'),
        item('farm-products', 'Quản lý sản phẩm & biến thể', '/quan-ly/san-pham'),
        item('farm-batches', 'Danh sách lô trồng & sản lượng', '/quan-ly/lo'),
        item('farm-batches-board', 'Bảng giai đoạn canh tác', '/quan-ly/lo?xem=bang'),
        item('farm-batch-new', 'Tạo lô hoa', '/quan-ly/lo?tao=1'),
        ...(samples.sampleFarmBatchId
          ? [
              item(
                'farm-batch-detail',
                'Chi tiết lô & nhật ký QR',
                `/quan-ly/lo/${samples.sampleFarmBatchId}`,
              ),
            ]
          : []),
        item('farm-invitations', 'Yêu cầu báo giá nhận được', '/quan-ly/yeu-cau-nhan-duoc'),
        ...(samples.sampleInvitationId
          ? [
              item(
                'farm-inv-detail',
                'Báo giá & phản hồi chỉnh sửa',
                `/quan-ly/yeu-cau-nhan-duoc/${samples.sampleInvitationId}`,
              ),
            ]
          : []),
        item('farm-orders', 'Phần việc đơn sỉ', '/quan-ly/phan-viec'),
        ...(samples.sampleFarmOrderId
          ? [
              item(
                'farm-order-detail',
                'Chi tiết phần việc & lập chuyến',
                `/quan-ly/phan-viec/${samples.sampleFarmOrderId}`,
              ),
            ]
          : []),
        item('farm-retail', 'Quản lý đơn bán lẻ & mẫu', '/quan-ly/don-ban-le'),
        ...(samples.sampleFarmRetailId
          ? [
              item(
                'farm-retail-detail',
                'Chi tiết đơn bán lẻ (nhà vườn)',
                `/quan-ly/don-ban-le/${samples.sampleFarmRetailId}`,
              ),
            ]
          : []),
        item('farm-wallet', 'Ví nhà vườn & rút tiền', '/quan-ly/vi-tien'),
        item('farm-ledger', 'Ký quỹ và phí theo đơn', '/quan-ly/vi-tien?muc=ky-quy'),
        item('farm-tourism', 'Đón khách và soát vé', '/quan-ly/tham-quan'),
        item('farm-tourism-schedule', 'Chương trình và lịch đón', '/quan-ly/tham-quan?muc=lich'),
        item('farm-reviews', 'Đánh giá từ khách hàng', '/quan-ly/danh-gia'),
        item('farm-disputes', 'Khiếu nại của nhà vườn', '/quan-ly/khieu-nai'),
        ...(samples.sampleFarmRetailClaimId
          ? [
              item(
                'farm-retail-claim',
                'Khiếu nại bán lẻ của vườn',
                `/quan-ly/khieu-nai/ban-le/${samples.sampleFarmRetailClaimId}`,
              ),
            ]
          : []),
        ...(samples.sampleFarmDisputeId
          ? [
              item(
                'farm-dispute-detail',
                'Chi tiết khiếu nại (nhà vườn)',
                `/quan-ly/khieu-nai/${samples.sampleFarmDisputeId}`,
              ),
            ]
          : []),
        item('farm-shipments', 'Chuyến giao của nhà vườn', '/giao-hang'),
        item('farm-inbox', 'Hộp thư nhà vườn', '/hop-thu'),
        ...(samples.sampleFarmThreadId
          ? [
              item(
                'farm-thread',
                'Chi tiết hội thoại (nhà vườn)',
                `/hop-thu/${samples.sampleFarmThreadId}`,
              ),
            ]
          : []),
        item('farm-notif', 'Thông báo nhà vườn', '/thong-bao'),
        item('farm-account', 'Tài khoản & bảo mật', '/tai-khoan'),
      ],
    },
    {
      roleId: 'artisan_alt',
      roleLabel: 'Member có nhà vườn (vườn khác: đơn lẻ & khiếu nại)',
      email: null,
      screens: [
        ...(samples.sampleAltRetailId
          ? [
              item(
                'alt-retail',
                'Đơn bán lẻ có dữ liệu',
                '/quan-ly/don-ban-le',
                ACCOUNTS.retailFarm.split('.')[0],
                ACCOUNTS.retailFarm,
              ),
              item(
                'alt-retail-detail',
                'Chi tiết đơn bán lẻ (nhà vườn)',
                `/quan-ly/don-ban-le/${samples.sampleAltRetailId}`,
                ACCOUNTS.retailFarm.split('.')[0],
                ACCOUNTS.retailFarm,
              ),
            ]
          : []),
        ...(samples.sampleAltDisputeId
          ? [
              item(
                'alt-disputes',
                'Khiếu nại có dữ liệu',
                '/quan-ly/khieu-nai',
                ACCOUNTS.disputeFarm.split('.')[0],
                ACCOUNTS.disputeFarm,
              ),
              item(
                'alt-dispute-detail',
                'Chi tiết khiếu nại (nhà vườn)',
                `/quan-ly/khieu-nai/${samples.sampleAltDisputeId}`,
                ACCOUNTS.disputeFarm.split('.')[0],
                ACCOUNTS.disputeFarm,
              ),
            ]
          : []),
      ],
    },
    {
      roleId: 'farm_pending',
      roleLabel: 'Member có nhà vườn chờ duyệt',
      email: ACCOUNTS.pendingFarm,
      screens: [
        item('pending-home', 'Khu mua hàng khi vườn chờ duyệt', '/khach-hang'),
        item('pending-profile', 'Hồ sơ chờ duyệt (Kênh nhà vườn)', '/quan-ly/ho-so'),
        item('pending-products', 'Sản phẩm bị chuyển về hồ sơ', '/quan-ly/san-pham'),
        item('pending-inbox', 'Hộp thư khi chờ duyệt', '/hop-thu'),
        item('pending-cart', 'Giỏ hàng vẫn dùng được', '/gio-hang'),
        item('pending-rfq', 'Yêu cầu báo giá vẫn dùng được', '/yeu-cau-bao-gia'),
      ],
    },
    {
      roleId: 'rejected',
      roleLabel: 'Nhà vườn bị từ chối',
      email: demoEmail('hoavuonpho'),
      screens: [item('rejected-profile', 'Hồ sơ cần bổ sung và nộp lại', '/quan-ly/ho-so')],
    },
    {
      roleId: 'suspended',
      roleLabel: 'Nhà vườn tạm ngưng',
      email: demoEmail('vuonhongxua'),
      screens: [item('suspended-profile', 'Hồ sơ nhà vườn tạm ngưng', '/quan-ly/ho-so')],
    },
    {
      roleId: 'artisan_staff',
      roleLabel: 'Member là nhân viên vườn (Kênh nhà vườn, bớt mục chủ)',
      email: ACCOUNTS.staff,
      screens: [
        item('staff-overview', 'Tổng quan nhân viên vườn', '/quan-ly'),
        item('staff-products', 'Sản phẩm & biến thể', '/quan-ly/san-pham'),
        item('staff-batches', 'Lô trồng & nhật ký', '/quan-ly/lo'),
        item('staff-retail', 'Đơn bán lẻ', '/quan-ly/don-ban-le'),
        item('staff-claims', 'Quyền xem khiếu nại của nhân viên', '/quan-ly/khieu-nai'),
        ...(samples.sampleFarmRetailClaimId
          ? [
              item(
                'staff-retail-claim',
                'Hồ sơ bán lẻ chỉ đọc',
                `/quan-ly/khieu-nai/ban-le/${samples.sampleFarmRetailClaimId}`,
              ),
            ]
          : []),
        item('staff-apply', 'Nhân viên mở liên kết đăng ký vườn', '/mo-nha-vuon'),
        item('staff-inbox', 'Hộp thư nhân viên', '/hop-thu'),
        item('staff-notifications', 'Thông báo nhân viên', '/thong-bao'),
        item('staff-tourism', 'Quét vé tham quan', '/quan-ly/tham-quan'),
        item('staff-account', 'Tài khoản nhân viên', '/tai-khoan'),
      ],
    },
    {
      roleId: 'shipper',
      roleLabel: 'Shipper (Người giao hàng)',
      email: 'shipper@demo.vbloom.example',
      screens: [
        item('shipper-board', 'Bảng kê & chuyến giao hàng', '/giao-hang'),
        item('shipper-notif', 'Thông báo giao hàng', '/thong-bao'),
        item('shipper-account', 'Tài khoản shipper', '/tai-khoan'),
      ],
    },
    {
      roleId: 'moderator',
      roleLabel: 'BQL Moderator (Kiểm duyệt)',
      email: 'moderator@demo.vbloom.example',
      screens: [
        item('mod-overview', 'Tổng quan BQL (Kiểm duyệt)', '/quan-tri'),
        item('mod-artisans', 'Duyệt nhà vườn', '/quan-tri/duyet-nha-vuon'),
        item('mod-changes', 'Đề nghị sửa hồ sơ', '/quan-tri/duyet-nha-vuon?muc=de-nghi'),
        ...(samples.sampleAdminArtisanId
          ? [
              item(
                'mod-artisan-detail',
                'Chi tiết hồ sơ nhà vườn',
                `/quan-tri/duyet-nha-vuon/${samples.sampleAdminArtisanId}`,
              ),
            ]
          : []),
        item('mod-reviews', 'Kiểm duyệt đánh giá', '/quan-tri/danh-gia'),
        item('mod-prices', 'Quản lý bảng giá sỉ', '/quan-tri/gia-hoa'),
        item('mod-categories', 'Quản lý loại hoa', '/quan-tri/loai-hoa'),
        item('mod-landmarks', 'Quản lý điểm chung làng', '/quan-tri/diem-chung'),
        item('mod-batches', 'Quản lý lô & thu hồi QR', '/quan-tri/lo'),
        item('mod-news', 'Quản lý tin tức', '/quan-tri/tin'),
        item('mod-analytics', 'Số liệu (Kiểm duyệt)', '/quan-tri/thong-ke'),
        item('mod-inbox', 'Hộp thư (Kiểm duyệt)', '/hop-thu'),
      ],
    },
    {
      roleId: 'coordinator',
      roleLabel: 'BQL Coordinator (Điều phối)',
      email: 'coordinator@demo.vbloom.example',
      screens: [
        item('coord-overview', 'Tổng quan BQL (Điều phối)', '/quan-tri'),
        item('coord-plans', 'Danh sách điều phối YCBG', '/quan-tri/dieu-phoi'),
        ...(samples.sampleCoordReqId
          ? [
              item(
                'coord-plan-detail',
                'Chi tiết lập phương án cung ứng',
                `/quan-tri/dieu-phoi/${samples.sampleCoordReqId}`,
              ),
            ]
          : []),
        item('coord-orders', 'Giám sát đơn hàng & xe lạnh', '/quan-tri/don-hang'),
        ...(samples.sampleAdminOrderId
          ? [
              item(
                'coord-order-detail',
                'Chi tiết đơn & bảng kê xe lạnh',
                `/quan-tri/don-hang/${samples.sampleAdminOrderId}`,
              ),
            ]
          : []),
        item('coord-retail-orders', 'Đơn bán lẻ toàn làng', '/quan-tri/don-ban-le'),
        item('coord-delivery', 'Giao hàng (Điều phối)', '/giao-hang'),
        item('coord-tour-reports', 'Vé tham quan bị báo', '/quan-tri/ve-tham-quan'),
        item('coord-analytics', 'Số liệu (Điều phối)', '/quan-tri/thong-ke'),
        item('coord-disputes', 'Khiếu nại đơn sỉ', '/quan-tri/phan-anh'),
        item('coord-retail-disputes', 'Khiếu nại bán lẻ', '/khieu-nai/ban-le'),
        ...(samples.sampleAdminDisputeId
          ? [
              item(
                'coord-dispute-detail',
                'Chi tiết hòa giải khiếu nại',
                `/quan-tri/phan-anh/${samples.sampleAdminDisputeId}`,
              ),
            ]
          : []),
        item('coord-inbox', 'Hộp thư hòa giải', '/hop-thu'),
        ...(samples.sampleCoordThreadId
          ? [
              item(
                'coord-thread',
                'Chi tiết hội thoại hòa giải',
                `/hop-thu/${samples.sampleCoordThreadId}`,
              ),
            ]
          : []),
      ],
    },
    {
      roleId: 'finance_admin',
      roleLabel: 'BQL Finance Admin (Tài chính)',
      email: 'finance-admin@demo.vbloom.example',
      screens: [
        item('fin-overview', 'Tổng quan BQL (Tài chính)', '/quan-tri'),
        item('fin-console', 'Đối soát thanh toán, chi trả & GTGT', '/quan-tri/tai-chinh'),
        item('fin-analytics', 'Thống kê tài chính toàn sàn', '/quan-tri/thong-ke'),
        item('fin-disputes', 'Khiếu nại đơn sỉ chờ quyết toán', '/quan-tri/phan-anh'),
        item('fin-retail-disputes', 'Khiếu nại bán lẻ chờ quyết toán', '/khieu-nai/ban-le'),
        item('fin-orders', 'Đơn sỉ (Tài chính)', '/quan-tri/don-hang'),
        item('fin-retail-orders', 'Đơn bán lẻ (Tài chính)', '/quan-tri/don-ban-le'),
        item('fin-refunds', 'Khoản chờ hoàn cho khách', '/quan-tri/tai-chinh?muc=hoan-tien'),
        item('fin-payouts', 'Rút tiền chờ duyệt', '/quan-tri/tai-chinh?muc=rut-tien'),
        item('fin-ledger', 'Sổ giao dịch', '/quan-tri/tai-chinh?muc=giao-dich'),
        item('fin-invoices', 'Hóa đơn GTGT', '/quan-tri/tai-chinh?muc=hoa-don'),
        item('fin-security', 'Xác thực hai bước', '/tai-khoan?muc=bao-mat#xac-thuc-hai-buoc'),
      ],
    },
    {
      roleId: 'super_admin',
      roleLabel: 'BQL Super Admin (Quản trị hệ thống)',
      email: 'super-admin@demo.vbloom.example',
      screens: [
        item('sa-overview', 'Tổng quan (Super Admin)', '/quan-tri'),
        item('sa-analytics', 'Số liệu (Super Admin)', '/quan-tri/thong-ke'),
        item('sa-artisans', 'Nhà vườn (Super Admin)', '/quan-tri/duyet-nha-vuon'),
        item('sa-coordination', 'Điều phối (Super Admin)', '/quan-tri/dieu-phoi'),
        item('sa-orders', 'Đơn sỉ (Super Admin)', '/quan-tri/don-hang'),
        item('sa-retail-orders', 'Đơn bán lẻ (Super Admin)', '/quan-tri/don-ban-le'),
        item('sa-delivery', 'Giao hàng (Super Admin)', '/giao-hang'),
        item('sa-disputes', 'Khiếu nại đơn sỉ (Super Admin)', '/quan-tri/phan-anh'),
        item('sa-retail-disputes', 'Khiếu nại bán lẻ (Super Admin)', '/khieu-nai/ban-le'),
        item('sa-complaints', 'Phản ánh của khách (Super Admin)', '/quan-tri/phan-anh-khach'),
        item('sa-finance', 'Tài chính (Super Admin)', '/quan-tri/tai-chinh'),
        item('sa-news', 'Tin (Super Admin)', '/quan-tri/tin'),
        item('sa-prices', 'Bảng giá sỉ (Super Admin)', '/quan-tri/gia-hoa'),
        item('sa-reviews', 'Đánh giá (Super Admin)', '/quan-tri/danh-gia'),
        item('sa-categories', 'Loại hoa (Super Admin)', '/quan-tri/loai-hoa'),
        item('sa-landmarks', 'Điểm chung (Super Admin)', '/quan-tri/diem-chung'),
        item('sa-batches', 'Lô hoa (Super Admin)', '/quan-tri/lo'),
        item('sa-accounts', 'Tài khoản (Super Admin)', '/quan-tri/tai-khoan'),
        item('sa-inbox', 'Hộp thư (Super Admin)', '/hop-thu'),
        ...(samples.sampleThreePartyThreadId
          ? [
              item(
                'sa-thread-dispute',
                'Hội thoại có khách, vườn và điều phối',
                `/hop-thu/${samples.sampleThreePartyThreadId}`,
              ),
            ]
          : []),
        item('sa-notifications', 'Thông báo (Super Admin)', '/thong-bao'),
        item('sa-account', 'Tài khoản của tôi (Super Admin)', '/tai-khoan'),
      ],
    },
  ];
  return roles;
}

async function waitForPageSettle(page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
  await page
    .waitForFunction(
      () => {
        const text = document.body?.innerText || '';
        return !text.includes('Đang mở trang…') && !text.includes('Đang tải');
      },
      null,
      { timeout: 8_000 },
    )
    .catch(() => undefined);
  // Ảnh lazy ngoài khung nhìn không được vẽ trong ảnh toàn trang: cuộn qua từng màn hình để trình duyệt
  // tải và giải mã chúng, rồi quay về đầu trang trước khi chụp.
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll('img')];
    for (const img of imgs) {
      if (img.loading === 'lazy') img.loading = 'eager';
    }
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true });
              img.addEventListener('error', resolve, { once: true });
              setTimeout(resolve, 10_000);
            }),
      ),
    );
    // Khi chụp toàn trang, Chromium đổi kích thước khung nhìn nên `srcset`/`sizes="auto"` có thể chọn
    // ảnh khác và để ô trống. Ghim mỗi ảnh vào nguồn đã tải, đồng bộ giải mã rồi mới chụp.
    for (const img of imgs) {
      if (!img.currentSrc || img.naturalWidth === 0) continue;
      const source = img.currentSrc;
      img.parentElement?.querySelectorAll('source').forEach((s) => s.remove());
      img.removeAttribute('srcset');
      img.removeAttribute('sizes');
      img.decoding = 'sync';
      img.src = source;
    }
    // Ảnh vừa đặt lại `src` tải lại từ đầu, và trang có thể dựng thêm thẻ ảnh tải lười trong lúc chờ:
    // quét lại toàn trang tới khi mọi ảnh tải xong, để ảnh chụp không trống và số "ảnh hỏng" không báo sai.
    const deadline = Date.now() + 15_000;
    for (;;) {
      const waiting = [...document.querySelectorAll('img[src]')].filter(
        (img) => !img.complete && img.getClientRects().length > 0,
      );
      if (!waiting.length || Date.now() > deadline) break;
      for (const img of waiting) img.loading = 'eager';
      await new Promise((r) => setTimeout(r, 50));
    }
    await Promise.all(
      [...document.querySelectorAll('img[src]')]
        .filter((img) => img.complete)
        .map((img) => img.decode().catch(() => undefined)),
    );
  });
  await page.evaluate(() => document.fonts?.ready).catch(() => undefined);
  await page.waitForTimeout(600);
}

async function collectTelemetry(page, runtimeErrors) {
  const dom = await page.evaluate(() => {
    const winW = window.innerWidth;
    const scrollW = document.documentElement.scrollWidth;
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)
        return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const imgs = [...document.querySelectorAll('img')].filter(isVisible);
    const broken = imgs.filter((img) => !img.complete || img.naturalWidth === 0);
    const brokenImages = broken.length;
    const brokenImageSources = broken
      .slice(0, 5)
      .map(
        (img) =>
          `${img.complete ? 'lỗi' : `đang tải (${img.loading})`} ${img.currentSrc || img.src}`,
      );

    const interactive = [...document.querySelectorAll('a, button, input, select, summary')].filter(
      isVisible,
    );
    const smallTapTargets = [];
    for (const el of interactive) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) {
        const label = (
          el.textContent ||
          el.getAttribute('aria-label') ||
          el.getAttribute('name') ||
          el.tagName
        )
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 40);
        smallTapTargets.push(`${label} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
      }
    }

    const buttons = [...document.querySelectorAll('button, [role="button"], a')].filter(isVisible);
    const labelCounts = new Map();
    for (const btn of buttons) {
      const text = (btn.textContent || btn.getAttribute('aria-label') || '')
        .trim()
        .replace(/\s+/g, ' ');
      if (text && text.length > 1 && text.length <= 45) {
        labelCounts.set(text, (labelCounts.get(text) || 0) + 1);
      }
    }
    const duplicateButtonLabels = [...labelCounts.entries()]
      .filter(([, count]) => count >= 2)
      .map(([label, count]) => `${label} (×${count})`)
      .slice(0, 8);

    // Khối trống: khung lớn mà nội dung chỉ chiếm phần bên trái, hoặc vùng chính không dùng hết bề ngang.
    const main = document.querySelector('main') ?? document.body;
    const leaves = (root) =>
      [...root.querySelectorAll('*')].filter(
        (el) =>
          isVisible(el) &&
          (/^(IMG|INPUT|SELECT|TEXTAREA|CANVAS|BUTTON|VIDEO)$/.test(el.tagName) ||
            el.tagName === 'svg' ||
            [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())),
      );
    const rightOf = (el) => {
      if (/^(IMG|INPUT|SELECT|TEXTAREA|CANVAS|BUTTON|VIDEO|svg)$/.test(el.tagName))
        return el.getBoundingClientRect().right;
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().right;
    };
    const emptyRight = [];
    if (winW >= 1000) {
      const framed = [...main.querySelectorAll('section, article, form, div, li, details')].filter(
        (el) => {
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            box.width >= 560 &&
            box.height >= 90 &&
            (parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== 'none')
          );
        },
      );
      for (const el of framed) {
        const box = el.getBoundingClientRect();
        const right = Math.max(box.left, ...leaves(el).map(rightOf));
        const used = (right - box.left) / box.width;
        if (used < 0.62) {
          const heading = el.querySelector('h2, h3, legend, strong, summary');
          emptyRight.push(
            `${(heading?.textContent ?? el.className).trim().slice(0, 40)} (dùng ${Math.round(used * 100)}% của ${Math.round(box.width)}px)`,
          );
        }
      }
    }
    const mainLeaves = leaves(main).map(rightOf);
    const mainBox = main.getBoundingClientRect();
    const unusedRightPx = Math.max(
      0,
      Math.round(Math.min(winW, mainBox.right) - Math.max(0, ...mainLeaves)),
    );
    const underlinedLinks = [...document.querySelectorAll('a, button, summary')]
      .filter(isVisible)
      .filter((el) =>
        [el, ...el.querySelectorAll('*')].some(
          (node) => getComputedStyle(node).textDecorationLine === 'underline',
        ),
      )
      .map((el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40));

    const h1 = document.querySelector('h1');
    const bodyText = (document.body?.innerText || '').trim();
    const words = bodyText ? bodyText.split(/\s+/).length : 0;

    return {
      horizontalOverflow: scrollW > winW + 1,
      scrollWidth: scrollW,
      innerWidth: winW,
      pageHeightPx: document.documentElement.scrollHeight,
      emptyRight: emptyRight.slice(0, 10),
      unusedRightPx,
      underlinedLinks: [...new Set(underlinedLinks)].slice(0, 20),
      brokenImages,
      brokenImageSources,
      imageCount: imgs.length,
      svgCount: document.querySelectorAll('svg').length,
      smallTapTargets: smallTapTargets.slice(0, 12),
      smallTapCount: smallTapTargets.length,
      buttonCount: document.querySelectorAll('button').length,
      duplicateButtonLabels,
      workspace: document.querySelector('[data-workspace]')?.dataset.console ?? null,
      h1Text: h1 ? h1.textContent.trim().replace(/\s+/g, ' ').slice(0, 120) : '',
      headingCount: document.querySelectorAll('h1,h2,h3').length,
      wordCount: words,
    };
  });

  return {
    ...dom,
    consoleErrors: [...runtimeErrors.consoleErrors],
    pageErrors: [...runtimeErrors.pageErrors],
    failedRequests: [...runtimeErrors.failedRequests],
  };
}

async function getRoleCookies(baseUrl, roleConfig, samples, screen) {
  const email = screen?.email || roleConfig.email;
  if (email) {
    // Lưu promise để các màn chụp song song của cùng vai trò chỉ đăng nhập một lần.
    let pending = samples.roleClients.get(email);
    if (!pending) {
      const client = new ApiClient(baseUrl);
      pending = client.login(email, DEMO_PASSWORD).then(() => client);
      samples.roleClients.set(email, pending);
    }
    const client = await pending;
    return [...client.cookies.entries()];
  }
  if (roleConfig.seedGuestCart && samples.guestCookies?.length) {
    return samples.guestCookies;
  }
  return [];
}

async function captureViewport(browser, baseUrl, roleConfig, screen, width, height, samples) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: width < 500 ? 2 : 1,
    // Chụp như người dùng Việt Nam: ô ngày dd/mm/yyyy và nhãn điều khiển gốc theo tiếng Việt.
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
  });
  await context.route('https://qr.sepay.vn/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: FAKE_QR_SVG }),
  );
  await context.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: FAKE_TILE_SVG,
    }),
  );

  const cookies = await getRoleCookies(baseUrl, roleConfig, samples, screen);
  if (cookies.length > 0) {
    const parsedUrl = new URL(baseUrl);
    await context.addCookies(
      cookies.map(([name, value]) => ({
        name,
        value,
        domain: parsedUrl.hostname,
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
      })),
    );
  }

  const page = await context.newPage();
  const runtimeErrors = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };
  page.on('console', (msg) => {
    if (msg.type() === 'error') runtimeErrors.consoleErrors.push(msg.text().slice(0, 240));
  });
  page.on('pageerror', (err) => {
    runtimeErrors.pageErrors.push(err.message.slice(0, 240));
  });
  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 400 && !url.includes('duong-dan-khong-ton-tai')) {
      runtimeErrors.failedRequests.push(`${status} ${new URL(url).pathname}`);
    }
  });

  const tag = width < 500 ? 'mobile' : width > 1600 ? 'wide' : 'desktop';
  const relFile = `screenshots/${screen.id}-${tag}.png`;
  const absFile = join(OUT_DIR, relFile);

  // Các trang cá nhân dùng chung giữ kênh vừa rời. Tab mới mở trực tiếp sẽ mặc định
  // là mua hàng, kể cả khi đã đăng nhập bằng tài khoản chủ hoặc nhân viên vườn.
  const viaFarm =
    ['artisan', 'artisan_alt', 'artisan_staff', 'farm_pending'].includes(roleConfig.roleId) &&
    /^\/(?:hop-thu|thong-bao|tai-khoan)(?:[/?#]|$)/.test(screen.path);
  if (viaFarm) {
    const home = roleConfig.roleId === 'farm_pending' ? '/quan-ly/ho-so' : '/quan-ly';
    await page.goto(`${baseUrl}${home}`, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.waitForSelector('[data-workspace][data-console="farm"] h1', { timeout: 10_000 });
  }
  await page.goto(`${baseUrl}${screen.path}`, { waitUntil: 'domcontentloaded', timeout: 20_000 });
  await waitForPageSettle(page);
  if (screen.id === 'farm-order-detail') {
    const sources = page
      .locator('details:not([open]) > summary')
      .filter({ hasText: /Liên kết lô hoa|Chọn nguồn theo dòng hoa/ })
      .first();
    if (await sources.isVisible()) {
      await sources.click();
      await waitForPageSettle(page);
    }
  }
  // Trang có thể dựng lại thẻ ảnh tải lười ngay sau bước chuẩn bị: còn ảnh chưa tải thì chuẩn bị lại.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const unloaded = await page.evaluate(() =>
      [...document.querySelectorAll('img[src]')].some(
        (img) => !img.complete && img.getClientRects().length > 0,
      ),
    );
    if (!unloaded) break;
    await waitForPageSettle(page);
  }
  const telemetry = await collectTelemetry(page, runtimeErrors);
  if (viaFarm && telemetry.workspace !== 'farm') {
    await context.close();
    throw new Error(`Mất Kênh nhà vườn khi mở ${screen.path} ở ${width} px.`);
  }
  await page.screenshot({ path: absFile, fullPage: true });
  await context.close();
  return { file: relFile, telemetry };
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function summarizeIssues(entry) {
  const issues = [];
  for (const [vpName, vp] of [
    ['Desktop', entry.desktop?.telemetry],
    ['Wide', entry.wide?.telemetry],
    ['Mobile', entry.mobile?.telemetry],
  ]) {
    if (!vp) continue;
    if (vp.pageErrors?.length) issues.push(`${vpName} JS error: ${vp.pageErrors[0]}`);
    if (vp.consoleErrors?.length) issues.push(`${vpName} console error: ${vp.consoleErrors[0]}`);
    if (vp.failedRequests?.length)
      issues.push(`${vpName} HTTP errors: ${vp.failedRequests.join(', ')}`);
    if (vp.horizontalOverflow)
      issues.push(`${vpName} horizontal overflow (${vp.scrollWidth}px > ${vp.innerWidth}px)`);
    if (vp.brokenImages > 0) issues.push(`${vpName} broken images: ${vp.brokenImages}`);
  }
  return issues;
}

function generateHtml(manifest) {
  const entries = manifest.entries;
  const roleGroups = [];
  const seen = new Set();
  for (const entry of entries) {
    if (!seen.has(entry.roleId)) {
      seen.add(entry.roleId);
      roleGroups.push({ roleId: entry.roleId, roleLabel: entry.roleLabel });
    }
  }
  const issueCount = entries.filter((e) => summarizeIssues(e).length > 0).length;
  const countScreens = (matches) =>
    entries.filter((entry) =>
      [entry.desktop, entry.wide, entry.mobile].some((view) => matches(view?.telemetry)),
    ).length;
  const overflowCount = countScreens((view) => view?.horizontalOverflow);
  const httpErrCount = countScreens((view) => view?.failedRequests?.length);

  const cardsHtml = entries
    .map((entry, idx) => {
      const issues = summarizeIssues(entry);
      const d = entry.desktop?.telemetry;
      const m = entry.mobile?.telemetry;
      const dupes = [...new Set([...(d?.duplicateButtonLabels ?? [])])];
      return `
      <article class="card" data-role="${escapeHtml(entry.roleId)}" data-has-issues="${issues.length > 0 ? '1' : '0'}" data-search="${escapeHtml(`${entry.roleLabel} ${entry.title} ${entry.path} ${d?.h1Text || ''}`.toLowerCase())}">
        <header class="card-head">
          <div>
            <span class="role-badge role-${escapeHtml(entry.roleId)}">${escapeHtml(entry.roleLabel)}</span>
            <h3>${escapeHtml(entry.title)}</h3>
            <div class="meta">
              <code>${escapeHtml(entry.path)}</code>
              ${entry.note ? `<span>· ${escapeHtml(entry.note)}</span>` : ''}
              ${d?.h1Text ? `<span>· H1: “${escapeHtml(d.h1Text)}”</span>` : ''}
            </div>
          </div>
          <div class="badges">
            ${issues.length === 0 ? '<span class="pill ok">OK</span>' : `<span class="pill err">${issues.length} lỗi</span>`}
            ${d ? `<span class="pill info">${d.wordCount} từ · ${d.buttonCount} nút · ${d.svgCount} SVG · ${d.pageHeightPx}px</span>` : ''}
            ${m && m.smallTapCount > 0 ? `<span class="pill warn">Mobile tap &lt;40px: ${m.smallTapCount}</span>` : ''}
            ${dupes.length > 0 ? `<span class="pill warn">Nút lặp: ${escapeHtml(dupes.slice(0, 3).join(', '))}</span>` : ''}
          </div>
        </header>
        ${
          issues.length > 0
            ? `<ul class="issue-list">${issues.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`
            : ''
        }
        ${
          m && m.smallTapCount > 0
            ? `<details class="tap-details"><summary>Vùng chạm nhỏ trên mobile (${m.smallTapCount})</summary><p>${escapeHtml(m.smallTapTargets.join(' · '))}</p></details>`
            : ''
        }
        <div class="shots">
          ${
            entry.desktop?.file
              ? `<figure class="shot shot-desktop" data-idx="${idx}" data-mode="desktop">
                   <figcaption>Desktop 1440×900 (${d?.pageHeightPx ?? 0}px)</figcaption>
                   <img src="${escapeHtml(entry.desktop.file)}" alt="${escapeHtml(entry.title)} desktop" loading="lazy" />
                 </figure>`
              : ''
          }
          ${
            entry.wide?.file
              ? `<figure class="shot shot-desktop" data-idx="${idx}" data-mode="wide">
                   <figcaption>Màn hình rộng 1920×1080 (${entry.wide.telemetry?.pageHeightPx ?? 0}px)</figcaption>
                   <img src="${escapeHtml(entry.wide.file)}" alt="${escapeHtml(entry.title)} màn hình rộng" loading="lazy" />
                 </figure>`
              : ''
          }
          ${
            entry.mobile?.file
              ? `<figure class="shot shot-mobile" data-idx="${idx}" data-mode="mobile">
                   <figcaption>Mobile 390×844 (${m?.pageHeightPx ?? 0}px)</figcaption>
                   <img src="${escapeHtml(entry.mobile.file)}" alt="${escapeHtml(entry.title)} mobile" loading="lazy" />
                 </figure>`
              : ''
          }
        </div>
      </article>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>vBloom UI/UX Visual Audit Report (${entries.length} màn hình)</title>
  <style>
    :root { --bg:#121512; --surface:#1b201c; --card:#222823; --line:#323b33; --ink:#eef0ea; --muted:#a6b0a4; --accent:#8fb987; --err:#e26d5c; --warn:#e3b341; --ok:#62b578; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.45; }
    .topbar { position: sticky; top: 0; z-index: 20; background: rgba(18,21,18,.95); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); padding: 14px 20px; display: grid; gap: 12px; }
    .summary { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; }
    .summary h1 { margin: 0; font-size: 1.25rem; }
    .stats { display: flex; flex-wrap: wrap; gap: 10px; font-size: .875rem; color: var(--muted); }
    .stats strong { color: var(--ink); }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .tabs { display: flex; flex-wrap: wrap; gap: 6px; }
    button, select, input { font: inherit; color: var(--ink); background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 6px 10px; }
    button { cursor: pointer; }
    button.active { background: var(--accent); color: #102013; border-color: var(--accent); font-weight: 600; }
    input[type="search"] { min-width: 240px; }
    main { padding: 20px; display: grid; gap: 18px; max-width: 1680px; margin: 0 auto; }
    .card { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 16px; display: grid; gap: 12px; }
    .card.hidden { display: none; }
    .card-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .card-head h3 { margin: 6px 0 4px; font-size: 1.1rem; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: .85rem; color: var(--muted); }
    .meta code { background: #141814; padding: 2px 6px; border-radius: 4px; color: var(--accent); }
    .role-badge { display: inline-block; font-size: .75rem; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #2c382e; color: #c7e2c1; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; }
    .pill { font-size: .78rem; padding: 3px 8px; border-radius: 999px; background: var(--card); border: 1px solid var(--line); }
    .pill.ok { color: var(--ok); border-color: rgba(98,181,120,.4); }
    .pill.err { color: var(--err); border-color: rgba(226,109,92,.5); font-weight: 600; }
    .pill.warn { color: var(--warn); border-color: rgba(227,179,65,.4); }
    .pill.info { color: var(--muted); }
    .issue-list { margin: 0; padding: 10px 14px 10px 28px; background: rgba(226,109,92,.1); border: 1px solid rgba(226,109,92,.35); border-radius: 8px; color: #ffb5a8; font-size: .875rem; }
    .tap-details { font-size: .82rem; color: var(--muted); }
    .card, .card > *, .card-head > * { min-width: 0; overflow-wrap: anywhere; }
    .shots { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 4fr) minmax(0, 1.4fr); gap: 14px; align-items: start; }
    body.view-desktop .shots, body.view-wide .shots { grid-template-columns: minmax(0, 1fr); }
    body.view-desktop .shot:not([data-mode="desktop"]), body.view-wide .shot:not([data-mode="wide"]) { display: none; }
    body.view-mobile .shots { grid-template-columns: minmax(0, 420px); }
    body.view-mobile .shot-desktop { display: none; }
    .shot { margin: 0; background: #111311; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; cursor: zoom-in; }
    .shot figcaption { padding: 6px 10px; font-size: .78rem; color: var(--muted); border-bottom: 1px solid var(--line); background: #161916; }
    .shot img { display: block; width: 100%; max-height: 520px; object-fit: cover; object-position: top; }
    dialog#lightbox { width: min(96vw, 1500px); max-height: 94vh; background: #111411; color: var(--ink); border: 1px solid var(--line); border-radius: 10px; padding: 0; }
    dialog#lightbox::backdrop { background: rgba(0,0,0,.85); }
    .lb-head { position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 16px; background: #161a16; border-bottom: 1px solid var(--line); }
    .lb-body { padding: 16px; overflow: auto; max-height: calc(94vh - 56px); text-align: center; }
    .lb-body img { max-width: 100%; height: auto; border: 1px solid var(--line); }
    .shot:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
    @media (max-width: 900px), (max-height: 650px) {
      .topbar { position: static; padding: 12px; }
      .tabs { flex-wrap: nowrap; max-width: 100%; overflow-x: auto; }
      .tabs button { flex-shrink: 0; }
      .controls, .topbar > * { min-width: 0; }
      .controls > input, .controls > select { max-width: 100%; min-height: 44px; }
      .shots { grid-template-columns: minmax(0, 1fr); }
      main, .card { padding: 10px; }
      .lb-head, .lb-head > div { flex-wrap: wrap; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="summary">
      <h1>vBloom UI/UX Visual Audit Report</h1>
      <div class="stats">
        <span>Tổng màn hình: <strong>${entries.length}</strong></span>
        <span>Có lỗi/overflow: <strong style="color:${issueCount ? 'var(--err)' : 'var(--ok)'}">${issueCount}</strong></span>
        <span>Tràn ngang: <strong>${overflowCount}</strong></span>
        <span>HTTP >= 400: <strong>${httpErrCount}</strong></span>
        <span>Cập nhật: <strong>${escapeHtml(manifest.generatedAt)}</strong></span>
      </div>
    </div>
    <div class="controls">
      <div class="tabs" id="roleTabs">
        <button type="button" class="active" data-role="all">Tất cả (${entries.length})</button>
        ${roleGroups
          .map((g) => {
            const count = entries.filter((e) => e.roleId === g.roleId).length;
            return `<button type="button" data-role="${escapeHtml(g.roleId)}">${escapeHtml(g.roleLabel)} (${count})</button>`;
          })
          .join('')}
      </div>
      <input type="search" id="searchInput" placeholder="Lọc theo route, tiêu đề, H1…" />
      <select id="issueFilter" aria-label="Lọc trạng thái">
        <option value="all">Mọi trạng thái</option>
        <option value="issues">Chỉ màn có lỗi / overflow</option>
      </select>
      <select id="viewMode" aria-label="Chế độ xem">
        <option value="both">Cả ba kích thước</option>
        <option value="desktop">Máy tính 1440 px</option>
        <option value="wide">Màn rộng 1920 px</option>
        <option value="mobile">Điện thoại 390 px</option>
      </select>
    </div>
  </header>
  <main id="grid">${cardsHtml}</main>
  <dialog id="lightbox" aria-labelledby="lbTitle">
    <div class="lb-head">
      <strong id="lbTitle">Xem ảnh</strong>
      <div style="display:flex;gap:8px;">
        <button type="button" id="lbPrev">← Trước</button>
        <button type="button" id="lbNext">Sau →</button>
        <button type="button" id="lbClose">Đóng (Esc)</button>
      </div>
    </div>
    <div class="lb-body"><img id="lbImg" alt="" /></div>
  </dialog>
  <script>
    const tabs = document.getElementById('roleTabs');
    const search = document.getElementById('searchInput');
    const issueFilter = document.getElementById('issueFilter');
    const viewMode = document.getElementById('viewMode');
    const cards = [...document.querySelectorAll('.card')];
    let currentRole = 'all';

    function applyFilter() {
      const q = search.value.trim().toLowerCase();
      const onlyIssues = issueFilter.value === 'issues';
      for (const card of cards) {
        const matchRole = currentRole === 'all' || card.dataset.role === currentRole;
        const matchIssue = !onlyIssues || card.dataset.hasIssues === '1';
        const matchQuery = !q || card.dataset.search.includes(q);
        card.classList.toggle('hidden', !(matchRole && matchIssue && matchQuery));
      }
    }
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-role]');
      if (!btn) return;
      currentRole = btn.dataset.role;
      for (const b of tabs.querySelectorAll('button')) b.classList.toggle('active', b === btn);
      applyFilter();
    });
    search.addEventListener('input', applyFilter);
    issueFilter.addEventListener('change', applyFilter);
    viewMode.addEventListener('change', () => {
      document.body.classList.remove('view-desktop', 'view-wide', 'view-mobile');
      if (viewMode.value !== 'both') document.body.classList.add('view-' + viewMode.value);
    });

    const dialog = document.getElementById('lightbox');
    const lbImg = document.getElementById('lbImg');
    const lbTitle = document.getElementById('lbTitle');
    const grid = document.getElementById('grid');
    for (const fig of grid.querySelectorAll('.shot')) {
      fig.tabIndex = 0;
      fig.setAttribute('role', 'button');
      fig.setAttribute('aria-label', 'Xem ảnh ' + fig.querySelector('img').alt);
    }
    let shots = [];
    let shotIndex = -1;
    function showShot(index) {
      if (index < 0 || index >= shots.length) return;
      shotIndex = index;
      const fig = shots[index];
      const img = fig.querySelector('img');
      const card = fig.closest('.card');
      lbImg.src = img.getAttribute('src');
      lbImg.alt = img.alt;
      lbImg.parentElement.scrollTop = 0;
      lbTitle.textContent = card.querySelector('h3').textContent + ' — ' + fig.querySelector('figcaption').textContent;
      if (!dialog.open) dialog.showModal();
    }
    grid.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.shot')) {
        e.preventDefault();
        e.target.click();
      }
    });
    grid.addEventListener('click', (e) => {
      const fig = e.target.closest('.shot');
      if (!fig) return;
      shots = [...grid.querySelectorAll('.card:not(.hidden) .shot')].filter(
        (item) => viewMode.value === 'both' || item.dataset.mode === viewMode.value,
      );
      showShot(shots.indexOf(fig));
    });
    document.getElementById('lbClose').addEventListener('click', () => dialog.close());
    document.getElementById('lbPrev').addEventListener('click', () => showShot((shotIndex - 1 + shots.length) % shots.length));
    document.getElementById('lbNext').addEventListener('click', () => showShot((shotIndex + 1) % shots.length));
    document.addEventListener('keydown', (e) => {
      if (!dialog.open) return;
      if (e.key === 'ArrowLeft') showShot((shotIndex - 1 + shots.length) % shots.length);
      if (e.key === 'ArrowRight') showShot((shotIndex + 1) % shots.length);
    });
  </script>
</body>
</html>
`;
  writeFileSync(HTML_PATH, html, 'utf8');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  mkdirSync(SHOTS_DIR, { recursive: true });

  let serverChild = null;
  let baseUrl = opts.url.replace(/\/$/, '');

  try {
    if (!baseUrl) {
      if (opts.build) {
        console.log('1/4 Building production API and Web...');
        runSync('npm', ['run', 'build']);
      }
      if (opts.seed) {
        console.log('2/4 Preparing isolated _e2e demo database...');
        runSync('node', ['scripts/e2e-prepare.mjs']);
        if (showcase) {
          runSync('node', ['apps/api/dist/database/seed/run.js', '--showcase'], {
            ...process.env,
            NODE_ENV: 'development',
            DATABASE_URL: e2eDatabaseUrl(process.env, { compareEnv: false }),
            UPLOADS_DIR: e2eUploadsDir,
            MEDIA_S3_BUCKET: '',
            TWO_FACTOR_KEY: REPORT_KEY,
            DEMO_SEED_PASSWORD: DEMO_PASSWORD,
          });
        }
      }
      console.log(`3/4 Starting temporary server on 127.0.0.1:${opts.port}...`);
      const started = startServer(opts.port);
      serverChild = started.child;
      baseUrl = started.baseUrl;
      await waitForHealth(baseUrl);
    }

    console.log('4/4 Resolving demo entities & capturing screenshots...');
    const samples = await resolveSampleData(baseUrl);
    // Thiếu dữ liệu mẫu thì màn chi tiết tương ứng không được chụp: báo rõ để không bỏ sót khi rà soát.
    const missingSamples = Object.keys(samples).filter((key) => samples[key] === null);
    if (missingSamples.length > 0)
      console.warn(`Không có dữ liệu mẫu, bỏ qua các màn cần: ${missingSamples.join(', ')}`);
    const roles = buildRoleConfigs(samples);

    let existingEntries = [];
    if (opts.only && existsSync(MANIFEST_PATH)) {
      try {
        existingEntries = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')).entries ?? [];
      } catch {
        existingEntries = [];
      }
    }
    const merged = new Map(existingEntries.map((entry) => [entry.id, entry]));

    const filter = opts.only.trim().toLowerCase();
    const browser = await chromium.launch({
      headless: true,
      args: ['--lang=vi-VN'],
      env: { ...process.env, LANG: 'vi_VN.UTF-8', LANGUAGE: 'vi' },
    });
    let capturedCount = 0;
    const failures = [];

    const jobs = roles.flatMap((role) =>
      role.screens
        .filter(
          (screen) =>
            !filter ||
            `${role.roleId} ${role.roleLabel} ${screen.id} ${screen.title} ${screen.path}`
              .toLowerCase()
              .includes(filter),
        )
        .map((screen) => ({ role, screen })),
    );
    console.log(`  ${jobs.length} screens, ${opts.concurrency} at a time`);

    // Một màn = ảnh máy tính, màn hình rộng và điện thoại. Chạy song song theo nhóm worker; một màn lỗi không làm mất
    // cả lượt chụp: ghi lại, chụp tiếp, báo lỗi ở cuối.
    async function captureScreen({ role, screen }) {
      const label = `[${role.roleId}] ${screen.path}`;
      try {
        const desktop = await captureViewport(browser, baseUrl, role, screen, 1440, 900, samples);
        const wide = await captureViewport(browser, baseUrl, role, screen, 1920, 1080, samples);
        const mobile = await captureViewport(browser, baseUrl, role, screen, 390, 844, samples);
        const entry = {
          id: screen.id,
          roleId: role.roleId,
          roleLabel: role.roleLabel,
          title: screen.title,
          path: screen.path,
          note: screen.note,
          desktop,
          wide,
          mobile,
        };
        merged.set(entry.id, entry);
        capturedCount += 1;
        const issues = summarizeIssues(entry);
        console.log(`  ${label} ... ${issues.length ? `ISSUES (${issues.length})` : 'OK'}`);
      } catch (error) {
        failures.push(`${label}: ${error.message}`);
        console.log(`  ${label} ... FAILED: ${error.message}`);
      }
    }

    try {
      let next = 0;
      const workers = Array.from({ length: Math.min(opts.concurrency, jobs.length) }, async () => {
        while (next < jobs.length) {
          const job = jobs[next];
          next += 1;
          await captureScreen(job);
        }
      });
      await Promise.all(workers);
    } finally {
      await browser.close();
    }

    const orderedIds = roles.flatMap((r) => r.screens.map((s) => s.id));
    const finalEntries = [];
    for (const id of orderedIds) {
      if (merged.has(id)) {
        finalEntries.push(merged.get(id));
        merged.delete(id);
      }
    }
    for (const leftover of merged.values()) finalEntries.push(leftover);

    const manifest = {
      generatedAt: new Date().toISOString(),
      baseUrl,
      capturedThisRun: capturedCount,
      totalScreens: finalEntries.length,
      entries: finalEntries,
    };
    writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
    generateHtml(manifest);

    console.log(`\nCaptured ${capturedCount} screens (${finalEntries.length} total in report).`);
    console.log(`HTML report: ${HTML_PATH}`);
    console.log(`Manifest:    ${MANIFEST_PATH}`);
    if (failures.length) {
      console.error(`\n${failures.length} screen(s) failed:\n  ${failures.join('\n  ')}`);
      process.exitCode = 1;
    }
  } finally {
    if (serverChild && serverChild.exitCode === null && !serverChild.killed) {
      serverChild.kill('SIGTERM');
      await Promise.race([
        new Promise((r) => serverChild.once('exit', r)),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
      if (serverChild.exitCode === null) serverChild.kill('SIGKILL');
    }
  }
}

await main();
