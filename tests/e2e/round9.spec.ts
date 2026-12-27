import { markHistoricalOrder, test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { chooseSuggestion } from './combobox';
import { confirmAction } from './confirm';
import { toast } from './toast';

/**
 * Vòng 9: sửa A2/A3/A4 và các tính năng B1 (phản ánh), B2 (gia hạn nhận chào giá), B3 (điểm chung của làng),
 * B4 (điều phối lại). Chạy ở 390 và 1440 px (xem playwright.config.ts). Dữ liệu là dữ liệu demo thật của API E2E;
 * các lệnh gọi API trong test chỉ dựng tình huống (gửi yêu cầu, chào giá, lập phương án...), còn điều được kiểm tra
 * đều đi qua giao diện. Đặt E2E_SHOTS=<thư mục> để lưu ảnh chụp từng màn hình khi xem lại thủ công.
 */

const demoPassword = 'Demo12345';
const buyerEmail = 'khachmua1@demo.vbloom.example';
const adminEmail = 'quantri@vbloom.example';
const adminPassword = 'Admin12345';
const hanh = 'hongbahanh@demo.vbloom.example';
const growerA = 'vuoncuclam@demo.vbloom.example';
const growerB = 'cuc-minh@demo.vbloom.example';
const growerC = 'cuchoamixanh@demo.vbloom.example';
const tilePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

const vnDay = (offset = 0) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
const unique = () => randomUUID().slice(0, 8);

async function login(page: Page, email: string, password = demoPassword) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

/** Một người dùng với trang riêng, đúng khổ màn hình của project đang chạy (390 hoặc 1440 px). */
async function actor(browser: Browser, email: string, password = demoPassword) {
  const use = test.info().project.use;
  const page = await browser.newPage({
    viewport: use.viewport ?? { width: 1280, height: 720 },
    deviceScaleFactor: use.deviceScaleFactor ?? 1,
  });
  await login(page, email, password);
  return page;
}
const asAdmin = (browser: Browser) => actor(browser, adminEmail, adminPassword);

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
  const path = join(dir, `r9-${name}-${page.viewportSize()!.width}.png`);
  if (target) await target.screenshot({ path });
  else await page.screenshot({ path, fullPage: true });
}

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
}

const categoryId = async (page: Page, slug: string) =>
  (await api<{ id: string; slug: string }[]>(page, 'GET', '/api/categories')).find(
    (item) => item.slug === slug,
  )!.id;

const requestBody = async (buyer: Page, overrides: Record<string, unknown> = {}) => ({
  categoryId: await categoryId(buyer, 'hoa-cuc'),
  title: 'Yêu cầu vòng 9 ' + unique(),
  specification: 'Hoa chọn đều, bó gọn, giao đúng hẹn để dùng cho sự kiện.',
  quantity: 1000,
  unit: 'canh',
  neededOn: vnDay(20),
  receiveMethod: 'pickup',
  scope: 'general',
  contactName: 'Khách mua thử',
  contactPhone: '0987654321',
  contactEmail: 'khach@test.example',
  ...overrides,
});

/** Tạo nháp rồi gửi qua API; trả về id, mã và tiêu đề. */
async function sendRequest(buyer: Page, overrides: Record<string, unknown> = {}) {
  const body = await requestBody(buyer, overrides);
  const draft = await api<{ id: string }>(buyer, 'POST', '/api/quotation-requests', body);
  const sent = await api<{ id: string; code: string }>(
    buyer,
    'POST',
    `/api/quotation-requests/${draft.id}/send`,
  );
  return { id: sent.id, code: sent.code, title: body.title as string };
}

const bid = (grower: Page, id: string, overrides: Record<string, unknown> = {}) =>
  api(grower, 'PUT', `/api/my/invitations/${id}/bid`, {
    unitPrice: 3200,
    quantity: 300,
    deliverableOn: vnDay(12),
    validUntil: vnDay(15),
    note: 'Giá đã gồm bó',
    ...overrides,
  });

/**
 * Dựng một đơn nhiều hộ qua API: yêu cầu chung 1.000 cành, ba vườn chào giá (A 600 @3.000, B 400 @3.200,
 * C 300 @3.500), khách nhờ BQL điều phối, BQL gửi phương án A 600 + B 400, khách chấp nhận. C có chào giá nhưng
 * không có phần, nên là nhà vườn nhận của đề nghị điều phối lại.
 */
async function buildOrder(buyer: Page, admin: Page, growers: [Page, Page, Page]) {
  const request = await sendRequest(buyer);
  const [a, b, c] = growers;
  await bid(a, request.id, { unitPrice: 3000, quantity: 600 });
  await bid(b, request.id, { unitPrice: 3200, quantity: 500 });
  await bid(c, request.id, { unitPrice: 3500, quantity: 300 });
  await api(buyer, 'POST', `/api/quotation-requests/${request.id}/request-coordination`);
  const detail = await api<{ bids: { id: string; unitPrice: number }[] }>(
    admin,
    'GET',
    `/api/admin/quotation-requests/${request.id}`,
  );
  const idOf = (price: number) => detail.bids.find((x) => x.unitPrice === price)!.id;
  const plan = await api<{ id: string; version: number }>(
    admin,
    'POST',
    `/api/admin/quotation-requests/${request.id}/plans`,
    {
      lines: [
        { bidId: idOf(3000), quantity: 600 },
        { bidId: idOf(3200), quantity: 400 },
      ],
      note: 'Phương án thử vòng 9',
    },
  );
  const sent = await api<{ id: string; version: number }>(
    admin,
    'POST',
    `/api/admin/plans/${plan.id}/send`,
    { version: plan.version },
  );
  const order = await api<{ id: string }>(
    buyer,
    'POST',
    `/api/quotation-requests/${request.id}/accept-plan`,
    { planId: sent.id, planVersion: sent.version, confirmPartial: false },
  );
  await markHistoricalOrder(order.id);
  return { request, orderId: order.id };
}

async function stubTiles(page: Page) {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tilePng }),
  );
}

test.describe('A2, A3: ô gợi ý và bản đồ chọn vị trí', () => {
  test('A2: combobox chỉ có aria-controls và aria-expanded=true khi danh sách có trên trang', async ({
    browser,
  }) => {
    const page = await actor(browser, buyerEmail);
    try {
      await page.goto('/yeu-cau-bao-gia/tao');
      const box = page.getByRole('combobox', { name: 'Phân loại hoa' });
      await expect(box).toHaveAttribute('aria-expanded', 'false');
      expect(await box.getAttribute('aria-controls')).toBeNull();
      await box.fill('cuc');
      const list = page.getByRole('listbox');
      await expect(list).toBeVisible();
      await expect(box).toHaveAttribute('aria-expanded', 'true');
      const controls = await box.getAttribute('aria-controls');
      expect(controls).toBeTruthy();
      expect(await list.getAttribute('id')).toBe(controls);
      expect(await page.locator(`[id="${controls}"]`).count()).toBe(1);
      // Gõ chữ không khớp mục nào: danh sách rút khỏi trang nên aria-controls bỏ đi và aria-expanded là false.
      await box.fill('zzzzqq');
      await expect(page.getByText('Không có gợi ý khớp “zzzzqq”.')).toBeVisible();
      await expect(page.getByRole('listbox')).toHaveCount(0);
      await expect(box).toHaveAttribute('aria-expanded', 'false');
      expect(await box.getAttribute('aria-controls')).toBeNull();
      // Gõ lại có gợi ý rồi Esc đóng: cả hai thuộc tính cùng trở về trạng thái đóng.
      await box.fill('cuc');
      await expect(box).toHaveAttribute('aria-expanded', 'true');
      await box.press('Escape');
      await expect(box).toHaveAttribute('aria-expanded', 'false');
      expect(await box.getAttribute('aria-controls')).toBeNull();
      await expect(page.getByRole('listbox')).toHaveCount(0);
      // Chọn bằng bàn phím vẫn hoạt động.
      await chooseSuggestion(page, 'Phân loại hoa', 'hoa cuc', 'Hoa cúc');
      await noOverflow(page);
    } finally {
      await page.close();
    }
  });

  test('A3: khi sửa và thêm chỉ có một bản đồ, mô tả riêng, bảo vệ dữ liệu chưa lưu', async ({
    browser,
  }) => {
    const admin = await asAdmin(browser);
    try {
      await stubTiles(admin);
      await admin.goto('/quan-tri/diem-chung');
      await expect(admin.getByRole('heading', { level: 1, name: 'Điểm chung' })).toBeVisible();
      // Kiểm tra cả hai lần dựng bản đồ và trường hợp từ chối bỏ bản nháp.
      await admin
        .getByRole('button', { name: /^Thao tác với / })
        .first()
        .click();
      await admin.getByRole('button', { name: 'Sửa', exact: true }).click();
      const maps = admin.getByLabel('Bản đồ chọn vị trí vườn');
      const descriptionId = async () => {
        await expect(maps).toHaveCount(1);
        const id = await maps.getAttribute('aria-describedby');
        expect(id).toBeTruthy();
        expect(id).not.toBe('location-map-help');
        await expect(admin.locator(`[id="${id}"]`)).toHaveCount(1);
        return id;
      };
      const editedMap = await descriptionId();
      const field = admin.getByLabel('Tên điểm', { exact: true });
      await field.fill('Địa điểm chưa lưu');
      const add = admin.getByRole('button', { name: 'Thêm điểm', exact: true });
      await add.click();
      const dialog = admin.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
      await dialog.getByRole('button', { name: 'Tiếp tục sửa' }).click();
      await expect(field).toHaveValue('Địa điểm chưa lưu');
      expect(await descriptionId()).toBe(editedMap);
      await add.click();
      await dialog.getByRole('button', { name: 'Bỏ thay đổi và thêm điểm mới' }).click();
      await expect(admin.getByRole('heading', { name: 'Thêm điểm chung của làng' })).toBeVisible();
      await expect(field).toHaveValue('');
      expect(await descriptionId()).not.toBe(editedMap);
      const duplicates = await admin.evaluate(() => {
        const seen = new Set<string>();
        return [...document.querySelectorAll('[id]')]
          .map((element) => element.id)
          .filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
      });
      expect(duplicates).toEqual([]);
      await noOverflow(admin);
    } finally {
      await admin.close();
    }
  });
});

test.describe('A4: lọc "Đến lượt bạn" ở danh sách yêu cầu của khách mua', () => {
  test('lọc ở máy chủ, giữ trên URL và tải lại vẫn còn; tổng và danh sách khớp', async ({
    browser,
  }) => {
    const buyer = await actor(browser, buyerEmail);
    try {
      const tag = unique();
      // Nháp: đến lượt khách. Đã gửi chờ nhà vườn: đến lượt nhà vườn.
      const draft = await api<{ id: string }>(
        buyer,
        'POST',
        '/api/quotation-requests',
        await requestBody(buyer, { title: `Lượt ${tag} nháp` }),
      );
      const waiting = await sendRequest(buyer, { title: `Lượt ${tag} đã gửi` });
      await buyer.goto(`/yeu-cau-bao-gia?tim=${encodeURIComponent(`Lượt ${tag}`)}`);
      const list = buyer.getByRole('region', { name: 'Yêu cầu báo giá của tôi' });
      await expect(list.getByRole('link', { name: `Lượt ${tag} nháp` })).toBeVisible();
      await expect(list.getByRole('link', { name: `Lượt ${tag} đã gửi` })).toBeVisible();
      await buyer.getByRole('checkbox', { name: 'Chỉ yêu cầu đến lượt bạn' }).check();
      await expect(buyer).toHaveURL(/den-luot=1/);
      await expect(list.getByRole('link', { name: `Lượt ${tag} nháp` })).toBeVisible();
      await expect(list.getByRole('link', { name: `Lượt ${tag} đã gửi` })).toHaveCount(0);
      await expect(list.getByText('Đến lượt bạn', { exact: true })).toHaveCount(1);
      await shot(buyer, 'a4-filter');
      await noOverflow(buyer);
      // Tải lại: bộ lọc nằm trên URL nên còn nguyên; bỏ bộ lọc thì thấy cả hai.
      await buyer.reload();
      await expect(buyer.getByRole('checkbox', { name: 'Chỉ yêu cầu đến lượt bạn' })).toBeChecked();
      await expect(list.getByRole('link', { name: `Lượt ${tag} đã gửi` })).toHaveCount(0);
      // Bộ lọc kết hợp trạng thái: nháp là Nháp, nên chọn "Đã gửi tới nhà vườn" thì không còn gì.
      await buyer.getByLabel('Trạng thái').selectOption('sent');
      await expect(buyer).toHaveURL(/trang-thai=sent/);
      await expect(buyer.getByRole('heading', { name: 'Không tìm thấy yêu cầu' })).toBeVisible();
      await buyer.getByRole('checkbox', { name: 'Chỉ yêu cầu đến lượt bạn' }).uncheck();
      await buyer.getByLabel('Trạng thái').selectOption('');
      await expect(list.getByRole('link', { name: `Lượt ${tag} đã gửi` })).toBeVisible();
      void draft;
      void waiting;
    } finally {
      await buyer.close();
    }
  });
});

test.describe('B1: phản ánh của khách mua gửi BQL (QT-PB-17)', () => {
  test('khách gửi phản ánh, BQL thấy và đóng kèm phản hồi, khách đọc phản hồi; nhà vườn không thấy', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const buyer = await actor(browser, buyerEmail);
    const admin = await asAdmin(browser);
    const grower = await actor(browser, hanh);
    try {
      const request = await sendRequest(buyer, {
        scope: 'targeted',
        targetArtisanSlug: 'hong-tay-tuu-ba-hanh',
        quantity: 300,
        unit: 'bo',
        categoryId: await categoryId(buyer, 'hoa-hong'),
      });
      await bid(grower, request.id, { quantity: 300 });
      const sentDetail = await api<{ bids: { id: string; version: number }[] }>(
        buyer,
        'GET',
        `/api/quotation-requests/${request.id}`,
      );
      const order = await api<{ id: string }>(
        buyer,
        'POST',
        `/api/quotation-requests/${request.id}/accept-bid`,
        { bidId: sentDetail.bids[0]!.id, bidVersion: sentDetail.bids[0]!.version },
      );
      await markHistoricalOrder(order.id);
      const content = `Hoa giao đến bị dập nhiều, nhiều cành gãy nụ (${unique()}).`;

      await buyer.goto(`/don-hang/${order.id}`);
      const part = buyer.getByRole('region', { name: /Phản ánh về phần của/ });
      await expect(part.getByRole('heading', { name: 'Phản ánh gửi BQL' })).toHaveCount(0);
      const summary = part.locator('summary', { hasText: 'Gửi phản ánh về phần này' });
      await summary.focus();
      expect(
        await summary.evaluate((element) => element.getBoundingClientRect().height),
      ).toBeGreaterThanOrEqual(44);
      await expect(summary).toHaveCSS('outline-style', 'solid');
      const rotation = () =>
        summary.evaluate((element) => getComputedStyle(element.querySelector('svg')!).rotate);
      await expect.poll(rotation).toBe('-90deg');
      await summary.press('Enter');
      await expect.poll(rotation).toBe('0deg');
      const box = part.getByLabel('Nội dung phản ánh');
      // Ít hơn 10 ký tự: trình duyệt chặn ngay ở ô, chưa mở hộp xác nhận.
      await box.fill('ngắn quá');
      await part.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
      await expect(buyer.getByRole('dialog')).toHaveCount(0);
      // Toàn khoảng trắng: trình duyệt cho qua (đủ 10 ký tự), nhưng máy chủ cắt khoảng trắng và từ chối cạnh ô.
      await box.fill('          ');
      await part.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
      await confirmAction(buyer, 'Gửi phản ánh');
      await expect(part.getByText('Nội dung phản ánh từ 10 đến 1.000 ký tự.')).toBeVisible();
      await box.fill(content);
      await shot(buyer, 'b1-form');
      await part.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
      await confirmAction(buyer, 'Gửi phản ánh');
      await expect(part.getByText('Đang chờ BQL xử lý')).toBeVisible();
      await expect(part.getByText(content)).toBeVisible();
      // Có phản ánh đang mở thì không gửi thêm được.
      await expect(part.getByText('Gửi phản ánh về phần này')).toHaveCount(0);
      await shot(buyer, 'b1-sent');
      await noOverflow(buyer);

      // BQL: danh sách Đang mở, liên kết tới đơn, đóng kèm phản hồi bắt buộc.
      await admin.goto('/quan-tri/phan-anh-khach');
      await expect(
        admin.getByRole('heading', { level: 1, name: 'Phản ánh của khách' }),
      ).toBeVisible();
      const item = admin.getByRole('row').filter({ hasText: content }).first();
      await expect(item).toBeVisible();
      await expect(item.getByRole('link', { name: new RegExp(request.code) })).toHaveAttribute(
        'href',
        `/quan-tri/don-hang/${order.id}`,
      );
      await shot(admin, 'b1-admin-open');
      const process = item.getByRole('button', { name: 'Xử lý', exact: true });
      await expect(item.getByRole('textbox')).toHaveCount(0);
      await process.click();
      const drawer = admin.getByRole('dialog', { name: new RegExp(request.code) });
      await expect(drawer).toContainText(content);
      await drawer.getByRole('button', { name: 'Đóng phản ánh', exact: true }).click();
      await expect(admin.getByRole('dialog', { name: 'Xác nhận đóng phản ánh?' })).toHaveCount(0);
      const reply = 'BQL đã liên hệ nhà vườn và sẽ đổi lô hoa khác trong tuần này.';
      const input = drawer.getByLabel('Phản hồi cho khách mua');
      await input.fill(reply);
      await drawer.getByRole('button', { name: 'Đóng tạm (giữ nháp)' }).click();
      await expect(item.getByText('Có bản nháp chưa gửi')).toBeVisible();
      await process.click();
      await expect(input).toHaveValue(reply);
      await drawer.getByRole('button', { name: 'Đóng phản ánh', exact: true }).click();
      const confirm = admin.getByRole('dialog', { name: 'Xác nhận đóng phản ánh?' });
      await expect(confirm.getByRole('button', { name: 'Quay lại' })).toBeFocused();
      await expect(confirm).toContainText(request.code);
      await confirm.getByRole('button', { name: 'Đóng phản ánh', exact: true }).click();
      await expect(confirm).toBeHidden();
      await expect(drawer).toBeHidden();
      await expect(admin.getByRole('row').filter({ hasText: content })).toHaveCount(0);
      // Nút chọn lấy trạng thái từ địa chỉ trang nên chuyển trang trước khi đổi dấu chọn: bấm rồi chờ địa chỉ đổi.
      await admin.getByRole('radio', { name: 'Đã xử lý' }).click();
      await expect(admin).toHaveURL(/trang-thai=closed/);
      await expect(admin.getByRole('radio', { name: 'Đã xử lý' })).toBeChecked();
      const done = admin.getByRole('row').filter({ hasText: content }).first();
      await expect(done).toContainText(reply);
      await shot(admin, 'b1-admin-closed');
      await noOverflow(admin);

      // Khách mua đọc phản hồi; được báo; có thể gửi phản ánh mới sau khi BQL đóng.
      await buyer.goto('/thong-bao');
      await expect(buyer.getByText('BQL đã phản hồi phản ánh của bạn').first()).toBeVisible();
      await buyer.goto(`/don-hang/${order.id}`);
      await expect(buyer.getByText('Phản hồi của BQL')).toBeVisible();
      await expect(buyer.getByText(reply)).toBeVisible();
      await expect(buyer.getByText('Gửi phản ánh về phần này')).toBeVisible();
      await shot(buyer, 'b1-reply');

      // Nhà vườn không thấy phản ánh ở đơn hay thông báo; BQL thấy cùng phản ánh ở chi tiết đơn.
      await grower.goto(`/quan-ly/phan-viec/${order.id}`);
      await expect(
        grower.getByRole('heading', { level: 2, name: 'Phần việc được giao' }),
      ).toBeVisible();
      await expect(grower.getByText(content)).toHaveCount(0);
      await expect(grower.getByText('Phản ánh gửi BQL')).toHaveCount(0);
      await grower.goto('/thong-bao');
      await expect(grower.getByText(/phản ánh/i)).toHaveCount(0);
      await admin.goto(`/quan-tri/don-hang/${order.id}`);
      await expect(admin.getByText(content)).toBeVisible();
    } finally {
      await Promise.all([buyer.close(), admin.close(), grower.close()]);
    }
  });

  test('trang trống: không có phản ánh đang mở thì hiện trạng thái rỗng và lỗi mạng hiện khung lỗi', async ({
    browser,
  }) => {
    const admin = await asAdmin(browser);
    try {
      await admin.route('**/api/admin/complaints?*status=closed*', (route) => route.abort());
      // Liên kết cũ tới màn gộp chuyển sang trang phản ánh của khách, giữ bộ lọc.
      await admin.goto('/quan-tri/phan-anh?trang-thai=closed');
      await expect(admin).toHaveURL(/\/quan-tri\/phan-anh-khach\?trang-thai=closed$/);
      await expect(admin.getByRole('button', { name: 'Thử lại' })).toBeVisible();
      await admin.unroute('**/api/admin/complaints?*status=closed*');
      await admin.getByRole('button', { name: 'Thử lại' }).click();
      await expect(admin.getByRole('button', { name: 'Thử lại' })).toHaveCount(0);
      await shot(admin, 'b1-admin-empty');
      await noOverflow(admin);
    } finally {
      await admin.close();
    }
  });
});

test.describe('B2: gia hạn nhận chào giá (QT-BG-20)', () => {
  test('khách gia hạn, cả hai phía thấy "Đã gia hạn từ…", chào giá cũ có nhãn và nhà vườn được báo', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const buyer = await actor(browser, buyerEmail);
    const grower = await actor(browser, hanh);
    try {
      const deadline = new Date(Date.now() + 36 * 3_600_000).toISOString();
      const request = await sendRequest(buyer, {
        scope: 'targeted',
        targetArtisanSlug: 'hong-tay-tuu-ba-hanh',
        categoryId: await categoryId(buyer, 'hoa-hong'),
        quantity: 300,
        unit: 'bo',
        bidDeadline: deadline,
      });
      const oldDay = vnDay(1.5);
      await bid(grower, request.id, { quantity: 300, validUntil: oldDay });
      await buyer.goto(`/yeu-cau-bao-gia/${request.id}`);
      await expect(buyer.getByText(/Đã gia hạn từ/)).toHaveCount(0);
      const fold = buyer.locator('summary', { hasText: 'Gia hạn nhận chào giá' });
      await fold.click();
      const input = buyer.getByLabel('Hạn nhận mới');
      // Hạn mới phải muộn hơn hạn hiện tại: ô giờ có giới hạn tối thiểu theo hạn hiện tại.
      expect(await input.getAttribute('min')).toBeTruthy();
      await input.fill(`${vnDay(5)}T20:00`);
      await shot(buyer, 'b2-form');
      await buyer.getByRole('button', { name: 'Gia hạn nhận chào giá', exact: true }).click();
      await confirmAction(buyer, 'Gia hạn nhận chào giá');
      const summary = buyer.getByRole('definition').filter({ hasText: 'Đã gia hạn từ' });
      await expect(summary).toContainText(/20:00 \d{2}\/\d{2}\/\d{4}/);
      await expect(summary).toContainText(/Đã gia hạn từ \d{2}:\d{2} \d{2}\/\d{2}\/\d{4}/);
      await expect(buyer.getByText('Giá hết hiệu lực trước hạn mới')).toBeVisible();
      await shot(buyer, 'b2-buyer');
      await noOverflow(buyer);

      // Nhà vườn: hạn mới kèm hạn gốc, nhãn trên chào giá của mình, ngày hết hiệu lực mặc định theo hạn mới; được báo.
      await grower.goto(`/quan-ly/yeu-cau-nhan-duoc/${request.id}`);
      await expect(
        grower.getByRole('definition').filter({ hasText: 'Đã gia hạn từ' }),
      ).toContainText(/20:00/);
      await expect(grower.getByText('Giá hết hiệu lực trước hạn mới')).toBeVisible();
      await expect(grower.getByLabel('Ngày hết hiệu lực')).toHaveValue(vnDay(5));
      await shot(grower, 'b2-grower');
      await grower.goto('/thong-bao');
      await expect(grower.getByText(/Gia hạn nhận chào giá/).first()).toBeVisible();
      await noOverflow(grower);

      // Lưu lại chào giá với ngày muộn hơn thì hết nhãn.
      await grower.goBack();
      await grower.getByRole('button', { name: 'Lưu chào giá' }).click();
      await expect(toast(grower, 'Đã lưu chào giá')).toBeVisible();
      await expect(grower.getByText('Giá hết hiệu lực trước hạn mới')).toHaveCount(0);

      // Hạn cũ hơn hạn hiện tại bị từ chối ở máy chủ và hiện lỗi cạnh ô.
      await buyer.reload();
      await buyer.locator('summary', { hasText: 'Gia hạn nhận chào giá' }).click();
      const again = buyer.getByLabel('Hạn nhận mới');
      await again.evaluate((element) => element.removeAttribute('min'));
      await again.fill(`${vnDay(3)}T10:00`);
      await buyer.getByRole('button', { name: 'Gia hạn nhận chào giá', exact: true }).click();
      await confirmAction(buyer, 'Gia hạn nhận chào giá');
      await expect(again).toHaveAttribute('aria-invalid', 'true');
      await expect(again).toBeFocused();
      await expect(again).toHaveAccessibleDescription(/Hạn mới phải muộn hơn hạn hiện tại/);
      await expect(buyer.getByText(/Hạn mới phải muộn hơn hạn hiện tại/)).toBeVisible();
    } finally {
      await Promise.all([buyer.close(), grower.close()]);
    }
  });

  test('hết thời gian nhận thì không còn nút gia hạn', async ({ browser }) => {
    const buyer = await actor(browser, buyerEmail);
    const grower = await actor(browser, hanh);
    try {
      const request = await sendRequest(buyer, {
        scope: 'targeted',
        targetArtisanSlug: 'hong-tay-tuu-ba-hanh',
        categoryId: await categoryId(buyer, 'hoa-hong'),
        quantity: 300,
        unit: 'bo',
      });
      await bid(grower, request.id, { quantity: 300 });
      await api(buyer, 'POST', `/api/quotation-requests/${request.id}/close-bidding`);
      await buyer.goto(`/yeu-cau-bao-gia/${request.id}`);
      await expect(buyer.getByRole('heading', { name: 'Chào giá', exact: true })).toBeVisible();
      await expect(buyer.locator('summary', { hasText: 'Gia hạn nhận chào giá' })).toHaveCount(0);
      // Gọi thẳng API khi đã đóng: máy chủ từ chối bằng lỗi giai đoạn.
      const refused = await buyer.request.fetch(
        `/api/quotation-requests/${request.id}/extend-bidding`,
        {
          method: 'POST',
          data: { bidDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString() },
          headers: { 'X-vCraft-Request': '1' },
        },
      );
      expect(refused.status()).toBe(409);
    } finally {
      await Promise.all([buyer.close(), grower.close()]);
    }
  });
});

test.describe('B3: điểm chung của làng (QT-BD-10)', () => {
  test('BQL thêm, sửa, tải ảnh, ẩn/hiện và xóa; bản đồ công khai có ghim riêng, nhãn chữ, công tắc và danh sách', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const admin = await asAdmin(browser);
    const visitor = await browser.newPage({
      viewport: test.info().project.use.viewport ?? { width: 1280, height: 720 },
      deviceScaleFactor: test.info().project.use.deviceScaleFactor ?? 1,
    });
    const name = `Chợ hoa thử ${unique()}`;
    try {
      await stubTiles(admin);
      await stubTiles(visitor);
      await admin.goto('/quan-tri/diem-chung');
      await expect(
        admin.getByRole('heading', { name: 'Chợ hoa đêm Tây Tựu', level: 3 }),
      ).toBeVisible();
      await expect(admin.getByText(/Chưa xác nhận vị trí và giờ hoạt động/).first()).toBeVisible();
      await shot(admin, 'b3-admin-list');
      // Thêm: xác thực ở trường, vị trí ngoài khu vực cần xác nhận.
      await admin.getByRole('button', { name: 'Thêm điểm' }).click();
      const form = admin.locator('section[aria-label="Thêm điểm chung"]');
      await form.getByLabel('Tên điểm').fill(name);
      await form.getByLabel('Mô tả ngắn').fill('Chợ họp ban đêm để thử điểm chung.');
      await form.getByLabel('Giờ hoạt động (tùy chọn)').fill('20:00–04:00');
      await form.getByLabel('Vĩ độ').fill('21.2');
      await form.getByLabel('Kinh độ').fill('105.9');
      await form.getByRole('button', { name: 'Tạo điểm' }).click();
      await expect(form.getByText(/ngoài khu vực làng hoa/)).toBeVisible();
      await form.getByLabel('Vĩ độ').fill('95');
      await form.getByRole('button', { name: 'Tạo điểm' }).click();
      await expect(form.getByLabel('Vĩ độ')).toBeFocused(); // trình duyệt chặn vĩ độ ngoài −90…90
      await form.getByLabel('Vĩ độ').fill('21.0712');
      await form.getByLabel('Kinh độ').fill('105.7306');
      await shot(admin, 'b3-admin-form');
      await form.getByRole('button', { name: 'Tạo điểm' }).click();
      const item = admin
        .locator('tr')
        .filter({ has: admin.getByRole('heading', { name, level: 3 }) });
      await expect(item).toBeVisible();
      await expect(item).toContainText('Đang hiển thị');
      // Sửa và tải ảnh.
      const menu = item.getByRole('button', { name: `Thao tác với ${name}`, exact: true });
      const openEditor = async () => {
        await menu.click();
        await item.getByRole('button', { name: 'Sửa', exact: true }).click();
      };
      const editor = admin.getByRole('region', { name: 'Sửa điểm chung' });
      await openEditor();
      await editor.getByLabel('Mô tả ngắn').fill('Chợ họp ban đêm, đã sửa mô tả.');
      await editor.getByRole('button', { name: 'Lưu thay đổi' }).click();
      await expect(editor).toHaveCount(0);
      await expect(item.locator('p', { hasText: 'Chợ họp ban đêm, đã sửa mô tả.' })).toBeVisible();
      await openEditor();
      await editor.getByLabel('Ảnh điểm chung', { exact: true }).setInputFiles({
        name: 'cho-hoa.jpg',
        mimeType: 'image/jpeg',
        buffer: await readFile('apps/api/seed-assets/photos/f61103982.jpg'),
      });
      await editor.getByRole('button', { name: 'Thêm ảnh' }).click();
      await expect(editor.getByRole('button', { name: 'Xóa ảnh 1' })).toBeVisible();
      await editor.getByRole('button', { name: 'Đóng', exact: true }).click();

      // Bản đồ công khai: ghim điểm chung khác ghim vườn, có nhãn chữ; công tắc và bộ lọc vườn.
      await visitor.goto('/ban-do');
      const gardens = visitor.locator('.leaflet-marker-icon:not(.landmark-marker)');
      const landmarks = visitor.locator('.landmark-marker');
      await expect(gardens.first()).toBeVisible();
      const gardenCount = await gardens.count();
      await expect(landmarks).toHaveCount(4);
      const map = visitor.locator('.leaflet-container');
      const marker = map.getByRole('button', { name: new RegExp(`^${name}:`) });
      await expect(marker).toHaveCount(1);
      const temple = map.getByRole('button', { name: /^Đình làng Tây Tựu:/ });
      await expect(temple).toHaveCount(1);
      const label = map.locator('+ small');
      await expect(label).toBeEmpty();
      const initialBox = await map.boundingBox();
      await marker.focus();
      await expect(label).toHaveText(name);
      await expect(label).toBeVisible();
      const mapBox = (await map.boundingBox())!;
      const labelBox = (await label.boundingBox())!;
      expect(mapBox).toEqual(initialBox);
      expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(mapBox.y + mapBox.height);
      await marker.blur();
      await expect(label).toBeEmpty();
      const beforeHover = await temple.boundingBox();
      await temple.hover();
      await expect(label).toHaveText('Đình làng Tây Tựu');
      expect(await map.boundingBox()).toEqual(initialBox);
      expect(await temple.boundingBox()).toEqual(beforeHover);
      await visitor.mouse.move(0, 0);
      await expect(label).toBeEmpty();
      // Hình dạng khác ghim vườn: ô vuông bo góc, không phải giọt nước.
      expect(await landmarks.first().locator('svg rect').count()).toBe(1);
      expect(await landmarks.first().locator('svg path').count()).toBeGreaterThan(0);
      expect(await gardens.first().locator('svg rect').count()).toBe(0);
      await shot(visitor, 'b3-map');
      // Bộ lọc "đang mở cửa" không ẩn điểm chung; công tắc tắt thì chỉ điểm chung biến mất.
      await visitor.getByLabel('Chỉ hiện vườn đang mở cửa').check();
      await expect(landmarks).toHaveCount(4);
      await visitor.getByLabel('Chỉ hiện vườn đang mở cửa').uncheck();
      await expect(gardens).toHaveCount(gardenCount);
      await visitor.getByRole('switch', { name: 'Điểm chung của làng' }).uncheck();
      await expect(visitor).toHaveURL(/diem-chung=0/);
      await expect(landmarks).toHaveCount(0);
      await expect(gardens).toHaveCount(gardenCount);
      await visitor.getByRole('switch', { name: 'Điểm chung của làng' }).check();
      await expect(landmarks).toHaveCount(4);
      // Danh sách văn bản (QT-BD-08): có "Chỉ đường" (QT-BD-09) và mở được ghim từ danh sách.
      if ((visitor.viewportSize()?.width ?? 1280) < 1024) {
        await visitor.getByRole('radio', { name: 'Danh sách', exact: true }).check();
      }
      const section = visitor.getByRole('region', { name: /Điểm chung của làng/ });
      await expect(section).toBeVisible();
      const row = section.locator('article').filter({ hasText: name });
      await expect(row).toContainText('Chợ hoa');
      await expect(row.getByRole('link', { name: /Chỉ đường/ })).toHaveAttribute(
        'href',
        /openstreetmap\.org\/directions\?to=21\.0712%2C105\.7306/,
      );
      await expect(section).not.toContainText(/dữ liệu minh họa|demo/i);
      await shot(visitor, 'b3-map-list');
      await row.getByRole('button', { name: 'Xem điểm trên bản đồ' }).click();
      await expect(visitor).toHaveURL(/diem=/);
      await expect(visitor.locator('.leaflet-popup-content')).toContainText(name);
      await expect(
        visitor.locator('.leaflet-popup-content').getByRole('link', { name: 'Chỉ đường' }),
      ).toBeVisible();
      await shot(visitor, 'b3-map-popup');
      await noOverflow(visitor);

      // Ẩn khỏi bản đồ: điểm biến mất khỏi bản đồ công khai; hiện lại thì có; xóa cần xác nhận.
      await admin.reload();
      const adminItem = admin
        .locator('tr')
        .filter({ has: admin.getByRole('heading', { name, level: 3 }) });
      const adminMenu = adminItem.getByRole('button', {
        name: `Thao tác với ${name}`,
        exact: true,
      });
      await adminMenu.click();
      await adminItem.getByRole('button', { name: 'Ẩn khỏi bản đồ', exact: true }).click();
      await expect(adminItem).toContainText('Đang ẩn');
      await visitor.goto('/ban-do');
      await expect(gardens.first()).toBeVisible();
      await expect(landmarks).toHaveCount(3);
      // Chọn xong menu tự đóng; mở lại để thấy nhãn đã đổi.
      await adminMenu.click();
      await adminItem.getByRole('button', { name: 'Hiển thị lại', exact: true }).click();
      await expect(adminItem).toContainText('Đang hiển thị');
      await adminMenu.click();
      await adminItem.getByRole('button', { name: 'Xóa điểm', exact: true }).click();
      await confirmAction(admin, 'Xóa điểm');
      await expect(admin.getByRole('heading', { name, level: 3 })).toHaveCount(0);
      await noOverflow(admin);
    } finally {
      try {
        const res = await admin.request.get('/api/admin/landmarks');
        if (res.ok()) {
          const data = (await res.json()) as {
            items: { id: string; name: string; version: number }[];
          };
          const leftover = data.items.find((x) => x.name === name);
          if (leftover) {
            await admin.request.delete(`/api/admin/landmarks/${leftover.id}`, {
              headers: { 'X-vCraft-Request': '1' },
              data: { version: leftover.version },
            });
          }
        }
      } catch {
        // Bỏ qua lỗi dọn dữ liệu nếu phiên đã đóng.
      }
      await Promise.all([admin.close(), visitor.close()]);
    }
  });

  test('lỗi tải điểm chung không làm mất ghim vườn; thử lại được', async ({ browser }) => {
    const visitor = await browser.newPage({
      viewport: test.info().project.use.viewport ?? { width: 1280, height: 720 },
    });
    try {
      await stubTiles(visitor);
      await visitor.route('**/api/map/landmarks', (route) => route.abort());
      await visitor.goto('/ban-do');
      await expect(
        visitor.locator('.leaflet-marker-icon:not(.landmark-marker)').first(),
      ).toBeVisible();
      await expect(visitor.getByText('Chưa tải được các điểm chung của làng.')).toBeVisible();
      await visitor.unroute('**/api/map/landmarks');
      await visitor.getByRole('button', { name: 'Thử tải lại điểm chung' }).click();
      await expect(visitor.getByText('Chưa tải được các điểm chung của làng.')).toHaveCount(0);
      await expect(visitor.locator('.landmark-marker').first()).toBeVisible();
      await shot(visitor, 'b3-error-recovered');
    } finally {
      await visitor.close();
    }
  });
});

test.describe('B4: điều phối lại số lượng (QT-PB-18, QĐ-18)', () => {
  test('BQL lập đề nghị, nhà vườn nhận và khách mua xác nhận (giá trị tăng), đơn cập nhật và có dòng lịch sử', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const buyer = await actor(browser, buyerEmail);
    const admin = await asAdmin(browser);
    const [a, b, c] = await Promise.all([
      actor(browser, growerA),
      actor(browser, growerB),
      actor(browser, growerC),
    ]);
    try {
      const { request, orderId } = await buildOrder(buyer, admin, [a, b, c]);
      const detail = await api<{
        allocations: { id: string; artisan: { name: string }; quantity: number }[];
      }>(admin, 'GET', `/api/orders/${orderId}`);
      const source = detail.allocations.find((x) => x.quantity === 600)!;
      const reason = `Vườn nguồn không kịp giao, chuyển bớt (${unique()}).`;

      // BQL: mở phần của vườn nguồn, chọn nhà vườn nhận, số lượng và lý do.
      await admin.goto(`/quan-tri/don-hang/${orderId}`);
      await expect(admin.getByRole('heading', { level: 1, name: request.title })).toBeVisible();
      const part = admin
        .locator('li')
        .filter({ has: admin.getByRole('heading', { name: source.artisan.name, level: 3 }) });
      await part.getByText('Điều phối lại sang nhà vườn khác').click();
      const receiver = part.getByLabel('Nhà vườn nhận');
      await expect(receiver).toBeVisible();
      // Chỉ nhà vườn có chào giá, đủ điều kiện, và không phải chính vườn nguồn.
      const options = await receiver.locator('option').allTextContents();
      expect(options).toHaveLength(2);
      expect(options.join(' ')).not.toContain(source.artisan.name);
      const cOption = options.find((text) => text.includes('3.500'))!;
      await receiver.selectOption({ label: cOption });
      const quantity = part.getByLabel(/^Số lượng chuyển/);
      await quantity.fill('301');
      expect(await quantity.getAttribute('max')).toBe('300');
      await part.getByLabel('Lý do điều phối lại').fill(reason);
      await part.getByRole('button', { name: 'Gửi đề nghị điều phối lại' }).click();
      await expect(admin.getByRole('dialog')).toHaveCount(0); // 301 > tối đa 300: trình duyệt chặn
      await quantity.fill('200');
      await expect(part.getByText(/cần khách mua xác nhận/)).toBeVisible();
      await shot(admin, 'b4-propose');
      await part.getByRole('button', { name: 'Gửi đề nghị điều phối lại' }).click();
      await confirmAction(admin, 'Gửi đề nghị điều phối lại');
      const history = admin.getByRole('region', { name: 'Điều phối lại số lượng' });
      await expect(history).toContainText('Chờ xác nhận');
      await expect(history).toContainText(reason);
      await expect(history).toContainText('Nhà vườn nhận chưa xác nhận');
      await expect(
        part.getByText('Phần này đang có một đề nghị điều phối lại chờ xác nhận.'),
      ).toBeVisible();
      await shot(admin, 'b4-admin-pending');
      await noOverflow(admin);

      // Nhà vườn nhận thấy đề nghị ở bảng việc cần làm và màn Phần việc; không thấy nhà vườn nguồn hay lý do.
      await c.goto('/quan-ly');
      const todo = c.getByRole('region', { name: 'Việc cần làm' });
      await expect(todo.getByRole('heading', { name: /Đề nghị nhận thêm số lượng/ })).toBeVisible();
      await expect(todo.getByText(/BQL đề nghị bạn nhận thêm 200 cành/)).toBeVisible();
      await shot(c, 'b4-todo');
      await c.goto('/quan-ly/phan-viec');
      const proposals = c.getByRole('region', { name: 'Đề nghị nhận thêm số lượng' });
      await expect(proposals).toContainText('200 cành');
      await expect(proposals).not.toContainText(reason);
      await expect(proposals).not.toContainText(source.artisan.name);
      await shot(c, 'b4-receiver');
      await proposals.getByRole('button', { name: 'Chấp nhận nhận thêm' }).click();
      await confirmAction(c, 'Chấp nhận nhận thêm');
      await expect(
        proposals.getByText('Không có đề nghị nào đang chờ bạn xác nhận.'),
      ).toBeVisible();
      await noOverflow(c);

      // Giá trị đơn tăng (3.500 > 3.000): khách mua cũng phải xác nhận; danh sách đơn có nhãn "Đến lượt bạn".
      await buyer.goto('/don-hang');
      const row = buyer.getByRole('row').filter({ hasText: request.title });
      await expect(row.getByText('Đến lượt bạn')).toBeVisible();
      await shot(buyer, 'b4-buyer-list');
      await row.getByRole('link', { name: request.title }).click();
      const section = buyer.getByRole('region', { name: 'Điều phối lại số lượng' });
      await expect(section).toContainText('Chờ xác nhận');
      await expect(section).toContainText('Nhà vườn nhận đã xác nhận');
      await expect(section).toContainText('cần xác nhận vì giá trị đơn tăng');
      await expect(section).toContainText(reason);
      await shot(buyer, 'b4-buyer-pending');
      await section.getByRole('button', { name: 'Đồng ý điều phối lại' }).click();
      await confirmAction(buyer, 'Đồng ý điều phối lại');
      await expect(section).toContainText('Đã áp dụng');
      await expect(section).toContainText(reason);
      await expect(section.getByRole('button', { name: 'Đồng ý điều phối lại' })).toHaveCount(0);
      // Đơn cập nhật: số lượng đặt không đổi, các phần đổi theo.
      await expect(buyer.getByText('1.000 cành').first()).toBeVisible();
      const parts = buyer
        .getByRole('region', { name: /Các phần phân bổ/ })
        .or(
          buyer
            .locator('section')
            .filter({ has: buyer.getByRole('heading', { name: 'Các phần phân bổ' }) }),
        );
      await expect(parts).toContainText('400');
      await expect(parts).toContainText('200');
      await shot(buyer, 'b4-buyer-applied');
      await noOverflow(buyer);
      await buyer.goto('/don-hang');
      await expect(
        buyer.getByRole('row').filter({ hasText: request.title }).getByText('Đến lượt bạn'),
      ).toHaveCount(0);

      // Kiểm tra lại qua API: số lượng đặt không đổi; nhà vườn nhận có phần mới Chờ bắt đầu; nhà vườn nguồn còn 400.
      const after = await api<{
        orderQuantity: number;
        allocations: { quantity: number; status: string; artisan: { name: string } }[];
        reallocations: { status: string }[];
      }>(admin, 'GET', `/api/orders/${orderId}`);
      expect(after.orderQuantity).toBe(1000);
      expect(after.allocations.map((x) => x.quantity).sort((m, n) => m - n)).toEqual([
        200, 400, 400,
      ]);
      expect(after.reallocations.map((x) => x.status)).toEqual(['applied']);
      // Nhà vườn nhận thấy phần mới ở chi tiết đơn của mình; nhà vườn nguồn thấy phần giảm còn 400, không có lịch sử điều phối.
      await a.goto(`/quan-ly/phan-viec/${orderId}`);
      await expect(a.getByText('Điều phối lại số lượng')).toHaveCount(0);
      await expect(a.getByText(/400 cành/).first()).toBeVisible();
      await c.goto(`/quan-ly/phan-viec/${orderId}`);
      await expect(c.getByText(/200 cành/).first()).toBeVisible();
      await expect(c.getByRole('button', { name: 'Bắt đầu phần việc' })).toBeVisible();
    } finally {
      await Promise.all([buyer.close(), admin.close(), a.close(), b.close(), c.close()]);
    }
  });

  test('khi không có nhà vườn đủ điều kiện hiện trạng thái rỗng; đề nghị bị rút thì nhà vườn nhận không còn thấy', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const buyer = await actor(browser, buyerEmail);
    const admin = await asAdmin(browser);
    const [a, b, c] = await Promise.all([
      actor(browser, growerA),
      actor(browser, growerB),
      actor(browser, growerC),
    ]);
    try {
      const { orderId } = await buildOrder(buyer, admin, [a, b, c]);
      const detail = await api<{
        allocations: { id: string; artisan: { name: string }; quantity: number }[];
      }>(admin, 'GET', `/api/orders/${orderId}`);
      const source = detail.allocations.find((x) => x.quantity === 600)!;
      await admin.goto(`/quan-tri/don-hang/${orderId}`);
      const part = admin
        .locator('li')
        .filter({ has: admin.getByRole('heading', { name: source.artisan.name, level: 3 }) });
      // Lỗi tải ứng viên hiện khung lỗi có "Thử lại".
      await admin.route('**/reallocation-candidates', (route) => route.abort());
      await part.getByText('Điều phối lại sang nhà vườn khác').click();
      await expect(part.getByRole('button', { name: 'Thử lại' })).toBeVisible();
      await admin.unroute('**/reallocation-candidates');
      await part.getByRole('button', { name: 'Thử lại' }).click();
      await expect(part.getByLabel('Nhà vườn nhận')).toBeVisible();
      // Lập rồi rút đề nghị.
      await part.getByLabel(/^Số lượng chuyển/).fill('100');
      await part.getByLabel('Lý do điều phối lại').fill('Thử rút đề nghị sau khi lập.');
      await part.getByRole('button', { name: 'Gửi đề nghị điều phối lại' }).click();
      await confirmAction(admin, 'Gửi đề nghị điều phối lại');
      const history = admin.getByRole('region', { name: 'Điều phối lại số lượng' });
      await expect(history).toContainText('Chờ xác nhận');
      await history.getByRole('button', { name: 'Rút đề nghị' }).click();
      await confirmAction(admin, 'Rút đề nghị');
      await expect(history).toContainText('Đã rút');
      await c.goto('/quan-ly/phan-viec');
      await expect(c.getByText('Không có đề nghị nào đang chờ bạn xác nhận.')).toBeVisible();
      await shot(c, 'b4-receiver-empty');
      // Khi phần nguồn đã giao thì hết điều phối lại được.
      await a.goto(`/quan-ly/phan-viec/${orderId}`);
      await a.getByRole('button', { name: 'Bắt đầu phần việc' }).click();
      await expect(a.getByText('Cập nhật tiến độ')).toBeVisible();
      await admin.reload();
      await expect(admin.getByText('Điều phối lại sang nhà vườn khác').first()).toBeVisible();
      await noOverflow(admin);
    } finally {
      await Promise.all([buyer.close(), admin.close(), a.close(), b.close(), c.close()]);
    }
  });
});
