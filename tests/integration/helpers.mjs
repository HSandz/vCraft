import pg from 'pg';
import { BackgroundJobs } from '../../apps/api/dist/modules/operations/background.module.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { DataSource } from 'typeorm';
import { createApp } from '../../apps/api/dist/app.js';
import { FixedClock } from '../../apps/api/dist/common/clock.js';
import { loadConfig } from '../../apps/api/dist/config.js';
import { databaseOptions } from '../../apps/api/dist/database/options.js';
import { seedBase } from '../../apps/api/dist/database/seed/base.js';

export const PASSWORD = 'Matkhau123';
export const ADMIN = { email: 'quantri-test@vbloom.example', password: 'Admin12345' };

/** CSDL tạm cho các ca đảo migration, tách khỏi dữ liệu của các bộ ca khác. */
export async function isolatedTestDatabase() {
  const source = new URL(process.env.TEST_DATABASE_URL);
  if (!source.pathname.endsWith('_test') || source.href === process.env.DATABASE_URL)
    throw new Error('Cần TEST_DATABASE_URL riêng, tên kết thúc bằng _test.');
  const name = 'vbloom_migration_' + randomBytes(8).toString('hex') + '_test';
  const control = new pg.Client({ connectionString: source.href });
  await control.connect();
  try {
    await control.query(`CREATE DATABASE "${name}"`);
  } catch (error) {
    await control.end();
    throw error;
  }
  source.pathname = '/' + name;
  return {
    url: source.href,
    async close() {
      try {
        await control.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      } finally {
        await control.end();
      }
    },
  };
}

/** Khởi động API thật trên PostgreSQL kiểm thử, với đồng hồ chỉnh được và thư mục ảnh tạm. */
export async function boot({
  mail = true,
  depositPercent = '30',
  databaseUrl = process.env.TEST_DATABASE_URL,
  env = {},
} = {}) {
  if (!databaseUrl || !new URL(databaseUrl).pathname.slice(1).endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL phải dùng CSDL riêng có tên kết thúc bằng _test.');
  }
  const database = await new DataSource(databaseOptions(databaseUrl)).initialize();
  await database.runMigrations();
  await seedBase(database, ADMIN);
  const clock = new FixedClock(new Date());
  const uploads = mkdtempSync(join(tmpdir(), 'vbloom-test-'));
  // Bộ gửi thư giả ghi thư vào bộ nhớ (thư đặt lại mật khẩu); `mail: false` mô phỏng chưa cấu hình SMTP như production hiện nay.
  const sent = [];
  const mailControl = { fail: false };
  const mailTransport = {
    async sendMail(message) {
      if (mailControl.fail) throw new Error('SMTP không phản hồi');
      sent.push(message);
      return {};
    },
  };
  const app = await createApp(
    loadConfig({
      NODE_ENV: 'test',
      PAYMENT_SANDBOX: 'true',
      TWO_FACTOR_KEY: randomBytes(32).toString('base64'),
      WHOLESALE_DEPOSIT_PERCENT: depositPercent,
      TRUST_PROXY_HOPS: '1',
      DATABASE_URL: databaseUrl,
      PORT: '3000',
      UPLOADS_DIR: uploads,
      PUBLIC_BASE_URL: 'https://vbloom.example',
      // Bộ gửi thư giả phải nhận cả thư tới `@test.example` (mặc định bỏ qua tên miền thử nghiệm).
      SMTP_DELIVER_TEST_DOMAINS: 'true',
      ...env,
      ...(mail
        ? { SMTP_HOST: 'smtp.test.invalid', SMTP_FROM: 'vBloom <no-reply@vbloom.example>' }
        : {}),
    }),
    { clock, ...(mail ? { mailTransport } : {}) },
  );
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  return {
    app,
    database,
    clock,
    uploads,
    sweep: (options) => app.get(BackgroundJobs).runOnce(options),
    mail: sent,
    mailControl,
    url: url.replace('[::1]', '127.0.0.1'),
    close: async () => {
      await app.close();
      if (database.isInitialized) await database.destroy();
    },
  };
}

/** Máy khách HTTP có giữ cookie, gắn header chống giả mạo như lớp fetch của web. */
export class Client {
  cookie = '';
  constructor(base, ip) {
    this.base = base;
    const [a, b, c] = randomBytes(3);
    this.ip = ip ?? `10.${a}.${b}.${c}`;
  }

  async request(method, path, { json, form, headers = {}, csrf = true } = {}) {
    const init = { method, headers: { 'X-Forwarded-For': this.ip, ...headers } };
    if (
      (/^\/api\/(quotation-requests\/[^/]+\/accept-(bid|plan)|reallocations\/[^/]+\/accept|allocations\/[^/]+\/(confirm-received|deliver)|admin\/plans\/[^/]+\/send|reviews)$/.test(
        path,
      ) &&
        method === 'POST') ||
      (method === 'PUT' && /^\/api\/my\/invitations\/[^/]+\/bid$/.test(path) && json?.lineItems)
    ) {
      if (!Object.keys(headers).some((key) => key.toLowerCase() === 'idempotency-key')) {
        init.headers['Idempotency-Key'] = randomUUID();
      }
    }
    if (csrf && method !== 'GET') init.headers['X-vCraft-Request'] = '1';
    if (this.cookie) init.headers.Cookie = this.cookie;
    if (json !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(json);
    }
    if (form) init.body = form;
    const response = await fetch(`${this.base}${path}`, init);
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';')[0];
      if (pair.endsWith('=') || /Expires=Thu, 01 Jan 1970/.test(line)) this.cookie = '';
      else this.cookie = pair;
    }
    const type = response.headers.get('content-type') || '';
    const body = type.includes('json')
      ? await response.json()
      : type.startsWith('image/')
        ? Buffer.from(await response.arrayBuffer())
        : await response.text();
    return { status: response.status, body, headers: response.headers };
  }
  get = (path, options) => this.request('GET', path, options);
  post = (path, json, options) => this.request('POST', path, { json, ...options });
  put = (path, json, options) => this.request('PUT', path, { json, ...options });
  patch = (path, json, options) => this.request('PATCH', path, { json, ...options });
  delete = (path, options) => this.request('DELETE', path, options);

  async login(email, password = PASSWORD) {
    const result = await this.post('/api/auth/login', { email, password });
    if (result.status !== 200) throw new Error(`Đăng nhập thất bại: ${result.status}`);
    return result.body.user;
  }
}

export const uniq = (prefix = 'u') => `${prefix}${randomBytes(4).toString('hex')}`;

/** Ảnh nhiễu có kích thước tùy ý để thử xử lý ảnh ở backend. */
export async function imageBuffer({ width = 1200, height = 800, format = 'jpeg', color } = {}) {
  const channels = 3;
  const raw = color
    ? Buffer.alloc(width * height * channels, color)
    : randomBytes(width * height * channels);
  const image = sharp(raw, { raw: { width, height, channels } });
  return format === 'png'
    ? image.png().toBuffer()
    : format === 'webp'
      ? image.webp().toBuffer()
      : image.jpeg({ quality: 80 }).toBuffer();
}

export function formWith(fields, files = [], fieldName = 'files') {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) form.append(key, String(value));
  }
  for (const file of files) {
    form.append(fieldName, new Blob([file.buffer], { type: file.type ?? 'image/jpeg' }), file.name);
  }
  return form;
}

export const jpeg = async (name = 'anh.jpg', options) => ({
  buffer: await imageBuffer(options),
  name,
  type: 'image/jpeg',
});

/** Ngày lịch Việt Nam của đồng hồ giả, cộng thêm `offset` ngày. */
export const day = (clock, offset = 0) => {
  const base = new Date(clock.now().getTime() + 7 * 3600_000 + offset * 86_400_000);
  return base.toISOString().slice(0, 10);
};

/**
 * Dựng sẵn một nhà vườn Hoạt động có hồ sơ công khai, một sản phẩm đang hiển thị với một lô đã công
 * bố, đi qua đúng các API nghiệp vụ; nhờ đó các kịch bản báo giá có "nhà vườn phù hợp" thật.
 */
export async function makeArtisan(ctx, admin, options = {}) {
  const tag = uniq('nv');
  const email = `${tag}@test.example`;
  const categories = (await new Client(ctx.url).get('/api/categories')).body;
  const category = categories.find((c) => c.slug === (options.category ?? 'hoa-cuc'));
  const artisan = new Client(ctx.url);
  const registration = await artisan.post('/api/auth/register', {
    email,
    password: PASSWORD,
    fullName: 'Chủ hộ thử nghiệm',
    privacyConsent: true,
  });
  if (registration.status !== 201)
    throw new Error(`Đăng ký lỗi ${JSON.stringify(registration.body)}`);
  await verifyEmailDirectly(ctx, email);
  const applied = await artisan.request('POST', '/api/artisans/apply', {
    form: formWith(
      {
        ownerName: 'Chủ hộ thử nghiệm',
        phone: '0912345678',
        name: options.name ?? `Vườn thử ${tag}`,
        bankCode: 'ACB',
        bankAccountNumber: '00001111',
        bankAccountHolder: 'VUON THU',
        address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
        mainCategoryId: category.id,
      },
      [await jpeg('minh-chung.jpg', { width: 400, height: 300 })],
    ),
  });
  if (applied.status !== 201) throw new Error(`Mở nhà vườn lỗi ${JSON.stringify(applied.body)}`);
  let me = (await artisan.get('/api/artisans/me')).body;
  const approved = await admin.post(`/api/admin/artisans/${me.id}/approve`, {
    version: me.version,
  });
  if (approved.status !== 200) throw new Error(`Duyệt lỗi ${JSON.stringify(approved.body)}`);
  me = (await artisan.get('/api/artisans/me')).body;
  await artisan.put('/api/artisans/me/public', {
    name: me.registration.name,
    address: me.registration.address,
    mainCategoryId: category.id,
    story:
      'Câu chuyện làm nghề của gia đình: ba thế hệ trồng hoa trên đất Tây Tựu, giữ nếp chăm sóc từng luống hoa mỗi sáng sớm.',
    showPhone: true,
  });
  await artisan.request('POST', '/api/media', {
    form: formWith({ ownerType: 'artisan-avatar', ownerId: me.id }, [
      await jpeg('a.jpg', { width: 300, height: 300 }),
    ]),
  });
  await artisan.request('POST', '/api/media', {
    form: formWith({ ownerType: 'artisan-garden', ownerId: me.id }, [
      await jpeg('v.jpg', { width: 400, height: 300 }),
    ]),
  });
  const located = await artisan.put('/api/artisans/me/location', { lat: 21.07, lng: 105.73 });
  if (located.status !== 200) throw new Error(`Vị trí lỗi ${JSON.stringify(located.body)}`);
  const product = (
    await artisan.post('/api/my/products', {
      name: options.productName ?? `Cúc thử nghiệm ${tag}`,
      categoryId: category.id,
      form: 'cut',
      description: 'Hoa cúc cắt cành thử nghiệm, cành dài 60 cm, nụ vừa hé.',
      unit: 'canh',
      referencePrice: 4000,
    })
  ).body;
  await artisan.request('POST', '/api/media', {
    form: formWith({ ownerType: 'product', ownerId: product.id }, [
      await jpeg('sp.jpg', { width: 500, height: 400 }),
    ]),
  });
  const batch = (
    await artisan.post('/api/my/batches', {
      productId: product.id,
      name: 'Lứa thử nghiệm',
      startDate: day(ctx.clock, -10),
      story: 'Câu chuyện của lô thử nghiệm: trồng, chăm sóc và thu hoạch trong mười ngày qua.',
    })
  ).body;
  const milestone = await artisan.request('POST', `/api/my/batches/${batch.id}/milestones`, {
    form: formWith(
      { stage: 'Xuống giống', doneOn: day(ctx.clock, -9), requestKey: `${uniq('rk')}abcd` },
      [await jpeg('mo.jpg', { width: 500, height: 400 })],
    ),
  });
  if (milestone.status !== 201) throw new Error(`Mốc lỗi ${JSON.stringify(milestone.body)}`);
  await artisan.post(`/api/my/batches/${batch.id}/publish`);
  const shown = await artisan.post(`/api/my/products/${product.id}/show`);
  if (shown.status !== 200) throw new Error(`Hiển thị lỗi ${JSON.stringify(shown.body)}`);
  return { client: artisan, email, profileId: me.id, slug: me.slug, product, batch };
}

/** Đánh dấu email đã xác minh thẳng trong CSDL (đường tắt cho các kịch bản không kiểm luồng xác minh). */
export async function verifyEmailDirectly(ctx, email) {
  await ctx.database.query(
    `UPDATE accounts SET "emailVerifiedAt" = now() WHERE email = $1 AND "emailVerifiedAt" IS NULL`,
    [email.toLowerCase()],
  );
}

/** Thêm thành viên đã có vào nhân viên của nhà vườn `owner` (dùng email tài khoản đã đăng ký). */
export async function addStaff(owner, email, title = 'Nhân viên') {
  const result = await owner.client.post('/api/artisans/me/staff', { email, title });
  if (result.status !== 201 && result.status !== 200)
    throw new Error(`Thêm nhân viên lỗi ${JSON.stringify(result.body)}`);
  return result.body;
}

export async function makeBuyer(ctx, label = 'buyer') {
  const client = new Client(ctx.url);
  const email = `${uniq(label)}@test.example`;
  const result = await client.post('/api/auth/register', {
    email,
    password: PASSWORD,
    fullName: 'Khách mua thử',
    phone: '0987654321',
    privacyConsent: true,
  });
  if (result.status !== 201)
    throw new Error(`Đăng ký khách mua lỗi ${JSON.stringify(result.body)}`);
  const message = ctx.mail.findLast(
    (mail) => mail.to === email.toLowerCase() && mail.subject.includes('Xác minh'),
  );
  if (message) {
    const url = new URL(message.text.match(/https?:\/\/\S+/)[0]);
    const token = new URLSearchParams(url.hash.slice(1)).get('token');
    const verified = await client.post('/api/auth/verify-email/confirm', { token });
    if (verified.status !== 204) throw new Error(`Xác minh lỗi ${JSON.stringify(verified.body)}`);
  }
  return { client, email, id: result.body.user.id };
}

export async function adminClient(ctx) {
  const client = new Client(ctx.url);
  await client.login(ADMIN.email, ADMIN.password);
  return client;
}

/** Nội dung nháp yêu cầu báo giá hợp lệ; `overrides` ghi đè từng trường. */
export const draftBody = (ctx, categoryId, overrides = {}) => ({
  categoryId,
  title: 'Hoa cúc cho lễ 20/11',
  specification: 'Cúc vàng cắt cành, dài 60–70 cm, nụ vừa hé, bó 20 cành.',
  quantity: 5000,
  unit: 'canh',
  neededOn: day(ctx.clock, 30),
  receiveMethod: 'pickup',
  scope: 'general',
  contactName: 'Khách mua thử',
  contactPhone: '0987654321',
  contactEmail: 'khach@test.example',
  ...overrides,
});

/** Tạo nháp rồi gửi; trả về chi tiết yêu cầu đã gửi. */
export async function openRequest(ctx, buyer, categoryId, overrides = {}) {
  const draft = await buyer.client.post(
    '/api/quotation-requests',
    draftBody(ctx, categoryId, overrides),
  );
  if (draft.status !== 201) throw new Error(JSON.stringify(draft.body));
  const sent = await buyer.client.post(`/api/quotation-requests/${draft.body.id}/send`);
  if (sent.status !== 200) throw new Error(JSON.stringify(sent.body));
  return sent.body;
}

/** Nộp (hoặc sửa) chào giá; tự lấy phiên bản hiện tại nếu đã có chào giá. */
export async function placeBid(ctx, artisan, requestId, overrides = {}) {
  const current = await artisan.client.get(`/api/my/invitations/${requestId}`);
  return artisan.client.put(`/api/my/invitations/${requestId}/bid`, {
    unitPrice: 3200,
    quantity: 2000,
    deliverableOn: day(ctx.clock, 20),
    validUntil: day(ctx.clock, 25),
    note: 'Giá đã gồm bó',
    version: current.body.myBid?.version,
    ...overrides,
  });
}

/**
 * Dựng một đơn nhiều hộ qua đúng các API nghiệp vụ: khách mở yêu cầu chung, mỗi nhà vườn trong `bids`
 * chào giá, khách nhờ BQL điều phối, BQL gửi phương án theo `lines` (số lượng theo chỉ số trong `bids`),
 * khách chấp nhận. `quantity` là số lượng yêu cầu; phương án thiếu thì khách xác nhận chấp nhận thiếu.
 */
export async function makeHistoricalOrder(
  ctx,
  { admin, buyer, categoryId, quantity = 1000, neededOn, bids, lines },
) {
  const request = await openRequest(ctx, buyer, categoryId, {
    quantity,
    ...(neededOn ? { neededOn } : {}),
  });
  for (const b of bids) {
    const result = await placeBid(ctx, b.artisan, request.id, {
      unitPrice: b.unitPrice,
      quantity: b.quantity,
      ...(b.deliverableOn ? { deliverableOn: b.deliverableOn } : {}),
      ...(b.validUntil ? { validUntil: b.validUntil } : {}),
    });
    if (result.status !== 200) throw new Error(`Chào giá lỗi ${JSON.stringify(result.body)}`);
  }
  const coordination = await buyer.client.post(
    `/api/quotation-requests/${request.id}/request-coordination`,
  );
  if (coordination.status !== 200) throw new Error(JSON.stringify(coordination.body));
  const detail = (await buyer.client.get(`/api/quotation-requests/${request.id}`)).body;
  const bidOf = (artisan) => detail.bids.find((x) => x.artisan.slug === artisan.slug);
  const plan = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
    lines: lines.map((l) => ({ bidId: bidOf(bids[l.bid].artisan).id, quantity: l.quantity })),
    note: 'Phương án thử nghiệm',
  });
  if (plan.status !== 201) throw new Error(JSON.stringify(plan.body));
  const sent = await admin.post(`/api/admin/plans/${plan.body.id}/send`, {
    version: plan.body.version,
  });
  if (sent.status !== 200) throw new Error(JSON.stringify(sent.body));
  const total = lines.reduce((s, l) => s + l.quantity, 0);
  const accepted = await buyer.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
    planId: sent.body.id,
    planVersion: sent.body.version,
    confirmPartial: total < quantity,
  });
  if (accepted.status !== 200) throw new Error(JSON.stringify(accepted.body));
  await markHistoricalOrder(ctx, accepted.body.id);
  const order = (await buyer.client.get(`/api/orders/${accepted.body.id}`)).body;
  return { request, order, bidOf };
}

/** Đưa fixture về dấu trạng thái của đơn được lưu trước migration thương mại. */
export async function markHistoricalOrder(ctx, id) {
  await ctx.database.query('UPDATE orders SET status = NULL, "depositDueAt" = NULL WHERE id = $1', [
    id,
  ]);
}

/** Các ca độc lập dùng chung khách mẫu và đồng hồ cố định. Chỉ đặt lại quota RFQ của khách mẫu. */
export async function resetRfqLimit(ctx, ...buyers) {
  const keys = buyers.map(({ id }) => createHash('sha256').update(`rfq-send:${id}`).digest('hex'));
  await ctx.database.query('DELETE FROM rate_limit_buckets WHERE key = ANY($1)', [keys]);
}

export async function checkoutFields(client, addressId) {
  const cart = (await client.get('/api/cart')).body;
  const address = (await client.get('/api/auth/addresses')).body.find((a) => a.id === addressId);
  return {
    revision: cart.revision,
    addressSnapshot: JSON.stringify([
      address.recipientName,
      address.recipientPhone,
      address.address,
      address.ward,
      address.district,
    ]),
  };
}
