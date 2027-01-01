import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { confirmAction } from './confirm';
import { sentValue } from './combobox';
import { test } from './fixtures';

const password = 'Demo12345';
const buyer = 'khachmua1';
const farm = 'hongbahanh';
const garden = 'hong-tay-tuu-ba-hanh';

async function request<T>(api: APIRequestContext, path: string, data?: object): Promise<T> {
  const response = await api.fetch(path, {
    method: data === undefined ? 'GET' : 'POST',
    data,
    headers: { 'X-vCraft-Request': '1', 'Idempotency-Key': randomUUID() },
  });
  expect(response.ok(), path + ' · ' + response.status() + ' · ' + (await response.text())).toBe(
    true,
  );
  return response.json() as Promise<T>;
}
async function login(page: Page, name: string, alreadyThere = false) {
  if (!alreadyThere) await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(name + '@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}
const day = (offset: number) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(Date.now() + offset * 86400000),
  );

test('SC-04: giỏ khách, đăng nhập, thanh toán, đổi hộp mẫu và xem tổng quan', async ({
  page,
  request: api,
}) => {
  const products = await request<{ items: { slug: string }[] }>(
    api,
    '/api/products?artisan=' + garden + '&channel=retail',
  );
  let found = '';
  for (const product of products.items) {
    const detail = await request<{ variants?: { isActive: boolean; stockQty: number }[] }>(
      api,
      '/api/products/' + product.slug,
    );
    if (detail.variants?.some((variant) => variant.isActive && variant.stockQty > 3)) {
      found = product.slug;
      break;
    }
  }
  expect(found).toBeTruthy();
  await page.goto('/hoa/' + found);
  // Thẻ hoa liên quan cũng có nút cùng tên: bấm đúng nút trong biểu mẫu mua của hoa đang xem.
  await page
    .getByRole('form', { name: 'Mua hoa' })
    .getByRole('button', { name: 'Thêm vào giỏ', exact: true })
    .click();
  await page.getByRole('button', { name: 'Xem giỏ' }).click();
  await expect(page.getByRole('heading', { name: 'Giỏ hàng', exact: true })).toBeVisible();
  await fits(page);
  const increase = page.getByRole('button', { name: /^Thêm / });
  const decrease = page.getByRole('button', { name: /^Bớt / });
  const plus = await increase.boundingBox();
  const minus = await decrease.boundingBox();
  expect(plus?.y).toBe(minus?.y);
  expect(plus?.width).toBeGreaterThanOrEqual(40);
  // Đổi lại số lượng ban đầu trong khi lần lưu trước còn chờ phản hồi.
  let releaseSave!: () => void;
  const held = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  await page.route('**/api/cart/items', async (route) => {
    if (route.request().postDataJSON().quantity === 2) await held;
    await route.continue();
  });
  const firstSave = page.waitForRequest(
    (req) => req.url().endsWith('/api/cart/items') && req.postDataJSON()?.quantity === 2,
  );
  await increase.click();
  await firstSave;
  const latestSave = page.waitForResponse(
    (res) =>
      res.url().endsWith('/api/cart/items') &&
      res.request().postDataJSON()?.quantity === 1 &&
      res.ok(),
  );
  try {
    await decrease.click();
    await expect(page.getByRole('spinbutton', { name: /^Số lượng / })).toHaveValue('1');
  } finally {
    releaseSave();
  }
  await latestSave;
  await expect(page.getByText('Đang cập nhật giỏ…')).toHaveCount(0);
  await page.getByRole('link', { name: 'Tiếp tục thanh toán' }).click();
  await login(page, buyer, true);
  await expect(page).toHaveURL(/thanh-toan/);
  await expect(
    page.getByRole('group', { name: 'Địa chỉ giao hàng' }).getByRole('radio').first(),
  ).toBeChecked();
  await fits(page);
  const afternoon = page.getByRole('radio', { name: '14:00-17:00' });
  await afternoon.check();
  await page.getByRole('button', { name: 'Thêm địa chỉ giao hàng' }).click();
  await expect(page.getByRole('dialog', { name: 'Thêm địa chỉ giao hàng' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(afternoon).toBeChecked();
  await page.getByRole('button', { name: 'Sửa địa chỉ' }).click();
  await page.getByRole('button', { name: 'Lưu địa chỉ' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(afternoon).toBeChecked();
  await expect(page.getByRole('complementary', { name: 'Đơn của bạn' })).toContainText(
    '14:00-17:00',
  );
  let checkoutPosts = 0;
  const countCheckoutPost = (req: { method: () => string; url: () => string }) => {
    if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/cart/checkout') {
      checkoutPosts += 1;
    }
  };
  page.on('request', countCheckoutPost);
  try {
    await page.getByRole('radio', { name: /VietQR/ }).check();
    const summary = page.getByRole('complementary', { name: 'Đơn của bạn' });
    const summaryHeading = page.locator('#order-summary');
    const shippingFee = summary.getByText('Phí giao dự kiến').first();
    const submitButton = summary.getByRole('button', { name: /^Đặt mua ·/ });
    await expect(summary).toContainText(/\d+ đơn từ \d+ vườn/);
    await expect(summary).toContainText('VietQR');
    const { deliveryOn, cutoffHint } = await request<{ deliveryOn: string; cutoffHint: string }>(
      page.request,
      '/api/cart',
    );
    const deliveryLabel = deliveryOn.split('-').reverse().join('/');
    await expect(summary).toContainText('Dự kiến giao ' + deliveryLabel);
    await expect(page.getByText(cutoffHint, { exact: true })).toBeVisible();
    await expect(shippingFee).toBeVisible();

    if ((page.viewportSize()?.width ?? 1280) < 900) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      const reviewBarButton = page.getByRole('button', { name: /^Kiểm tra \d+ đơn$/ });
      await expect(reviewBarButton).toBeVisible();
      await expect(reviewBarButton).toHaveAttribute('aria-controls', 'order-summary');
      await expect(page.getByRole('button', { name: /^Đặt mua ·/ })).toHaveCount(1);
      await reviewBarButton.click();
      await expect(summaryHeading).toBeFocused();
      await expect(reviewBarButton).toHaveCount(0);
      const headingBox = await summaryHeading.boundingBox();
      expect(headingBox).not.toBeNull();
      expect(headingBox!.y).toBeGreaterThanOrEqual(0);
      expect(headingBox!.y).toBeLessThan(page.viewportSize()!.height);
      expect(checkoutPosts).toBe(0);
    }

    const feeBox = await shippingFee.boundingBox();
    const submitBox = await submitButton.boundingBox();
    expect(feeBox).not.toBeNull();
    expect(submitBox).not.toBeNull();
    expect(submitBox!.y).toBeGreaterThan(feeBox!.y);
    expect(checkoutPosts).toBe(0);

    const checkoutResponse = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        new URL(res.url()).pathname === '/api/cart/checkout' &&
        res.ok(),
    );
    await submitButton.click();
    const posted = (await checkoutResponse).request().postDataJSON();
    expect(posted).toMatchObject({ deliveryOn, timeSlot: '14:00-17:00' });
    await expect(page.getByText('Dự kiến giao ngày ' + deliveryLabel + '.')).toBeVisible();
    expect(checkoutPosts).toBe(1);
  } finally {
    page.off('request', countCheckoutPost);
  }
  await expect(page.getByRole('img', { name: 'Mã VietQR thanh toán nhóm đơn' })).toBeVisible();
  await page.getByRole('button', { name: 'Mô phỏng thanh toán' }).click();
  await expect(page.getByText('Đã ghi nhận thanh toán.')).toBeVisible();
  const orders = await request<{ items: { id: string; status: string; isSampleOrder: boolean }[] }>(
    page.request,
    '/api/retail-orders',
  );
  const sample = orders.items.find((item) => item.isSampleOrder && item.status === 'completed');
  expect(sample).toBeDefined();
  await page.goto('/don-mua?trang=2');
  const table = page.getByRole('table', { name: 'Danh sách đơn mua lẻ' });
  await expect(table).toBeVisible();
  const group = page.getByRole('combobox', { name: 'Lọc đơn theo trạng thái' });
  if (await group.isVisible()) await group.selectOption('completed');
  else await page.getByRole('button', { name: /^Hoàn tất/ }).click();
  await expect(page).toHaveURL(/\/don-mua\?trang-thai=completed$/);
  await expect(table.getByRole('link').first()).toBeVisible();
  await table.locator('a[href="/don-mua/' + sample!.id + '"]').click();
  await expect(page).toHaveURL('/don-mua/' + sample!.id);
  await page.getByRole('link', { name: 'Đặt sỉ giống hoa này' }).click();
  await expect(page).toHaveURL(/tu-don-mau=/);
  await expect(sentValue(page, 'targetArtisanSlug')).not.toHaveValue('');
  await expect(page.getByLabel('Đơn vị tính').first()).toHaveValue('hop');
  await fits(page);
  await page.goto('/khach-hang');
  await expect(page.getByText('Chi tiêu tháng này', { exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Đơn gần đây' })).toBeVisible();
  await fits(page);
});

test('SC-05: tạo yêu cầu nhiều dòng, báo giá từng dòng và tự chia', async ({
  page,
  browser,
}, info) => {
  const seller = await browser.newPage({
    baseURL: info.project.use.baseURL,
    viewport: info.project.use.viewport,
  });
  try {
    await Promise.all([login(page, 'khachmua2'), login(seller, farm)]);
    await page.goto('/yeu-cau-bao-gia/tao?nha-vuon=' + garden);
    await page
      .getByLabel('Tiêu đề', { exact: true })
      .fill('Chào giá thử theo dòng ' + randomUUID().slice(0, 6));
    await page.getByLabel('Mô tả quy cách').fill('Cành giữ ẩm, bầu gắn thẻ giống.');
    await page.getByLabel('Số lượng', { exact: true }).fill('20');
    await page.getByRole('button', { name: 'Thêm dòng hoa' }).click();
    const row = page.getByRole('group', { name: 'Dòng hoa 2' });
    const category = await sentValue(page, 'categoryId').inputValue();
    await row.getByLabel('Phân loại hoa').selectOption(category);
    await row.getByLabel('Tên hoa').fill('Hồng giống có bầu');
    await row.getByLabel('Số lượng').fill('5');
    await row.getByLabel('Đơn vị tính').selectOption('cay');
    await fits(page);
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await page.getByLabel('Ngày cần giao').fill(day(12));
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await page.getByRole('button', { name: 'Gửi yêu cầu báo giá' }).click();
    await confirmAction(page, 'Gửi yêu cầu');
    await expect(page).toHaveURL(/yeu-cau-bao-gia\/[\w-]+/);
    const id = new URL(page.url()).pathname.split('/').at(-1)!;
    await seller.goto('/quan-ly/yeu-cau-nhan-duoc/' + id);
    await seller.getByLabel('Đơn giá (đồng)', { exact: true }).nth(0).fill('4000');
    await seller.getByLabel('Đơn giá (đồng)', { exact: true }).nth(1).fill('17500');
    await seller.getByLabel('Số lượng cung ứng', { exact: true }).nth(0).fill('20');
    await seller.getByLabel('Số lượng cung ứng', { exact: true }).nth(1).fill('5');
    await seller.getByLabel('Ngày giao được').fill(day(10));
    await seller.getByLabel('Ngày hết hiệu lực').fill(day(5));
    await seller.getByRole('button', { name: 'Gửi chào giá theo dòng hoa' }).click();
    await expect(seller.getByText('Đang có hiệu lực', { exact: true })).toBeVisible();
    await fits(seller);

    await page.reload();
    const coverage = page.locator('#dap-ung');
    await expect(coverage).toContainText('167.500');
    await expect(coverage).toContainText('Hồng giống có bầu');
    await expect(coverage).toContainText('5 cây');
    await expect(coverage).toContainText('20 cành');
    await expect(coverage).toContainText('Chưa phân bổ');
    await fits(page);
    expect(await coverage.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    // Nhiều dòng hàng nhưng chỉ có một vườn chào, chưa cần so sánh giữa các vườn.
    const comparison = page.getByRole('table', { name: 'Thông tin chào giá' });
    await expect(page.getByRole('table', { name: 'So sánh chào giá' })).toHaveCount(0);
    await expect(comparison).toContainText('80.000');
    await expect(comparison).toContainText('87.500');
    await expect(comparison).toContainText('167.500');
    const matrix = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Tự chia đơn cho các nhà vườn' }) });
    await matrix.getByRole('spinbutton').nth(0).fill('20');
    await expect(matrix).toContainText('Còn thiếu 5 cây');
    await matrix.getByRole('button', { name: 'Xem lại phân bổ' }).click();
    const review = page.getByRole('dialog', { name: 'Xem lại phân bổ' });
    await expect(review).toContainText('Còn thiếu 5 cây');
    await review.getByRole('button', { name: 'Chấp nhận phân bổ và tạo đơn' }).click();
    await expect(review.getByRole('alert')).toContainText('Xác nhận số lượng thiếu');
    await review.getByRole('checkbox').check();
    await review.getByRole('button', { name: 'Sửa số lượng' }).click();
    await expect(matrix.getByRole('spinbutton').nth(0)).toHaveValue('20');
    await matrix.getByRole('spinbutton').nth(1).fill('4');
    await matrix.getByRole('button', { name: 'Xem lại phân bổ' }).click();
    await expect(review.getByRole('checkbox')).not.toBeChecked();
    await review.getByRole('button', { name: 'Sửa số lượng' }).click();
    await matrix.getByRole('spinbutton').nth(1).fill('5');
    await expect(matrix).toContainText('Tiền hoa theo phân bổ 167.500');
    await expect(matrix).not.toContainText('Còn thiếu');
    await matrix.getByRole('button', { name: 'Xem lại phân bổ' }).click();
    await expect(review).toContainText('167.500');
    await expect(review).toContainText('24 giờ');
    await expect(review.getByRole('checkbox')).toHaveCount(0);
    await review.getByRole('button', { name: 'Chấp nhận phân bổ và tạo đơn' }).click();
    await expect(page).toHaveURL(/don-hang\/[\w-]+/);
    await expect(page.getByText('Hồng giống có bầu')).toBeVisible();
    await expect(page.getByText('20 cành · 5 cây', { exact: true })).toBeVisible();
    await expect(page.getByText(/5 cây × 17\.500/)).toBeVisible();
    await expect(page.getByText('0 cành · 0 cây / 20 cành · 5 cây', { exact: true })).toBeVisible();
    await fits(page);
  } finally {
    await seller.close();
  }
});

test('AC-MSG-02: tin nhắn hiện ở hai phiên trình duyệt trong 2 giây', async ({
  page,
  browser,
}, info) => {
  const seller = await browser.newPage({
    baseURL: info.project.use.baseURL,
    viewport: info.project.use.viewport,
  });
  try {
    await Promise.all([login(page, buyer), login(seller, farm)]);
    const profile = await request<{ id: string }>(page.request, '/api/artisans/' + garden);
    const thread = await request<{ id: string }>(page.request, '/api/inbox', {
      contextType: 'farm_inquiry',
      contextId: profile.id,
    });
    await Promise.all([page.goto('/hop-thu/' + thread.id), seller.goto('/hop-thu/' + thread.id)]);
    await expect(seller.getByRole('button', { name: 'Gửi tin nhắn' })).toBeVisible();
    await expect(
      page.locator('main header').getByText('Hỏi nhà vườn', { exact: true }),
    ).toBeVisible();
    await expect(
      seller.locator('main header').getByText('Khách hỏi', { exact: true }),
    ).toBeVisible();
    await fits(page);
    await fits(seller);
    const message = 'Tin nhắn Tây Tựu ' + randomUUID().slice(0, 6);
    await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).fill(message);
    await page.getByRole('button', { name: 'Gửi tin nhắn' }).click();
    // Danh sách hội thoại cũng trích tin cuối, nên tìm trong khung chat.
    const chat = seller.getByRole('list', { name: 'Tin nhắn', exact: true });
    await expect(chat.getByText(message, { exact: true })).toBeVisible({ timeout: 2000 });
  } finally {
    await seller.close();
  }
});
