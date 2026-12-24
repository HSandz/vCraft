import { markHistoricalOrder, test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { sentValue } from './combobox';
import { applyFarm } from './accounts';
import { toast } from './toast';

/**
 * Vòng 7: sửa nhập liệu (A1…A6) và các màn hình còn thiếu của TEC-03 (B1…B5). Chạy ở 390 và 1440 px (xem
 * playwright.config.ts). Dữ liệu là dữ liệu demo thật của API E2E; các lệnh gọi API trong test chỉ dựng tình huống
 * (gửi yêu cầu, chào giá...), còn các điều được kiểm tra đều đi qua giao diện. Đặt E2E_SHOTS=<thư mục> để lưu ảnh
 * chụp từng màn hình khi xem lại thủ công.
 */

const demoPassword = 'Demo12345';
const buyerEmail = 'khachmua1@demo.vbloom.example';
const adminEmail = 'quantri@vbloom.example';
const adminPassword = 'Admin12345';
const hanh = 'hongbahanh@demo.vbloom.example';
const hanhProduct = 'hong-do-bo-15-canh-hong-tay-tuu-ba-hanh';
const cucProduct = 'cuc-pha-le-vang-bo-10-canh-vuon-cuc-ong-lam';
const growers = ['vuoncuclam@demo.vbloom.example', 'cuc-minh@demo.vbloom.example'];
// Ảnh PNG 1×1 làm nền bản đồ, để kiểm tra không phụ thuộc mạng ngoài (như map-tiles.spec.ts).
const tilePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

const vnDay = (offset = 0) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
const vi = (value: number) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value);
const NBSP = String.fromCharCode(160);
const money = (value: number) => `${vi(value)}${NBSP}đ`;
const unique = () => randomUUID().slice(0, 8);
/** Bỏ dấu để gõ như người dùng không bật bộ gõ tiếng Việt. */
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

async function login(page: Page, email: string, password = demoPassword) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

async function api<T = unknown>(
  page: Page,
  method: string,
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await page.request.fetch(path, {
    method,
    data,
    headers: { 'X-vCraft-Request': '1', 'Idempotency-Key': randomUUID() },
  });
  const text = await response.text();
  expect(response.ok(), `${method} ${path} → ${response.status()} ${text}`).toBeTruthy();
  return (text ? JSON.parse(text) : null) as T;
}

async function shot(page: Page, name: string, target?: Locator) {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${name}-${page.viewportSize()!.width}.png`);
  if (target) await target.screenshot({ path });
  else await page.screenshot({ path, fullPage: true });
}
const locationPanel = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: 'Vị trí vườn' }) });

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
}

const categoryId = async (page: Page, slug: string) =>
  (await api<{ id: string; slug: string }[]>(page, 'GET', '/api/categories')).find(
    (item) => item.slug === slug,
  )!.id;

/** Dựng và gửi một yêu cầu qua API; trả về id và mã. */
async function sendRequest(buyer: Page, overrides: Record<string, unknown> = {}) {
  const body = {
    categoryId: await categoryId(buyer, 'hoa-hong'),
    title: 'Yêu cầu thử ' + unique(),
    specification: 'Hoa chọn đều, bó gọn, giao đúng hẹn để dùng cho sự kiện.',
    quantity: 300,
    unit: 'bo',
    neededOn: vnDay(20),
    receiveMethod: 'pickup',
    scope: 'targeted',
    targetArtisanSlug: await slugOf(buyer, 'hong-tay-tuu-ba-hanh'),
    contactName: 'Khách mua thử',
    contactPhone: '0987654321',
    contactEmail: 'khach@test.example',
    ...overrides,
  };
  const draft = await api<{ id: string }>(buyer, 'POST', '/api/quotation-requests', body);
  const sent = await api<{ id: string; code: string; title: string }>(
    buyer,
    'POST',
    `/api/quotation-requests/${draft.id}/send`,
  );
  return { id: sent.id, code: sent.code, title: body.title as string };
}
const slugOf = async (page: Page, slug: string) =>
  (await api<{ slug: string }>(page, 'GET', `/api/artisans/${slug}`)).slug;

const bid = (grower: Page, id: string, overrides: Record<string, unknown> = {}) =>
  api(grower, 'PUT', `/api/my/invitations/${id}/bid`, {
    unitPrice: 3200,
    quantity: 300,
    deliverableOn: vnDay(12),
    validUntil: vnDay(15),
    note: 'Giá đã gồm bó',
    ...overrides,
  });

async function stubTiles(page: Page) {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tilePng }),
  );
}

test.describe('A1, A6: nút luôn bấm được và ô tiền không đổi số lặng lẽ', () => {
  test('gửi yêu cầu: nút bấm được khi đang đếm, đếm lỗi hoặc không có vườn; lý do hiện ở ô phân loại', async ({
    page,
  }) => {
    await login(page, buyerEmail);
    await page.goto('/yeu-cau-bao-gia/tao');
    const nextStep = page.getByRole('button', { name: 'Tiếp tục', exact: true });
    const category = page.getByRole('combobox', { name: 'Phân loại hoa' });
    await page.getByLabel('Tiêu đề', { exact: true }).fill('Kiểm tra nút gửi ' + unique());
    await page
      .getByLabel('Mô tả quy cách')
      .fill('Hoa chọn đều, bó gọn, giao đúng hẹn cho sự kiện.');
    await page.getByLabel('Số lượng', { exact: true }).fill('100');

    // 1) Số nhà vườn phù hợp còn đang tải: bấm vẫn được và lý do nói rõ là đang đếm (không phải "0 vườn").
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/quotation-requests/suitable-artisans*', async (route) => {
      await gate;
      await route.continue();
    });
    await category.fill('hong');
    await page.getByRole('option', { name: 'Hoa hồng' }).click();
    await nextStep.click();
    await page.getByLabel('Ngày cần giao').fill(vnDay(10));
    await expect(page.getByText('Đang đếm nhà vườn phù hợp…')).toBeVisible();
    await nextStep.click();
    await expect(category).toHaveAttribute('aria-invalid', 'true');
    await expect(category).toBeFocused();
    await expect(
      page.getByText('Đang đếm nhà vườn phù hợp. Chờ vài giây rồi gửi lại.'),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toBeHidden();
    await shot(page, 'a1-counting');
    release();
    await nextStep.click();
    await expect(page.getByRole('status').filter({ hasText: /nhà vườn phù hợp$/ })).toBeVisible();
    await page.unroute('**/api/quotation-requests/suitable-artisans*');

    // 2) Đếm lỗi: thông báo riêng, có nút "Thử lại", và bấm tiếp vẫn giải thích được.
    await page.getByRole('button', { name: 'Quay lại', exact: true }).click();
    await page.route('**/api/quotation-requests/suitable-artisans*', (route) =>
      route.fulfill({ status: 400, json: { code: 'TEST', message: 'Không đếm được lúc này.' } }),
    );
    await category.fill('cuc');
    await page.getByRole('option', { name: 'Hoa cúc' }).click();
    await nextStep.click();
    await expect(page.getByText('Không đếm được lúc này.')).toBeVisible();
    await nextStep.click();
    await expect(
      page.getByText('Chưa đếm được số nhà vườn phù hợp. Bấm “Thử lại” ở dưới rồi gửi lại.'),
    ).toBeVisible();
    await expect(category).toHaveAttribute('aria-invalid', 'true');
    await shot(page, 'a1-count-error');

    // 3) Đếm được 0: lý do khác, đổi phân loại hoặc chỉ định vườn (điều kiện mạng giả lập vì demo mọi loại đều có vườn).
    await page.unroute('**/api/quotation-requests/suitable-artisans*');
    await page.route('**/api/quotation-requests/suitable-artisans*', (route) =>
      route.fulfill({ json: { count: 0 } }),
    );
    await nextStep.click();
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByText('0 nhà vườn phù hợp')).toBeVisible();
    await nextStep.click();
    await expect(
      page.getByText('Đổi phân loại hoa hoặc gửi chỉ định cho một nhà vườn.'),
    ).toBeVisible();

    // 4) Số thật: sang bước xem lại, hộp xác nhận mở; thoát ra không gửi gì.
    await page.unroute('**/api/quotation-requests/suitable-artisans*');
    await category.fill('hong');
    await page.getByRole('option', { name: 'Hoa hồng' }).click();
    await nextStep.click();
    await expect(
      page.getByRole('status').filter({ hasText: /^\d+ nhà vườn phù hợp$/ }),
    ).toBeVisible();
    await nextStep.click();
    await page.getByRole('button', { name: 'Gửi yêu cầu báo giá' }).click();
    const dialog = page.getByRole('dialog', { name: 'Gửi yêu cầu báo giá?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Quay lại' }).click();
    await expect(page).toHaveURL(/yeu-cau-bao-gia\/tao/);
    await noOverflow(page);
  });

  test('tạo lô khi chưa có sản phẩm: nút bấm được và lỗi nói rõ lý do', async ({
    page,
    browser,
  }) => {
    // Nhà vườn mới được duyệt, chưa có sản phẩm nào.
    const email = `vuon-moi-${unique()}@test.example`;
    const admin = await browser.newPage();
    await login(admin, adminEmail, adminPassword);
    const categoryOwn = await categoryId(page, 'hoa-cuc');
    await applyFarm(page.request, {
      email,
      password: 'Matkhau123',
      ownerName: 'Chủ hộ thử nghiệm',
      phone: '0912345678',
      name: 'Vườn mới ' + unique(),
      address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
      mainCategoryId: categoryOwn,
    });
    const me = await api<{ id: string; version: number }>(page, 'GET', '/api/artisans/me');
    await api(admin, 'POST', `/api/admin/artisans/${me.id}/approve`, { version: me.version });
    await admin.close();

    await page.goto('/quan-ly/lo?tao=1');
    await page.getByLabel('Tên lứa').fill('Lứa thử ' + unique());
    await page.getByLabel('Ngày bắt đầu').fill(vnDay(0));
    const create = page.getByRole('button', { name: 'Tạo lô hoa' });
    await expect(create).toBeEnabled();
    await create.click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Bạn chưa có sản phẩm nào để gắn vào lô' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Đến trang sản phẩm' })).toBeVisible();
    await shot(page, 'a1-lot-no-products');
    await noOverflow(page);
  });

  test('A6: ô tiền báo lỗi cho "3.20", "3,5" và nhóm dấu chấm sai; vẫn nhận "3.200", "3200", "1.200.000"', async ({
    page,
  }) => {
    await login(page, buyerEmail);
    await page.goto('/yeu-cau-bao-gia/tao');
    const price = page.getByLabel('Đơn giá mong muốn (đồng)');
    const sent = sentValue(page, 'desiredUnitPrice');
    for (const wrong of ['3.20', '3,5', '1.2.3', '12.34', '1.2000']) {
      await price.fill(wrong);
      await price.blur();
      await expect(price, wrong).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByText('mỗi nhóm có đúng 3 chữ số')).toBeVisible();
      await expect(sent).toHaveValue('');
      // Giữ nguyên chữ đã gõ để người dùng tự sửa, không đổi thành số khác.
      await expect(price).toHaveValue(wrong);
    }
    await shot(page, 'a6-money-error');
    for (const [typed, shown, amount] of [
      ['3.200', '3.200', '3200'],
      ['3200', '3.200', '3200'],
      ['1.200.000', '1.200.000', '1200000'],
    ] as const) {
      await price.fill(typed);
      await price.blur();
      await expect(price, typed).toHaveAttribute('aria-invalid', 'false');
      await expect(price).toHaveValue(shown);
      await expect(sent).toHaveValue(amount);
    }
    // Gõ từng phím "3.20" rồi thêm "0" thành 3.200 hợp lệ: lỗi tự mất khi chữ đã đúng.
    await price.fill('');
    await price.pressSequentially('3.20');
    await price.blur();
    await expect(price).toHaveAttribute('aria-invalid', 'true');
    await price.focus();
    await page.keyboard.press('End');
    await page.keyboard.type('0');
    await expect(price).toHaveValue('3.200');
    await expect(price).toHaveAttribute('aria-invalid', 'false');
  });
});

/** Ảnh minh chứng cho hồ sơ đăng ký: dùng ảnh mẫu có sẵn trong repo. */

test.describe('A2, A3, A4, A5: xác nhận, nhãn giá, lý do hủy, hạn nhận', () => {
  test('xác nhận chấp nhận chào giá nêu nhà vườn, số lượng, đơn giá, thành tiền; chào giá của vườn ghi "Giá bạn đã chào"', async ({
    browser,
  }) => {
    const buyer = await browser.newPage();
    const grower = await browser.newPage();
    try {
      await login(buyer, buyerEmail);
      await login(grower, hanh);
      const request = await sendRequest(buyer);
      await bid(grower, request.id, { unitPrice: 3200, quantity: 300 });
      const gardener = (
        await api<{ name: string }>(buyer, 'GET', '/api/artisans/hong-tay-tuu-ba-hanh')
      ).name;

      await buyer.goto(`/yeu-cau-bao-gia/${request.id}`);
      await buyer.getByRole('button', { name: 'Chấp nhận chào giá', exact: true }).click();
      const dialog = buyer.getByRole('dialog', { name: 'Chấp nhận chào giá?' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(gardener);
      await expect(dialog).toContainText('300 bó');
      await expect(dialog).toContainText(`${money(3200)} / bó`);
      await expect(dialog).toContainText(money(300 * 3200));
      await expect(dialog).toContainText('Không hoàn tác được');
      await shot(buyer, 'a2-accept-bid');
      await dialog.getByRole('button', { name: 'Quay lại' }).click();
      expect(
        (await api<{ status: string }>(buyer, 'GET', `/api/quotation-requests/${request.id}`))
          .status,
      ).toBe('bidding');

      // A3: trên chào giá của chính nhà vườn, nhãn giá là giá bạn chào, không phải "Giá tham khảo".
      await grower.goto(`/quan-ly/yeu-cau-nhan-duoc/${request.id}`);
      const tag = grower.locator('main').getByText('Giá bạn đã chào', { exact: true });
      await expect(tag).toBeVisible();
      await expect(grower.locator('main').getByText('Giá tham khảo')).toHaveCount(0);
      await shot(grower, 'a3-own-bid');
      await noOverflow(grower);
    } finally {
      await buyer.close();
      await grower.close();
    }
  });

  test('xác nhận chấp nhận phương án nêu số nhà vườn, tổng số lượng và phần thiếu', async ({
    browser,
  }) => {
    const buyer = await browser.newPage();
    const admin = await browser.newPage();
    const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
    try {
      await login(buyer, buyerEmail);
      await login(admin, adminEmail, adminPassword);
      await login(a, growers[0]!);
      await login(b, growers[1]!);
      const request = await sendRequest(buyer, {
        categoryId: await categoryId(buyer, 'hoa-cuc'),
        scope: 'general',
        targetArtisanSlug: undefined,
        quantity: 300,
        unit: 'bo',
      });
      await bid(a, request.id, { quantity: 100 });
      await bid(b, request.id, { quantity: 100 });
      await api(buyer, 'POST', `/api/quotation-requests/${request.id}/request-coordination`);
      const detail = await api<{ bids: { id: string; artisan: { slug: string } }[] }>(
        buyer,
        'GET',
        `/api/quotation-requests/${request.id}`,
      );
      const plan = await api<{ id: string; version: number }>(
        admin,
        'POST',
        `/api/admin/quotation-requests/${request.id}/plans`,
        {
          lines: detail.bids.map((entry) => ({ bidId: entry.id, quantity: 100 })),
          note: 'Thiếu 100 bó vì chưa đủ hộ nhận.',
        },
      );
      await api(admin, 'POST', `/api/admin/plans/${plan.id}/send`, { version: plan.version });

      await buyer.goto(`/yeu-cau-bao-gia/${request.id}`);
      // Phương án thiếu cần khách tích xác nhận chấp nhận thiếu trước khi hộp thoại mở (QT-PB-06).
      await buyer.getByRole('checkbox', { name: /chấp nhận thiếu 100 bó/ }).check();
      await buyer.getByRole('button', { name: 'Chấp nhận phương án', exact: true }).click();
      const dialog = buyer.getByRole('dialog', { name: 'Chấp nhận phương án?' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('Số nhà vườn: 2');
      await expect(dialog).toContainText('Tổng số lượng: 200 bó');
      await expect(dialog).toContainText('Thiếu 100 bó so với yêu cầu');
      await expect(dialog).toContainText(money(200 * 3200));
      await shot(buyer, 'a2-accept-plan');
      await dialog.getByRole('button', { name: 'Quay lại' }).click();
      await noOverflow(buyer);
    } finally {
      for (const page of [buyer, admin, a, b]) await page.close();
    }
  });

  test('yêu cầu bị hủy: lý do có nhãn "Lý do hủy" ở khách mua, nhà vườn và BQL; hạn nhận chỉ hiện khi còn nhận (A4, A5)', async ({
    browser,
  }) => {
    const buyer = await browser.newPage();
    const grower = await browser.newPage();
    const admin = await browser.newPage();
    try {
      await login(buyer, buyerEmail);
      await login(grower, hanh);
      await login(admin, adminEmail, adminPassword);
      const request = await sendRequest(buyer);
      const search = async () => {
        await buyer.goto('/yeu-cau-bao-gia');
        await buyer.getByLabel('Tìm kiếm', { exact: true }).fill(request.title);
        await expect(buyer).toHaveURL(/tim=/);
        return buyer.getByRole('row').filter({ hasText: request.title });
      };
      // A5: còn nhận chào giá thì có hạn; có cả ngày cần giao.
      let row = await search();
      await expect(row.locator('td[data-label="Cần giao"]')).toContainText(/\d{2}\/\d{2}\/\d{4}/);
      await expect(row.locator('td[data-label="Hạn chào giá"]')).toContainText(
        /\d{2}\/\d{2}\/\d{4}/,
      );
      const reason = 'Khách đổi kế hoạch sự kiện ' + unique();
      await api(buyer, 'POST', `/api/quotation-requests/${request.id}/cancel`, { reason });
      row = await search();
      await expect(row.locator('td[data-label="Cần giao"]')).toContainText(/\d{2}\/\d{2}\/\d{4}/);
      await expect(row.locator('td[data-label="Hạn chào giá"]')).toHaveText('—');
      await shot(buyer, 'a5-list-cancelled');

      for (const [page, url] of [
        [buyer, `/yeu-cau-bao-gia/${request.id}`],
        [grower, `/quan-ly/yeu-cau-nhan-duoc/${request.id}`],
        [admin, `/quan-tri/dieu-phoi/${request.id}`],
      ] as const) {
        await page.goto(url);
        const note = page
          .locator('p')
          .filter({ has: page.getByText('Lý do hủy', { exact: true }) });
        await expect(note).toContainText(reason);
        await expect(note.locator('strong')).toHaveText('Lý do hủy');
      }
      await shot(grower, 'a4-cancel-reason-artisan');
      await shot(buyer, 'a4-cancel-reason-buyer');
      await shot(admin, 'a4-cancel-reason-admin');
    } finally {
      for (const page of [buyer, grower, admin]) await page.close();
    }
  });
});

test.describe('B1: chọn vị trí vườn trên bản đồ (QT-BD-07)', () => {
  const email = growers[1]!;
  const open = async (page: Page) => {
    await stubTiles(page);
    await login(page, email);
    await page.goto('/quan-ly/ho-so?muc=vi-tri');
    await expect(page.getByRole('heading', { name: 'Vị trí vườn' })).toBeVisible();
    const map = page.getByLabel('Bản đồ chọn vị trí vườn');
    await expect(map).toBeVisible();
    await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
    await map.scrollIntoViewIfNeeded();
    return map;
  };
  /** Điểm (px) của chân ghim, là nơi tọa độ nằm. */
  const pinFoot = async (page: Page) => {
    const box = (await page.locator('.leaflet-marker-icon').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height };
  };

  test('bấm bản đồ điền tọa độ và đặt ghim đúng chỗ; gõ tọa độ làm ghim di chuyển; lưu được', async ({
    page,
  }) => {
    const map = await open(page);
    const lat = page.getByLabel('Vĩ độ');
    const lng = page.getByLabel('Kinh độ');
    const box = (await map.boundingBox())!;
    const point = { x: box.x + box.width * 0.35, y: box.y + box.height * 0.4 };
    await page.mouse.click(point.x, point.y);
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
    const picked = { lat: Number(await lat.inputValue()), lng: Number(await lng.inputValue()) };
    expect(Number.isFinite(picked.lat) && Math.abs(picked.lat) <= 90).toBe(true);
    expect(Number.isFinite(picked.lng) && Math.abs(picked.lng) <= 180).toBe(true);
    const foot = await pinFoot(page);
    expect(Math.abs(foot.x - point.x)).toBeLessThanOrEqual(3);
    expect(Math.abs(foot.y - point.y)).toBeLessThanOrEqual(3);
    await expect(page.getByText(`Ghim đang ở vĩ độ ${picked.lat}`)).toBeVisible();
    await shot(page, 'b1-picked', locationPanel(page));

    // Gõ tay: ghim đi theo, và bản đồ giữ ghim trong khung nhìn.
    const next = { lat: picked.lat + 0.004, lng: picked.lng + 0.006 };
    await lat.fill(String(next.lat));
    await lng.fill(String(next.lng));
    await expect(page.getByText(`Ghim đang ở vĩ độ ${next.lat}`)).toBeVisible();
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
    const moved = (await page.locator('.leaflet-marker-icon').boundingBox())!;
    const frame = (await map.boundingBox())!;
    expect(moved.x).toBeGreaterThanOrEqual(frame.x);
    expect(moved.x + moved.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(moved.y + moved.height).toBeLessThanOrEqual(frame.y + frame.height);

    // Lưu qua API thật và đọc lại đề nghị chờ BQL duyệt (QT-BD-07 / FR-FARM-04).
    await page.getByRole('button', { name: 'Lưu vị trí' }).click();
    await expect(
      toast(page, 'Đã gửi đề nghị đổi vị trí vườn cho BQL duyệt trước khi cập nhật bản đồ.'),
    ).toBeVisible();
    const saved = await api<{
      pendingChangeRequest: { payload: { lat: number; lng: number } } | null;
    }>(page, 'GET', '/api/artisans/me');
    expect(saved.pendingChangeRequest?.payload.lat).toBeCloseTo(next.lat, 6);
    expect(saved.pendingChangeRequest?.payload.lng).toBeCloseTo(next.lng, 6);
    await noOverflow(page);
  });

  test('bàn phím: mũi tên di chuyển bản đồ, Enter và nút "Đặt ghim ở giữa" chọn điểm dưới dấu thập', async ({
    page,
  }) => {
    const map = await open(page);
    const lat = page.getByLabel('Vĩ độ');
    const before = await lat.inputValue();
    await map.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    // Leaflet di chuyển bản đồ có hoạt ảnh 0,25 giây; chờ xong để dấu thập đứng yên rồi mới chọn.
    await page.waitForTimeout(500);
    await page.keyboard.press('Enter');
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
    const box = (await map.boundingBox())!;
    const foot = await pinFoot(page);
    expect(Math.abs(foot.x - (box.x + box.width / 2))).toBeLessThanOrEqual(3);
    expect(Math.abs(foot.y - (box.y + box.height / 2))).toBeLessThanOrEqual(3);
    const afterKey = await lat.inputValue();
    expect(afterKey).not.toBe('');
    // Di chuyển thêm rồi dùng nút: tọa độ đổi lần nữa.
    await map.focus();
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Đặt ghim ở giữa bản đồ' }).click();
    await expect.poll(() => lat.inputValue()).not.toBe(afterKey);
    expect(before).toBeDefined();
    await shot(page, 'b1-keyboard', locationPanel(page));
  });

  test.describe('cảm ứng', () => {
    test.use({ hasTouch: true });
    test('chạm vào bản đồ đặt ghim', async ({ page }) => {
      const map = await open(page);
      const box = (await map.boundingBox())!;
      const point = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.55 };
      await page.touchscreen.tap(point.x, point.y);
      await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
      const foot = await pinFoot(page);
      expect(Math.abs(foot.x - point.x)).toBeLessThanOrEqual(4);
      expect(Math.abs(foot.y - point.y)).toBeLessThanOrEqual(4);
      await expect(page.getByLabel('Vĩ độ')).not.toHaveValue('');
    });
  });

  test('tọa độ ngoài khoảng vẫn bị chặn: không có ghim, form báo lỗi và không gọi API lưu', async ({
    page,
  }) => {
    await open(page);
    const writes: string[] = [];
    page.on('request', (call) => {
      if (call.method() === 'PUT') writes.push(call.url());
    });
    const lat = page.getByLabel('Vĩ độ');
    await lat.fill('95');
    await page.getByLabel('Kinh độ').fill('105.73');
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0);
    await page.getByRole('button', { name: 'Lưu vị trí' }).click();
    expect(await lat.evaluate((input: HTMLInputElement) => input.validity.rangeOverflow)).toBe(
      true,
    );
    await expect(lat).toBeFocused();
    expect(writes).toEqual([]);
    await lat.fill('21.07');
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  });

  test('nền bản đồ không tải được: báo lỗi, vẫn nhập tọa độ và lưu được, thử lại khi có mạng', async ({
    page,
  }) => {
    let fail = true;
    await page.route('https://tile.openstreetmap.org/**', (route) =>
      fail ? route.abort() : route.fulfill({ contentType: 'image/png', body: tilePng }),
    );
    await login(page, email);
    await page.goto('/quan-ly/ho-so?muc=vi-tri');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Chưa tải được nền bản đồ' }),
    ).toBeVisible();
    await page.getByLabel('Vĩ độ').fill('21.071');
    await page.getByLabel('Kinh độ').fill('105.731');
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
    await page.getByRole('button', { name: 'Lưu vị trí' }).click();
    await expect(
      toast(page, 'Đã gửi đề nghị đổi vị trí vườn cho BQL duyệt trước khi cập nhật bản đồ.'),
    ).toBeVisible();
    await shot(page, 'b1-tile-error', locationPanel(page));
    fail = false;
    await page.getByRole('button', { name: 'Thử tải nền lại' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Chưa tải được nền bản đồ' }),
    ).toHaveCount(0);
  });
});

test.describe('Tự động điền (NT-TEC-03-3)', () => {
  test('tạo yêu cầu từ trang sản phẩm và từ hồ sơ vườn điền sẵn liên hệ, phân loại, đơn vị, nhà vườn', async ({
    page,
  }) => {
    await login(page, buyerEmail);
    const me = await api<{ user: { fullName: string; phone: string; email: string } }>(
      page,
      'GET',
      '/api/auth/me',
    );
    const contact = async () => {
      await expect(page.getByLabel('Tên liên hệ')).toHaveValue(me.user.fullName);
      await expect(page.getByLabel('Số điện thoại liên hệ')).toHaveValue(me.user.phone);
      await expect(page.getByLabel('Email liên hệ')).toHaveValue(me.user.email);
    };
    // Ví dụ 1: từ trang sản phẩm, bấm "Yêu cầu báo giá".
    const product = await api<{
      name: string;
      unit: string;
      category: { name: string };
      artisan: { name: string; slug: string };
    }>(page, 'GET', `/api/products/${hanhProduct}`);
    await page.goto(`/hoa/${hanhProduct}`);
    await page.getByRole('link', { name: 'Yêu cầu báo giá', exact: true }).click();
    await expect(page).toHaveURL(/yeu-cau-bao-gia\/tao\?/);
    await expect(
      page.getByText(`Gửi chỉ định tới nhà vườn: ${product.artisan.name}`),
    ).toBeVisible();
    await expect(page.getByLabel('Tiêu đề', { exact: true })).toHaveValue(product.name);
    await expect(page.getByRole('combobox', { name: 'Phân loại hoa' })).toHaveValue(
      product.category.name,
    );
    await expect(page.getByLabel('Đơn vị tính')).toHaveValue(product.unit);
    await page.getByLabel('Mô tả quy cách').fill('Hoa hồng chọn đều, bó gọn tại vườn.');
    await page.getByLabel('Số lượng', { exact: true }).fill('100');
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(page.getByLabel('Phạm vi gửi')).toHaveValue('targeted');
    await expect(page.getByRole('combobox', { name: 'Nhà vườn nhận yêu cầu' })).toHaveValue(
      product.artisan.name,
    );
    await expect(sentValue(page, 'targetArtisanSlug')).toHaveValue(product.artisan.slug);
    await contact();
    await shot(page, 'autofill-from-product');
    // Ví dụ 2: từ hồ sơ nhà vườn, điền nhà vườn và phân loại chính của vườn.
    const garden = await api<{ name: string; mainCategory: { name: string } }>(
      page,
      'GET',
      '/api/artisans/hong-tay-tuu-ba-hanh',
    );
    await page.goto('/nha-vuon/hong-tay-tuu-ba-hanh');
    await page.getByRole('link', { name: 'Yêu cầu báo giá nhà vườn' }).click();
    await expect(page.getByText(`Gửi chỉ định tới nhà vườn: ${garden.name}`)).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Phân loại hoa' })).toHaveValue(
      garden.mainCategory.name,
    );
    await page.getByLabel('Tiêu đề', { exact: true }).fill('Đặt hoa thử từ hồ sơ vườn');
    await page.getByLabel('Mô tả quy cách').fill('Hoa hồng chọn đều, giao đúng ngày.');
    await page.getByLabel('Số lượng', { exact: true }).fill('100');
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Nhà vườn nhận yêu cầu' })).toHaveValue(
      garden.name,
    );
    await contact();
    await noOverflow(page);
  });

  test('form chào giá điền đơn vị của yêu cầu và ngày hết hiệu lực mặc định theo hạn nhận chào giá', async ({
    browser,
  }) => {
    const buyer = await browser.newPage();
    const grower = await browser.newPage();
    try {
      await login(buyer, buyerEmail);
      await login(grower, hanh);
      const request = await sendRequest(buyer);
      const detail = await api<{ bidDeadline: string }>(
        buyer,
        'GET',
        `/api/quotation-requests/${request.id}`,
      );
      await grower.goto(`/quan-ly/yeu-cau-nhan-duoc/${request.id}`);
      // Đơn vị của yêu cầu (bó) có trong nhãn đơn giá và số lượng.
      await expect(grower.getByLabel('Đơn giá (đồng/bó)')).toBeVisible();
      await expect(grower.getByLabel('Số lượng cung ứng (bó)')).toBeVisible();
      // Ngày hết hiệu lực điền sẵn bằng ngày (giờ Việt Nam) của hạn nhận chào giá.
      await expect(grower.getByLabel('Ngày hết hiệu lực')).toHaveValue(
        new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
          new Date(detail.bidDeadline),
        ),
      );
      await noOverflow(grower);
    } finally {
      await buyer.close();
      await grower.close();
    }
  });
});

test.describe('B2: gợi ý khi gõ (NT-TEC-03-3)', () => {
  test('phân loại hoa và nhà vườn: gõ không dấu, không phân biệt hoa thường; gửi id và slug, không gửi chữ gõ', async ({
    page,
  }) => {
    await login(page, buyerEmail);
    const categories = await api<{ id: string; name: string }[]>(page, 'GET', '/api/categories');
    const gardens = (
      await api<{ items: { slug: string; name: string }[] }>(
        page,
        'GET',
        '/api/artisans?pageSize=48',
      )
    ).items;
    await page.goto('/yeu-cau-bao-gia/tao');
    const posts: Record<string, unknown>[] = [];
    page.on('request', (call) => {
      if (call.method() === 'POST' && /\/api\/quotation-requests$/.test(call.url()))
        posts.push(call.postDataJSON());
    });
    const category = page.getByRole('combobox', { name: 'Phân loại hoa' });
    await page.getByLabel('Tiêu đề', { exact: true }).fill('Gợi ý khi gõ ' + unique());

    // Ví dụ 1 và 2 cho phân loại: "CUC" (hoa thường lẫn chữ hoa) và "lay on" (không dấu, có khoảng trắng).
    await category.fill('CUC');
    await expect(category).toHaveAttribute('aria-expanded', 'true');
    const options = page.getByRole('listbox', { name: 'Phân loại hoa' }).getByRole('option');
    await expect(options.filter({ hasText: 'Hoa cúc' })).toHaveCount(1);
    await expect(options.filter({ hasText: 'Cúc họa mi' })).toHaveCount(1);
    await expect(options.filter({ hasText: 'Hoa hồng' })).toHaveCount(0);
    await shot(page, 'b2-category-suggestions');
    await category.press('ArrowDown');
    await expect(category).toHaveAttribute('aria-activedescendant', /option-0$/);
    await category.press('Enter');
    await expect(category).toHaveValue(/Cúc|cúc/);
    const chosen = await category.inputValue();
    const first = categories.find((item) => item.name === chosen)!;
    await expect(sentValue(page, 'categoryId')).toHaveValue(first.id);
    await expect(category).toHaveAttribute('aria-expanded', 'false');

    await category.fill('lay on');
    await page.getByRole('option', { name: 'Lay ơn' }).click();
    await expect(category).toHaveValue('Lay ơn');
    const layOn = categories.find((item) => item.name === 'Lay ơn')!;
    await expect(sentValue(page, 'categoryId')).toHaveValue(layOn.id);

    // Chữ không khớp mục nào: báo không có gợi ý, giá trị gửi đi rỗng và form nói phải chọn một gợi ý.
    await category.fill('zzz');
    await expect(page.getByText('Không có gợi ý khớp “zzz”.')).toBeVisible();
    await category.press('Escape');
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await category.blur();
    await expect(page.getByText('Chọn một mục trong danh sách gợi ý.')).toBeVisible();
    await expect(sentValue(page, 'categoryId')).toHaveValue('');
    await category.fill('hong');
    await page.getByRole('option', { name: 'Hoa hồng' }).click();
    await page.getByLabel('Mô tả quy cách').fill('Hoa hồng cắt cành tươi, giao đúng hẹn.');
    await page.getByLabel('Số lượng', { exact: true }).fill('100');
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();

    // Nhà vườn: hai ví dụ lấy tên thật từ API rồi gõ bỏ dấu.
    await page.getByLabel('Phạm vi gửi').selectOption('targeted');
    const garden = page.getByRole('combobox', { name: 'Nhà vườn nhận yêu cầu' });
    const accented = gardens.filter((item) => plain(item.name) !== item.name).slice(0, 2);
    expect(accented.length).toBe(2);
    for (const item of accented) {
      const typed = plain(item.name).split(' ').slice(-2).join(' ').toUpperCase();
      await garden.fill(typed);
      await page.getByRole('option', { name: item.name, exact: false }).first().click();
      await expect(garden).toHaveValue(item.name);
      await expect(sentValue(page, 'targetArtisanSlug')).toHaveValue(item.slug);
    }
    await shot(page, 'b2-garden-chosen');

    // Dữ liệu gửi API là id và slug, không phải chữ đã gõ.
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]!.categoryId).toBe(categories.find((item) => item.name === 'Hoa hồng')!.id);
    expect(posts[0]!.targetArtisanSlug).toBe(accented[1]!.slug);
    expect(JSON.stringify(posts[0])).not.toContain('hong');
    await noOverflow(page);
  });
});

test.describe('B3: quy đổi bó ↔ cành (NT-TEC-03-3)', () => {
  test('form tạo yêu cầu từ sản phẩm có số cành mỗi bó: hiển thị và cập nhật ngay khi gõ', async ({
    page,
  }) => {
    await login(page, buyerEmail);
    for (const slug of [hanhProduct, cucProduct]) {
      const product = await api<{ bundleSize: number; unit: string }>(
        page,
        'GET',
        `/api/products/${slug}`,
      );
      expect(product.unit).toBe('bo');
      await page.goto(`/yeu-cau-bao-gia/tao?mat-hang=${slug}`);
      const quantity = page.getByLabel('Số lượng', { exact: true });
      const hint = page
        .getByRole('status')
        .filter({ hasText: `1 bó = ${product.bundleSize} cành` });
      await expect(hint).toBeVisible();
      await quantity.fill('300');
      await expect(hint).toContainText(`300 bó ≈ ${vi(300 * product.bundleSize)} cành`);
      await quantity.fill('7');
      await expect(hint).toContainText(`7 bó ≈ ${vi(7 * product.bundleSize)} cành`);
      await page.getByLabel('Đơn vị tính').selectOption('canh');
      await quantity.fill('600');
      await expect(hint).toContainText(`600 cành ≈ ${vi(600 / product.bundleSize)} bó`);
      // Đơn vị không quy đổi được (chậu): chỉ còn dòng "1 bó = n cành".
      await page.getByLabel('Đơn vị tính').selectOption('chau');
      await expect(hint).not.toContainText('≈');
      await shot(page, 'b3-draft-' + slug.slice(0, 8));
    }
    // Không có sản phẩm tham chiếu thì không có gợi ý quy đổi.
    await page.goto('/yeu-cau-bao-gia/tao');
    await page.getByLabel('Số lượng', { exact: true }).fill('300');
    await expect(page.getByText('≈')).toHaveCount(0);
    await noOverflow(page);
  });

  test('form chào giá hiển thị quy đổi theo sản phẩm tham chiếu mà không đổi số lượng lưu', async ({
    browser,
  }) => {
    const buyer = await browser.newPage();
    const grower = await browser.newPage();
    try {
      await login(buyer, buyerEmail);
      await login(grower, hanh);
      const product = await api<{ id: string; bundleSize: number }>(
        buyer,
        'GET',
        `/api/products/${hanhProduct}`,
      );
      const request = await sendRequest(buyer, { referenceProductId: product.id, quantity: 300 });
      await grower.goto(`/quan-ly/yeu-cau-nhan-duoc/${request.id}`);
      // Nội dung yêu cầu cũng ghi quy đổi.
      await expect(
        grower.getByText(`300 bó ≈ ${vi(300 * product.bundleSize)} cành`).first(),
      ).toBeVisible();
      const quantity = grower.getByLabel('Số lượng cung ứng');
      for (const value of [100, 120]) {
        await quantity.fill(String(value));
        await expect(
          grower
            .getByRole('status')
            .filter({ hasText: `${value} bó ≈ ${vi(value * product.bundleSize)} cành` }),
        ).toBeVisible();
      }
      await grower.getByLabel(/^Đơn giá \(đồng/).fill('3200');
      await grower.getByLabel('Ngày giao được').fill(vnDay(8));
      await grower.getByLabel('Ngày hết hiệu lực').fill(vnDay(10));
      await shot(grower, 'b3-bid-form');
      await grower.getByRole('button', { name: 'Gửi chào giá' }).click();
      await expect(toast(grower, 'Đã lưu chào giá')).toBeVisible();
      const detail = await api<{
        bids: { quantity: number }[];
        referenceProduct: { bundleSize: number };
      }>(buyer, 'GET', `/api/quotation-requests/${request.id}`);
      expect(detail.bids[0]!.quantity).toBe(120);
      expect(detail.referenceProduct.bundleSize).toBe(product.bundleSize);
      // Khách mua thấy cùng quy đổi ở nội dung yêu cầu.
      await buyer.goto(`/yeu-cau-bao-gia/${request.id}`);
      await expect(buyer.getByText(`300 bó ≈ ${vi(300 * product.bundleSize)} cành`)).toBeVisible();
      await noOverflow(grower);
    } finally {
      await buyer.close();
      await grower.close();
    }
  });
});

test.describe('B4: Việc cần làm ở tổng quan nhà vườn', () => {
  test('ba danh sách có dữ liệu, mỗi mục dẫn tới màn hình xử lý; tải, lỗi và thử lại', async ({
    browser,
  }) => {
    const buyer = await browser.newPage();
    const grower = await browser.newPage();
    try {
      await login(buyer, buyerEmail);
      await login(grower, hanh);
      // Chờ chào giá: yêu cầu chỉ định mới. Phần việc: yêu cầu đã chào và được chấp nhận. Lô nháp: tạo mới.
      // API chỉ trả 5 mục gần hạn nhất mỗi nhóm; đặt hạn sớm để mục của ca này luôn nằm trong số đó
      // dù các ca khác (chạy song song ở hai khổ) cũng để lại yêu cầu mở cho cùng nhà vườn.
      const soon = new Date(Date.now() + 2 * 3_600_000).toISOString();
      const waiting = await sendRequest(buyer, { bidDeadline: soon });
      const accepted = await sendRequest(buyer, { bidDeadline: soon });
      await bid(grower, accepted.id, { deliverableOn: vnDay(1) });
      const detail = await api<{ bids: { id: string; version: number }[] }>(
        buyer,
        'GET',
        `/api/quotation-requests/${accepted.id}`,
      );
      const order = await api<{ id: string }>(
        buyer,
        'POST',
        `/api/quotation-requests/${accepted.id}/accept-bid`,
        {
          bidId: detail.bids[0]!.id,
          bidVersion: detail.bids[0]!.version,
        },
      );
      await markHistoricalOrder(order.id);
      const mine = await api<{ items: { id: string }[] }>(grower, 'GET', '/api/my/products');
      const lotName = 'Lô nháp việc ' + unique();
      const lot = await api<{ id: string }>(grower, 'POST', '/api/my/batches', {
        productId: mine.items[0]!.id,
        name: lotName,
        startDate: vnDay(-2),
      });

      // Trạng thái tải: giữ phản hồi lại một lúc để thấy chữ đang tải ở cả ba danh sách.
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      await grower.route('**/api/my/work', async (route) => {
        await gate;
        await route.continue();
      });
      await grower.goto('/quan-ly');
      await expect(grower.getByRole('heading', { name: 'Việc cần làm', level: 2 })).toBeVisible();
      await expect(grower.getByText('Đang tải dữ liệu…')).toHaveCount(1);
      release();

      const panel = grower.getByRole('region', { name: 'Việc cần làm' });
      const requests = panel.getByRole('region', { name: 'Yêu cầu chờ chào giá' });
      const parts = panel.getByRole('region', { name: 'Phần việc cần bắt đầu hoặc giao' });
      const lots = panel.getByRole('region', { name: 'Lô nháp chưa công bố' });
      const waitingItem = requests.getByRole('listitem').filter({ hasText: waiting.title });
      await expect(waitingItem).toContainText('Hạn chào giá');
      // Đã tải xong; gỡ đường chặn sau khi phản hồi đã được thả (tránh gỡ khi còn xử lý dở).
      await grower.unroute('**/api/my/work');
      await expect(requests.getByRole('listitem').filter({ hasText: accepted.title })).toHaveCount(
        0,
      );
      const part = parts.getByRole('listitem').filter({ hasText: accepted.title });
      await expect(part).toContainText('Cần bắt đầu');
      await expect(part).toContainText(`Hạn cam kết ${vnDay(1).split('-').reverse().join('/')}`);
      await expect(lots.getByRole('listitem').filter({ hasText: lotName })).toContainText(
        'Chưa công bố',
      );
      await shot(grower, 'b4-todo');

      // Mỗi mục dẫn tới màn hình xử lý.
      await waitingItem.getByRole('link', { name: waiting.title }).click();
      await expect(grower).toHaveURL(new RegExp(`/quan-ly/yeu-cau-nhan-duoc/${waiting.id}$`));
      await grower.goBack();
      await part.getByRole('link', { name: accepted.title }).click();
      await expect(grower).toHaveURL(new RegExp(`/quan-ly/phan-viec/${order.id}$`));
      await grower.goBack();
      await lots.getByRole('link', { name: lotName }).click();
      await expect(grower).toHaveURL(new RegExp(`/quan-ly/lo/${lot.id}$`));
      await grower.goBack();

      // Bắt đầu phần việc: vẫn là việc cần làm (cần giao). Lô được công bố... chỉ kiểm phần việc đổi nhãn.
      await api(
        grower,
        'POST',
        `/api/allocations/${(await api<{ allocations: { id: string }[] }>(grower, 'GET', `/api/orders/${order.id}`)).allocations[0]!.id}/start`,
      );
      await grower.reload();
      await expect(panel.getByRole('listitem').filter({ hasText: accepted.title })).toContainText(
        'Đang làm, cần giao',
      );

      // Lỗi: ba danh sách cùng báo lỗi và có nút thử lại; thử lại thành công thì có dữ liệu.
      await grower.route('**/api/my/work', (route) =>
        route.fulfill({
          status: 400,
          json: { code: 'TEST', message: 'Không tải được việc cần làm.' },
        }),
      );
      await grower.reload();
      await expect(grower.getByRole('button', { name: 'Thử lại' })).toHaveCount(1);
      await shot(grower, 'b4-todo-error');
      await grower.unroute('**/api/my/work');
      await grower.getByRole('button', { name: 'Thử lại' }).click();
      await expect(
        grower
          .getByRole('region', { name: 'Yêu cầu chờ chào giá' })
          .getByRole('listitem')
          .filter({ hasText: waiting.title }),
      ).toBeVisible();
      await noOverflow(grower);
    } finally {
      await buyer.close();
      await grower.close();
    }
  });

  test('nhà vườn chưa có việc: mỗi danh sách hiện trạng thái rỗng riêng', async ({
    page,
    browser,
  }) => {
    const email = `vuon-trong-${unique()}@test.example`;
    const admin = await browser.newPage();
    await login(admin, adminEmail, adminPassword);
    await applyFarm(page.request, {
      email,
      password: 'Matkhau123',
      ownerName: 'Chủ hộ thử nghiệm',
      phone: '0912345678',
      name: 'Vườn trống ' + unique(),
      address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
      mainCategoryId: await categoryId(page, 'hoa-cuc'),
    });
    const me = await api<{ id: string; version: number }>(page, 'GET', '/api/artisans/me');
    await api(admin, 'POST', `/api/admin/artisans/${me.id}/approve`, { version: me.version });
    await admin.close();
    await page.goto('/quan-ly');
    const panel = page.getByRole('region', { name: 'Việc cần làm' });
    // Khi mọi việc đã xong: ẩn nhóm rỗng và hiện một dòng gọn; hàng thẻ đếm vẫn hiện đủ.
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(4);
    await expect(panel.getByRole('heading', { level: 3, name: 'Mọi việc đã xong.' })).toBeVisible();
    await expect(panel.getByRole('region')).toHaveCount(0);
    await shot(page, 'b4-todo-empty');
    await noOverflow(page);
  });
});

test.describe('B5: Đến lượt bạn', () => {
  test('danh sách yêu cầu của khách mua gắn nhãn khi chính khách phải quyết định tiếp', async ({
    browser,
  }) => {
    const buyer = await browser.newPage();
    const grower = await browser.newPage();
    try {
      await login(buyer, buyerEmail);
      await login(grower, hanh);
      const waiting = await sendRequest(buyer);
      const decide = await sendRequest(buyer);
      await bid(grower, decide.id);
      await buyer.goto('/yeu-cau-bao-gia');
      const rowOf = async (title: string) => {
        await buyer.getByLabel('Tìm kiếm', { exact: true }).fill(title);
        await expect(buyer).toHaveURL(/tim=/);
        const row = buyer.getByRole('row').filter({ hasText: title });
        await expect(row).toHaveCount(1);
        return row;
      };
      // Có chào giá chờ khách chấp nhận: đến lượt khách. Mới gửi, chờ nhà vườn: chưa.
      await expect(await rowOf(decide.title)).toContainText('Đến lượt bạn');
      await shot(buyer, 'b5-your-turn');
      await expect(await rowOf(waiting.title)).not.toContainText('Đến lượt bạn');
      // Nhãn không đổi nghĩa khi khách đã quyết định: hủy xong không còn lượt của ai.
      await api(buyer, 'POST', `/api/quotation-requests/${decide.id}/cancel`, {});
      await expect(await rowOf(decide.title)).not.toContainText('Đến lượt bạn');
      await noOverflow(buyer);
    } finally {
      await buyer.close();
      await grower.close();
    }
  });
});
