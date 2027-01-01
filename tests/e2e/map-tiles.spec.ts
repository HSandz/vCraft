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
  await page.route('https://tile.openstreetmap.org/**', async (route) => {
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

test('Cuộn trên bản đồ phóng quanh con trỏ và cuộn ngược thu nhỏ lại', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tilePng }),
  );
  await page.goto('/ban-do');
  const map = page.locator('.leaflet-container');
  await expect(map.locator('.leaflet-tile-loaded').first()).toBeVisible();
  // Mức phóng thật = cấp của ảnh nền + tỷ lệ kéo giãn lớp ảnh. Không so riêng cấp ảnh nền: Leaflet chia độ cuộn
  // theo hệ điều hành (trên Mac nhỏ hơn Linux), nên một nấc cuộn có thể phóng bản đồ mà chưa đổi cấp ảnh.
  const mapZoom = () =>
    map.locator('.leaflet-tile-container:has(.leaflet-tile-loaded)').evaluateAll((layers) =>
      Math.max(
        ...layers.map((layer) => {
          const tile = layer.querySelector<HTMLImageElement>('.leaflet-tile-loaded')!;
          const level = Number(new URL(tile.src).pathname.split('/')[1]);
          const scale = /scale\(([\d.]+)\)/.exec((layer as HTMLElement).style.transform)?.[1];
          return Math.round((level + Math.log2(Number(scale ?? 1))) * 100) / 100;
        }),
      ),
    );
  const initial = await mapZoom();
  const frame = (await map.boundingBox())!;
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await page.mouse.wheel(0, -240);
  await expect.poll(mapZoom).toBeGreaterThan(initial);
  await expect(map.locator('.leaflet-zoom-anim')).toHaveCount(0);
  await page.mouse.wheel(0, 240);
  await expect.poll(mapZoom).toBeLessThanOrEqual(initial);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
