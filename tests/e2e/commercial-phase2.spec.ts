import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { e2eDatabaseUrl } from '../../scripts/e2e-database.mjs';
import { registerMember } from './accounts';
import { test } from './fixtures';
import { verifyBuyer } from './verification';
import { totpCode } from './totp';

const demo = 'Demo12345';
const image = 'apps/api/seed-assets/generated/review-morning-delivery.jpg';

interface Order {
  id: string;
  title: string;
  allocations: { id: string; status: string; artisan: { name: string; slug: string } }[];
}
interface Shipment {
  id: string;
  allocationId: string;
  orderId: string;
  orderCode: string;
  farmName: string;
  otp?: string;
}
interface Claim {
  id: string;
  orderId: string;
  status: string;
  version: number;
}

async function call<T>(
  api: APIRequestContext,
  path: string,
  data?: object,
  method = 'POST',
): Promise<T> {
  const response = await api.fetch(path, {
    method: data === undefined ? 'GET' : method,
    data,
    headers: { 'X-vCraft-Request': '1', 'Idempotency-Key': randomUUID() },
  });
  expect(response.ok(), `${path} · ${response.status()} · ${await response.text()}`).toBeTruthy();
  return (await response.json()) as T;
}

async function login(page: Page, name: string) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(`${name}@demo.vbloom.example`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(demo);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

async function noOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
}

async function confirm(page: Page, label: string, scope: Page | Locator = page) {
  await scope.getByRole('button', { name: label, exact: true }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: label, exact: true }).click();
}

async function selectShipperStop(
  page: Page,
  groupName: RegExp,
  target: Pick<Shipment, 'farmName' | 'orderCode'>,
) {
  const active = page.getByRole('article');
  const isTargetActive = async () =>
    (await active.getByRole('heading', { level: 2, name: target.farmName, exact: true }).count()) >
      0 && (await active.getByText(target.orderCode).count()) > 0;

  if (!(await isTargetActive())) {
    const groupChip = page
      .getByRole('group', { name: 'Nhóm điểm giao' })
      .getByRole('button', { name: groupName });
    if ((await groupChip.count()) > 0) {
      await groupChip.click();
    }
  }

  if (!(await isTargetActive())) {
    const others = page.getByRole('region', { name: /Các điểm khác|Cả tuyến giao hàng/ });
    const tried = new Set<string>();
    for (let step = 0; step < 20; step += 1) {
      if (await isTargetActive()) break;
      const candidates = others
        .getByRole('list')
        .getByRole('button')
        .filter({ hasText: target.farmName });
      const count = await candidates.count();
      let clicked = false;
      for (let index = 0; index < count; index += 1) {
        const candidate = candidates.nth(index);
        const isCurrent = (await candidate.getAttribute('aria-current')) === 'true';
        const text = ((await candidate.textContent()) ?? '').trim();
        if (isCurrent || tried.has(text)) continue;
        tried.add(text);
        await candidate.click();
        clicked = true;
        break;
      }
      if (!clicked) break;
    }
  }

  await expect(active).toHaveCount(1);
  await expect(
    active.getByRole('heading', { level: 2, name: target.farmName, exact: true }),
  ).toBeVisible();
  await expect(active.getByText(target.orderCode)).toBeVisible();
  return active;
}

async function orderForDeposit(buyer: Page, seller: Page, width: number, farmSlug: string) {
  const session = await call<{ user: { fullName: string; phone: string; email: string } }>(
    buyer.request,
    '/api/auth/me',
  );
  const profile = await call<{ mainCategoryId: string }>(seller.request, '/api/artisans/me');
  const categories = await call<{ id: string; slug: string }[]>(buyer.request, '/api/categories');
  const cat =
    profile.mainCategoryId ??
    categories.find((c) => c.slug === (width === 360 ? 'hoa-hong' : 'hoa-ly'))!.id;
  const plusDays = (days: number) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
      new Date(Date.now() + days * 86_400_000),
    );
  const quote = await call<{ id: string }>(buyer.request, '/api/quotation-requests', {
    title: `Hoa kiểm thử thương mại ${width} ${randomUUID().slice(0, 6)}`,
    categoryId: cat,
    specification: 'Đóng gói từng bó 20 cành, giao sáng tại Tây Tựu.',
    quantity: 100,
    unit: 'canh',
    neededOn: plusDays(10),
    receiveMethod: 'pickup',
    scope: 'targeted',
    targetArtisanSlug: farmSlug,
    contactName: session.user.fullName,
    contactPhone: session.user.phone,
    contactEmail: session.user.email,
  });
  await call(buyer.request, `/api/quotation-requests/${quote.id}/send`, {});
  const bid = await call<{ myBid: { id: string; version: number } }>(
    seller.request,
    `/api/my/invitations/${quote.id}/bid`,
    { quantity: 100, unitPrice: 10000, deliverableOn: plusDays(8), validUntil: plusDays(5) },
    'PUT',
  );
  return call<Order>(buyer.request, `/api/quotation-requests/${quote.id}/accept-bid`, {
    bidId: bid.myBid.id,
    bidVersion: bid.myBid.version,
  });
}

test('Đặt cọc trên hai tab: gửi biên lai thì mã chuyển tiền đang mở dừng nhận thanh toán', async ({
  browser,
  page,
}, info) => {
  test.slow();
  const width = info.project.use.viewport?.width ?? 1280;
  const seller = await browser.newPage();
  const email = `proof-${randomUUID().slice(0, 8)}@test.example`;
  try {
    await registerMember(page.request, { email, password: demo, phone: '0988888888' });
    await verifyBuyer(page.request, email);
    await login(seller, width === 360 ? 'hongbahanh' : 'vuonlycothu');
    const farmSlug = width === 360 ? 'hong-tay-tuu-ba-hanh' : 'vuon-ly-co-thu';
    const order = await orderForDeposit(page, seller, width, farmSlug);
    const path = '/don-hang/' + order.id;
    const create = (tab: Page) => tab.getByRole('button', { name: 'Tạo yêu cầu thanh toán' });
    await page.goto(path);
    await page.getByLabel('Phương thức thanh toán').selectOption('vietqr');
    await create(page).click();
    const qr = page.getByRole('img', { name: 'Mã VietQR thanh toán đơn hàng' });
    await expect(qr).toBeVisible();

    const second = await page.context().newPage();
    await second.goto(path);
    await second.getByLabel('Phương thức thanh toán').selectOption('manual_bank');
    await create(second).click();
    await second.getByLabel('Ảnh biên lai chuyển khoản', { exact: true }).setInputFiles(image);
    await second.getByRole('button', { name: 'Gửi biên lai riêng tư' }).click();
    await expect(second.getByText('Đang đối soát biên lai của bạn')).toBeVisible();
    await expect(create(second)).toHaveCount(0);
    await page.bringToFront();
    await expect(page.getByRole('dialog').getByText('Đang đối soát biên lai của bạn')).toBeVisible({
      timeout: 15_000,
    });
    await expect(qr).toHaveCount(0);
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(create(page)).toHaveCount(0);
    await noOverflow(page);
    await page.goto('/khach-hang');
    await expect(
      page.getByRole('link').and(page.locator(`a[href="${path}#thanh-toan"]`)),
    ).toBeVisible();
    await expect(page.getByText('Đang đối soát biên lai', { exact: true })).toBeVisible();
    await noOverflow(page);
  } finally {
    await seller.close();
  }
});

test('SC-06/07/08: VietQR, bàn giao xe lạnh, tải biên nhận, rút tiền và hòa giải', async ({
  browser,
}, info) => {
  test.slow();
  const width = info.project.use.viewport?.width ?? 1280;
  const contexts = await Promise.all(
    Array.from({ length: 5 }, () =>
      browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true }),
    ),
  );
  const [buyer, seller, courier, coordinator, finance] = (await Promise.all(
    contexts.map((context) => context.newPage()),
  )) as [Page, Page, Page, Page, Page];
  const farmName = width === 360 ? 'hongbahanh' : 'vuonlycothu';
  const farmSlug = width === 360 ? 'hong-tay-tuu-ba-hanh' : 'vuon-ly-co-thu';
  const financeName = `finance-e2e-${randomUUID().slice(0, 8)}`;
  const db = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await db.connect();
  try {
    // Hai viewport có phiên và bộ xác thực độc lập, dùng cùng mật khẩu demo đã băm.
    await db.query(
      `INSERT INTO accounts (email,"passwordHash",role,status,"fullName",phone,"emailVerifiedAt")
       SELECT $1,"passwordHash",role,status,"fullName",phone,now() FROM accounts WHERE email = 'finance-admin@demo.vbloom.example'`,
      [`${financeName}@demo.vbloom.example`],
    );
    await Promise.all([
      login(buyer, 'khachmua2'),
      login(seller, farmName),
      login(courier, 'shipper'),
      login(coordinator, 'coordinator'),
      login(finance, financeName),
    ]);

    const order = await orderForDeposit(buyer, seller, width, farmSlug);
    await buyer.goto(`/don-hang/${order.id}`);
    // SePay là mặc định khi đã cấu hình; ca này kiểm đường VietQR có mô phỏng của sandbox nên chọn rõ.
    const method = buyer.getByLabel('Phương thức thanh toán');
    await expect(method).toHaveValue('sepay');
    await method.selectOption('vietqr');
    await buyer.getByRole('button', { name: 'Tạo yêu cầu thanh toán' }).click();
    await expect(buyer.getByRole('img', { name: 'Mã VietQR thanh toán đơn hàng' })).toBeVisible();
    await buyer.getByRole('button', { name: 'Mô phỏng thanh toán thành công' }).click();
    await expect(buyer.getByText('Đang sản xuất', { exact: true })).toBeVisible();
    const download = buyer.waitForEvent('download');
    await buyer.getByRole('link', { name: /Biên nhận thanh toán.*PDF/ }).click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
    await noOverflow(buyer);

    const sales = await call<{ items: { id: string; title: string }[] }>(
      buyer.request,
      '/api/orders',
    );
    const cold = sales.items.find((item) => item.title.includes('Xe lạnh gom hoa'))!;
    const coldOrder = await call<Order>(buyer.request, `/api/orders/${cold.id}`);
    const assigned = coldOrder.allocations.find((part) => part.artisan.slug === farmSlug)!;
    const drop = (await call<Shipment[]>(buyer.request, `/api/orders/${cold.id}/shipments`)).find(
      (row) => row.allocationId === assigned.id,
    )!;
    await courier.goto('/giao-hang');
    const activeStop = courier.getByRole('article');
    await expect(activeStop).toHaveCount(1);
    await expect(activeStop).toBeVisible();
    await expect(courier.getByLabel('Tên người nhận')).toHaveCount(0);
    const card = await selectShipperStop(courier, /^Chờ bàn giao/, drop);
    await expect(card.getByRole('link', { name: 'Gọi người nhận' })).toHaveAttribute(
      'href',
      /^tel:/,
    );
    await expect(card.getByRole('link', { name: 'Chỉ đường lấy hoa' })).toHaveAttribute(
      'href',
      /google\.com\/maps\/search/,
    );
    await expect(card.getByRole('link', { name: 'Chỉ đường giao' })).toHaveAttribute(
      'href',
      /google\.com\/maps\/search/,
    );
    await card.getByRole('button', { name: 'Nhận hàng và bắt đầu giao' }).click();
    await expect(card.getByRole('button', { name: 'Mở phiếu bàn giao' })).toBeVisible();
    await selectShipperStop(courier, /^Đang giao/, drop);
    await expect(card.getByRole('link', { name: 'Gọi người nhận' })).toHaveAttribute(
      'href',
      /^tel:/,
    );
    await expect(card.getByRole('link', { name: 'Chỉ đường giao' })).toHaveAttribute(
      'href',
      /google\.com\/maps\/search/,
    );
    await expect(card.getByLabel('Tên người nhận')).toHaveCount(0);
    await card.getByRole('button', { name: 'Mở phiếu bàn giao' }).click();
    await expect(card.getByLabel('Tên người nhận')).toBeVisible();
    await card.getByLabel('Tên người nhận').fill('Khách thử nghiệm');
    await card.getByRole('button', { name: 'Đóng phiếu' }).click();
    await expect(card.getByLabel('Tên người nhận')).toHaveCount(0);
    await expect(card.getByText('Đã lưu tạm thông tin đang nhập ở điểm này.')).toBeVisible();
    await card.getByRole('button', { name: 'Mở phiếu bàn giao' }).click();
    await expect(card.getByLabel('Tên người nhận')).toHaveValue('Khách thử nghiệm');
    const pin = (await call<Shipment[]>(buyer.request, `/api/orders/${cold.id}/shipments`)).find(
      (row) => row.id === drop.id,
    )!.otp!;
    await card.getByLabel('Ảnh bàn giao', { exact: true }).setInputFiles(image);
    await card.getByLabel('Mã nhận hàng (4 số)', { exact: true }).fill(pin);
    await card.getByRole('button', { name: 'Xác nhận bàn giao' }).click();
    await courier
      .getByRole('dialog', { name: 'Xác nhận bàn giao' })
      .getByRole('button', { name: 'Ghi nhận đã giao' })
      .click();
    await expect(courier.getByRole('button', { name: 'Xác nhận bàn giao' })).toBeHidden();
    const deliveredCard = await selectShipperStop(courier, /^Đã bàn giao/, drop);
    await expect(deliveredCard.getByText('Đã bàn giao', { exact: true })).toBeVisible();
    await expect(deliveredCard.getByText('Khách thử nghiệm', { exact: true })).toBeVisible();
    await expect(deliveredCard.getByText('Nhận lúc', { exact: true })).toBeVisible();
    await noOverflow(courier);

    await buyer.goto(`/don-hang/${cold.id}`);
    // Một phần đã giao thì nút xác nhận nằm ở dải trạng thái đầu trang; khi hai khổ màn hình cùng giao hai phần của
    // đơn xe lạnh dùng chung này (chạy song song) thì nút nằm ở từng phần phân bổ, nên tìm cả hai chỗ, đúng vườn của ca.
    await expect(
      buyer.getByRole('heading', { name: assigned.artisan.name, exact: true }),
    ).toBeVisible();
    const confirmLabel = new RegExp(
      '^Xác nhận đã nhận .+ từ ' +
        assigned.artisan.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
        '$',
    );
    const summary = buyer
      .getByRole('region', { name: 'Trạng thái và bước tiếp theo' })
      .getByRole('button', { name: confirmLabel, exact: true });
    const ownPart = buyer
      .getByRole('listitem')
      .filter({ has: buyer.getByRole('heading', { name: assigned.artisan.name, exact: true }) })
      .getByRole('button', { name: confirmLabel, exact: true });
    await summary.or(ownPart).first().click();
    await expect(buyer.getByRole('dialog')).toContainText('sau phí sàn');
    await buyer
      .getByRole('dialog')
      .getByRole('button', { name: confirmLabel, exact: true })
      .click();
    await expect(buyer.getByText('Đã kiểm nhận', { exact: true }).first()).toBeVisible();
    await noOverflow(buyer);
    await seller.goto('/quan-ly/vi-tien');
    await seller.getByLabel('Số tiền muốn rút (đồng)').fill(width === 360 ? '220001' : '220002');
    await seller.getByRole('button', { name: 'Gửi yêu cầu rút tiền' }).click();
    await expect(seller.getByText(/Đã gửi yêu cầu rút tiền/)).toBeVisible();
    await noOverflow(seller);

    await finance.goto('/tai-khoan?muc=bao-mat');
    const mfa = finance.locator('#xac-thuc-hai-buoc');
    await mfa.getByLabel('Mật khẩu hiện tại').fill(demo);
    await mfa.getByRole('button', { name: 'Thiết lập ứng dụng xác thực' }).click();
    await expect(mfa.getByRole('img')).toBeVisible();
    await mfa
      .getByLabel('Mã 6 số từ ứng dụng xác thực')
      .fill(totpCode((await mfa.locator('code').textContent())!));
    await mfa.getByRole('button', { name: 'Bật xác thực hai bước' }).click();
    await expect(mfa.getByText('Phiên này đã được xác thực trong 10 phút.')).toBeVisible();
    await finance.goto('/quan-tri/tai-chinh');
    await finance.getByRole('tab', { name: /Rút tiền chờ duyệt/ }).click();
    const withdrawal = finance
      .getByRole('row')
      .filter({ hasText: width === 360 ? '220.001' : '220.002' });
    await withdrawal.getByRole('button', { name: 'Duyệt rút tiền', exact: true }).click();
    await finance
      .getByRole('dialog')
      .getByRole('button', { name: 'Duyệt rút tiền', exact: true })
      .click();
    await withdrawal.getByRole('button', { name: 'Ghi nhận đã chuyển tiền' }).click();
    const paid = finance.getByRole('dialog', { name: /Ghi nhận đã chuyển tiền/ });
    await paid.getByLabel('Mã giao dịch ngân hàng').fill(`E2E-${randomUUID()}`);
    await paid.getByRole('button', { name: 'Ghi nhận đã chuyển tiền', exact: true }).click();
    await expect(withdrawal).toHaveCount(0);
    const payoutFilters = finance.getByRole('group', { name: 'Lọc yêu cầu rút tiền' });
    await payoutFilters.getByText(/^Lịch sử /).click();
    await expect(payoutFilters.getByRole('radio', { name: /^Lịch sử / })).toBeChecked();
    await expect(withdrawal.getByText(/Đã chuyển tiền/)).toBeVisible();
    await noOverflow(finance);

    const balance = await call<{ id: string }>(buyer.request, `/api/orders/${order.id}/payments`, {
      provider: 'momo',
    });
    await call(buyer.request, `/api/payments/${balance.id}/simulate`, {});
    const part = order.allocations[0]!;
    await call(seller.request, `/api/allocations/${part.id}/start`, {});
    await seller.goto('/quan-ly/phan-viec/' + order.id);
    await seller.getByText('Chuẩn bị cho khách nhận một lần', { exact: true }).click();
    await expect(seller.getByLabel('Hình thức giao', { exact: true })).toHaveValue('pickup');
    await seller.getByLabel('Khung giờ giao', { exact: true }).selectOption('04:00-07:00');
    await expect(seller.getByText('100 cành', { exact: true }).last()).toBeVisible();
    const planned = seller.waitForResponse(
      (response) =>
        response.url().endsWith('/api/allocations/' + part.id + '/shipments') &&
        response.request().method() === 'POST',
    );
    await seller.getByRole('button', { name: 'Đóng gói và lập chuyến' }).click();
    const response = await planned;
    expect(response.status()).toBe(201);
    const delivery = (await response.json()) as { id: string };
    await expect(seller.getByRole('link', { name: /Mở chuyến giao/ })).toHaveAttribute(
      'href',
      '/giao-hang?chuyen=' + delivery.id,
    );
    await call(seller.request, `/api/shipments/${delivery.id}/dispatch`, {});
    const ownDelivery = (
      await call<Shipment[]>(buyer.request, `/api/orders/${order.id}/shipments`)
    ).find((row) => row.id === delivery.id)!;
    const code = ownDelivery.otp!;
    await seller.goto('/giao-hang');
    const newDrop = seller
      .getByRole('article')
      .filter({ hasText: ownDelivery.orderCode })
      .filter({ has: seller.getByLabel('Tên người nhận') })
      .first();
    await newDrop.getByLabel('Ảnh bàn giao', { exact: true }).setInputFiles(image);
    await newDrop.getByLabel('Tên người nhận').fill('Khách nhận tại vườn');
    await newDrop.getByLabel('Mã nhận hàng (4 số)').fill(code);
    await newDrop.getByRole('button', { name: 'Xác nhận bàn giao' }).click();
    await seller
      .getByRole('dialog', { name: 'Xác nhận bàn giao' })
      .getByRole('button', { name: 'Ghi nhận đã giao' })
      .click();
    await expect(seller.getByText('Khách nhận tại vườn', { exact: true })).toBeVisible();
    // Sau khi bàn giao, ô nhập tên người nhận biến mất nên tìm lại thẻ theo mã đơn và tên người nhận vừa ghi.
    await expect(
      seller
        .getByRole('article')
        .filter({ hasText: ownDelivery.orderCode })
        .filter({ hasText: 'Khách nhận tại vườn' })
        .getByText('Nhận lúc', { exact: true }),
    ).toBeVisible();
    const pastTrips = seller.getByRole('table', { name: 'Chuyến các ngày trước' });
    if (width !== 360 || (await pastTrips.count()) > 0) {
      await expect(pastTrips).toBeVisible();
      const firstHistoryLink = pastTrips.getByRole('link').first();
      await expect(firstHistoryLink).toHaveAttribute('href', /^\/quan-ly\/phan-viec\//);
      await firstHistoryLink.click();
      await expect(seller).toHaveURL(/\/quan-ly\/phan-viec\//);
      await expect(
        seller.getByRole('heading', { name: 'Phần việc được giao', exact: true }),
      ).toBeVisible();
      await noOverflow(seller);
      await seller.goBack();
      await expect(pastTrips).toBeVisible();
    }
    await buyer.goto(`/don-hang/${order.id}`);
    await buyer.getByText('Gửi khiếu nại trong thời hạn kiểm nhận', { exact: true }).click();
    await buyer.getByLabel('Số tiền yêu cầu hoàn (đồng)').fill('100000');
    await buyer
      .getByLabel('Mô tả sự việc')
      .fill('Một phần hoa bị dập trong thùng, cần kiểm tra khi giao.');
    await buyer.getByLabel('Ảnh minh chứng', { exact: true }).setInputFiles(image);
    await buyer.getByRole('button', { name: 'Gửi khiếu nại', exact: true }).click();
    await expect(
      buyer.getByRole('link', { name: 'Theo dõi khiếu nại', exact: true }).last(),
    ).toBeVisible();
    const claim = (await call<Claim[]>(buyer.request, '/api/disputes')).find(
      (row) => row.orderId === order.id,
    )!;
    expect(claim.status).toBe('awaiting_vendor_response');
    await seller.goto(`/quan-ly/phan-viec/${order.id}`);
    const affected = seller.locator('#phan-' + part.id);
    await expect(affected.getByText('Chờ nhà vườn phản hồi', { exact: true })).toBeVisible();
    await expect(affected.getByText(/Hạn phản hồi/)).toBeVisible();
    const link = affected.getByRole('link', { name: 'Xem yêu cầu khiếu nại' });
    await expect(link).toHaveAttribute('href', `/quan-ly/khieu-nai/${claim.id}`);
    await link.click();
    await expect(seller.getByRole('link', { name: 'Xem đơn hàng', exact: true })).toHaveAttribute(
      'href',
      `/quan-ly/phan-viec/${order.id}#phan-${part.id}`,
    );
    const sellerStatus = seller.getByRole('region', { name: 'Trạng thái và bước tiếp theo' });
    await expect(sellerStatus.getByText('Hạn phản hồi', { exact: false })).toBeVisible();
    await sellerStatus.getByRole('link', { name: 'Phản hồi khiếu nại' }).click();
    await expect(seller).toHaveURL(/#phan-hoi$/);
    await seller
      .getByLabel('Nội dung phản hồi')
      .fill('Đã đóng gói và kiểm tra trước khi bàn giao.');
    await seller.getByLabel('Ảnh đối chứng', { exact: true }).setInputFiles(image);
    await seller.getByRole('button', { name: 'Gửi phản hồi' }).click();
    await expect(seller.getByText(/Đang hòa giải/).first()).toBeVisible();
    await coordinator.goto(`/quan-tri/don-hang/${order.id}`);
    const adminPart = coordinator.locator('#phan-' + part.id);
    await expect(adminPart.getByText('Chờ điều phối hòa giải')).toBeVisible();
    await expect(adminPart.getByText(/Hạn phản hồi/)).toHaveCount(0);
    await adminPart.getByRole('link', { name: 'Mở khiếu nại' }).click();
    await expect(coordinator).toHaveURL(new RegExp('/quan-tri/phan-anh/' + claim.id + '$'));
    await coordinator.getByRole('link', { name: 'Đến phần quyết định' }).click();
    await expect(coordinator).toHaveURL(/#quyet-dinh$/);
    await expect(coordinator).toHaveURL(/#quyet-dinh$/);
    await coordinator
      .getByLabel('Lý do quyết định')
      .fill('Hoàn một phần theo đối chiếu ảnh của hai bên.');
    await coordinator.getByRole('button', { name: 'Ban hành quyết định' }).click();
    await expect(coordinator.getByText(/Chờ xử lý quyết định/).first()).toBeVisible();
    await noOverflow(coordinator);
    await finance.goto(`/quan-tri/phan-anh/${claim.id}`);
    await confirm(finance, 'Thực hiện quyết toán');
    await expect(finance.getByText(/Đã đóng/).first()).toBeVisible();
    await noOverflow(finance);
  } finally {
    await db.end();
    await Promise.all(contexts.map((context) => context.close()));
  }
});
