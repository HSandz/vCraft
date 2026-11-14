import { expect, test } from '@playwright/test';

test('web gọi API thật, kiểm tra lại tại chỗ và không tràn màn hình', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('API và cơ sở dữ liệu đã sẵn sàng.');
  const navigationCount = await page.evaluate(
    () => performance.getEntriesByType('navigation').length,
  );
  const response = page.waitForResponse('/api/health');
  await page.getByRole('button', { name: 'Kiểm tra lại' }).click();
  expect((await response).status()).toBe(200);
  await expect(page.getByRole('status')).toHaveText('API và cơ sở dữ liệu đã sẵn sàng.');
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(
    navigationCount,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('URL trực tiếp dùng SPA; API sai vẫn trả JSON 404', async ({ page, request }) => {
  await page.goto('/khong-ton-tai');
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang.' })).toBeVisible();
  await page.getByRole('link', { name: 'Về trang chủ' }).click();
  await expect(page.getByRole('status')).toHaveText('API và cơ sở dữ liệu đã sẵn sàng.');
  const missing = await request.get('/api/unknown');
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toMatchObject({ code: 'NOT_FOUND' });
});

test('có phản hồi tải, lỗi kết nối và thử lại được', async ({ page }) => {
  let releaseRequest!: () => void;
  const requestGate = new Promise<void>((resolve) => {
    releaseRequest = resolve;
  });
  await page.route('**/api/health', async (route) => {
    await requestGate;
    await route.abort();
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Đang kiểm tra kết nối…');
  await expect(page.getByRole('button', { name: 'Đang kiểm tra…' })).toBeDisabled();
  releaseRequest();
  await expect(page.getByRole('status')).toContainText('Chưa kết nối được hệ thống.');
  await page.unroute('**/api/health');
  await page.getByRole('button', { name: 'Kiểm tra lại' }).click();
  await expect(page.getByRole('status')).toHaveText('API và cơ sở dữ liệu đã sẵn sàng.');
});
