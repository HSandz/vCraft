import { test } from './fixtures';
import { expect } from '@playwright/test';

// Ảnh PNG dùng riêng để kiểm hợp đồng tải tile/lỗi/phục hồi, không giả API nhà vườn.
const tilePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

test('tile bản đồ nền gửi origin và phục hồi sau lỗi một phần dưới CSP production', async ({
  page,
  baseURL,
}) => {
  let failedUrl: string | undefined;
  let fail = true;
  const referers: (string | undefined)[] = [];
  const cspErrors: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy|violates.*directive/i.test(message.text())) {
      cspErrors.push(message.text());
    }
  });
  await page.route('https://*.basemaps.cartocdn.com/**', async (route) => {
    referers.push((await route.request().allHeaders()).referer);
    failedUrl ??= route.request().url();
    if (fail && route.request().url() === failedUrl) return route.abort();
    return route.fulfill({ contentType: 'image/png', body: tilePng });
  });
  const response = await page.goto('/ban-do?kiem-tra=khong-gui-duong-dan');
  // Chính sách chung vẫn bảo vệ các request khác; tile có chính sách riêng.
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.getByRole('alert')).toContainText('Chưa tải được nền bản đồ');
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Mở danh sách nhà vườn', exact: true }).click();
  await expect(page.getByRole('button', { name: /Xem ghim$/ }).first()).toBeVisible();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('radio', { name: 'Bản đồ', exact: true }).check();
  await expect(page.locator('.leaflet-tile').first()).toHaveAttribute(
    'referrerpolicy',
    'strict-origin-when-cross-origin',
  );

  // Thành công của các tile khác không được che lỗi của tile còn thiếu.
  await expect(page.getByRole('alert')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Thử tải nền lại', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator('.leaflet-tile')
        .evaluateAll(
          (images) =>
            images.length > 0 &&
            images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
        ),
    )
    .toBe(true);
  // Kiểm thành công request về đúng origin, không rò đường dẫn/query qua Referer.
  expect(referers.length).toBeGreaterThan(1);
  expect(new Set(referers)).toEqual(new Set([`${new URL(baseURL!).origin}/`]));
  expect(cspErrors).toEqual([]);
});
