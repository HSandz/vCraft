import { expect, test } from '@playwright/test';

test('hai trang chữ ký: lịch mùa, bàn phím thước ngày, QR và reduced motion', async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const home = await (await request.get('/api/home')).json();
  await page.goto('/');
  const hero = page.locator('main > section').first();
  await expect(hero.locator('picture img')).toHaveAttribute('fetchpriority', 'high');
  await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(1);
  await expect(
    page.getByRole('region', { name: 'Lịch mùa hoa, cuộn ngang để xem đủ 12 tháng' }),
  ).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(home.seasonCalendar.length + 1);
  await expect(
    page.getByRole('columnheader', {
      name: new RegExp(`^Tháng ${home.seasonal.month} Hiện tại$`),
    }),
  ).toHaveAttribute('aria-current', 'date');
  expect(
    await hero.evaluate(
      (el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
    ),
  ).toBe(0);
  const batch = home.batches[0];
  const trace = await (await request.get(`/api/trace/${batch.code}`)).json();
  await page.goto(`/lo/${batch.code}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(trace.name);
  await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(0);
  await expect(page.locator('ol > li')).toHaveCount(trace.milestones.length);
  const ruler = page.getByRole('navigation', { name: 'Thước ngày của lứa hoa' });
  const last = ruler.getByRole('link').last();
  await last.focus();
  await page.keyboard.press('Enter');
  const chapter = page.locator(`#moc-${trace.milestones.at(-1).id}`);
  await expect(chapter).toBeFocused();
  await expect(chapter).toBeInViewport();
  await expect(page.getByRole('button', { name: 'In tem lô' })).toBeEnabled();
  const qr = page.getByRole('img', { name: `Mã QR mở nhật ký lô ${batch.code}` });
  expect(
    await qr.evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      const bytes = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      return [...bytes].some((value, i) => i % 4 === 0 && value === 0);
    }),
  ).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(qr).toBeVisible();
  await expect(page.getByRole('heading', { name: trace.name, exact: true })).not.toBeVisible();
  await expect(page.locator('body > #root > header')).not.toBeVisible();
});

test('trang chủ 390 px hiện ngay tháng hiện tại trong lịch mùa và không hiển thị trạng thái nội bộ', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const home = await (await request.get('/api/home')).json();
  await page.goto('/');
  const region = page.getByRole('region', {
    name: 'Lịch mùa hoa, cuộn ngang để xem đủ 12 tháng',
  });
  await expect(region).toBeVisible();
  const currentCol = page.getByRole('columnheader', {
    name: new RegExp(`^Tháng ${home.seasonal.month} Hiện tại$`),
  });
  const firstCol = page.getByRole('columnheader', { name: 'Loại hoa', exact: true });
  const [regionBox, currentBox, firstBox] = await Promise.all([
    region.boundingBox(),
    currentCol.boundingBox(),
    firstCol.boundingBox(),
  ]);
  expect(regionBox && currentBox && firstBox).toBeTruthy();
  expect(currentBox!.x).toBeGreaterThanOrEqual(firstBox!.x + firstBox!.width - 1);
  expect(currentBox!.x + currentBox!.width).toBeLessThanOrEqual(
    regionBox!.x + regionBox!.width + 1,
  );
  await expect(page.locator('main')).not.toContainText('Đã công bố');
});

test('trang chủ giữ ảnh mở đầu khi API lỗi và tải lại được dữ liệu thật', async ({ page }) => {
  let blocked = true;
  await page.route('**/api/home', (route) => (blocked ? route.abort() : route.continue()));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Đêm thắp đèn.Ngày nở hoa.');
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toBeVisible();
  blocked = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tuần này ở Tây Tựu' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toHaveCount(0);
});
