import { expect } from '@playwright/test';
import { test } from './fixtures';

test('Thanh tìm hoa và mã lô gộp một ô ở đầu trang, giữ focus và đóng bằng Escape', async ({
  page,
}) => {
  // Trên /hoa, bấm nút tìm ở header sẽ đưa tiêu điểm vào ô tìm của chính trang danh mục.
  await page.goto('/hoa');
  const header = page.locator('#root > header');
  const trigger = header.getByRole('button', { name: 'Tìm hoa hoặc tra cứu lô' });
  await trigger.click();
  await expect(page.locator('main input[type="search"]').first()).toBeFocused();

  // Trên các trang công khai khác, mở thanh tìm gộp hoa + mã lô trong đầu trang.
  await page.goto('/nha-vuon');
  await trigger.click();
  const input = header.getByLabel('Tìm hoa hoặc nhập mã lô TT-');
  await expect(input).toBeFocused();
  const rect = await header.boundingBox();
  const box = await input.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(rect!.y);
  expect(box!.y + box!.height).toBeLessThanOrEqual(rect!.y + rect!.height);
  await input.fill('cúc vàng');
  await input.press('Enter');
  await expect(page).toHaveURL(/hoa\?tim=/);
  expect(new URL(page.url()).searchParams.get('tim')).toBe('cúc vàng');

  await page.goto('/nha-vuon');
  await trigger.click();
  await expect(input).toBeFocused();
  await input.fill('TT-sai');
  await input.press('Enter');
  await expect(header.getByRole('alert')).toContainText('TT-');
  await input.press('Escape');
  await expect(trigger).toBeFocused();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.press('Enter');
  await expect(input).toBeFocused();
  expect(await header.locator('form').evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
  const home = await (await page.request.get('/api/home')).json();
  const code = home.batches[0].code;
  await input.fill(code.toLowerCase());
  await expect(header.getByRole('option').first()).toContainText('Tra cứu lô');
  await input.press('Enter');
  await expect(page).toHaveURL('/lo/' + code);
});

test('Hồ sơ vườn cuộn tự nhiên ngay cả khi mở cả tuần trên màn hình thấp', async ({ page }) => {
  await page.setViewportSize({ width: 1302, height: 640 });
  await page.goto('/nha-vuon/cuc-den-dem-nha-minh');
  const hours = page.locator('aside').filter({ has: page.locator('#den-vuon') });
  await hours.getByText('Giờ mở cửa cả tuần').click();
  // Chỉ đếm bảng giờ cả tuần; các dữ kiện khác của cột cũng là cặp dt/dd.
  await expect(hours.locator('details dt')).toHaveCount(7);
  await expect(hours).toHaveCSS('position', 'static');
  const map = hours.getByRole('link', { name: 'Xem trên bản đồ' });
  await map.scrollIntoViewIfNeeded();
  await expect(map).toBeInViewport({ ratio: 1 });
  expect(
    await page.evaluate(() => scrollY + innerHeight < document.documentElement.scrollHeight),
  ).toBe(true);
});

test('Trải nghiệm có lịch, đánh giá theo vé, giữ lựa chọn khi thu gọn', async ({ page }) => {
  const { items } = await (await page.request.get('/api/tour-experiences')).json();
  expect(items.length).toBeGreaterThanOrEqual(4);
  for (const exp of items) {
    expect(exp.slots.length).toBeGreaterThanOrEqual(12);
    expect(exp.reviewCount).toBeGreaterThanOrEqual(3);
    const detail = await (await page.request.get('/api/tour-experiences/' + exp.slug)).json();
    expect(detail.rating).toBe(exp.rating);
    expect(detail.reviewCount).toBe(exp.reviewCount);
    expect(detail.reviews[0]).not.toHaveProperty('tourBookingId');
  }
  await page.goto('/trai-nghiem');
  await page.getByRole('radio', { name: 'Lịch tuần' }).check();
  const week = page.getByLabel('Tuần có lịch');
  await expect(week).toBeVisible();
  const lastWeek = await week.locator('option').last().getAttribute('value');
  await week.selectOption(lastWeek!);
  const weekLink = page
    .getByRole('region', { name: 'Lịch trải nghiệm theo tuần' })
    .getByRole('link')
    .last();
  const url = new URL((await weekLink.getAttribute('href'))!, page.url());
  const slotId = url.searchParams.get('khung')!;
  const slot = items
    .flatMap((item: { slots: { id: string; visitDate: string }[] }) => item.slots)
    .find((s: { id: string }) => s.id === slotId);
  expect(Date.parse(slot.visitDate) - Number(lastWeek)).toBeGreaterThanOrEqual(0);
  expect(Date.parse(slot.visitDate) - Number(lastWeek)).toBeLessThan(7 * 86400000);
  await weekLink.click();
  await expect(page.locator('input[name=slotId]:checked')).toHaveValue(slotId);
  await page.getByRole('link', { name: 'Đăng nhập để đặt lịch' }).click();
  await expect(page).toHaveURL(/dang-nhap\?tiep-tuc=/);
  expect(new URL(page.url()).searchParams.get('tiep-tuc')).toBe(url.pathname + url.search);
  await page.goto('/trai-nghiem/' + items[0].slug);
  const dates = page.locator('input[name=slotId]');
  await expect(dates).toHaveCount(6);
  await page.getByRole('button', { name: /Xem thêm .* khung giờ/ }).click();
  await dates.last().click();
  await expect(dates.last()).toBeChecked();
  const chosen = await dates.last().inputValue();
  await page.getByRole('button', { name: 'Thu gọn lịch' }).click();
  await expect(dates).toHaveCount(6);
  await expect(page.locator('input[name=slotId]:checked')).toHaveValue(chosen);
  await expect(page.locator('#tour-reviews article').first()).toBeVisible();
});

test('Gian hàng căn thẳng bộ lọc và chỉ tìm sau khi gõ xong', async ({ page }) => {
  await page.goto('/nha-vuon/cuc-den-dem-nha-minh');
  const search = page.getByRole('searchbox', { name: 'Tìm trong gian hàng' });
  await expect(search).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const selects = page.locator('select[id^="store-"]');
  await expect(selects).toHaveCount(4);
  await expect(selects.first()).toHaveCSS('background-image', 'none');
  if (page.viewportSize()!.width >= 1160) {
    const top = (await search.boundingBox())!.y;
    for (const select of await selects.all()) {
      expect(Math.abs((await select.boundingBox())!.y - top)).toBeLessThan(1);
    }
  }

  const queries: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    const q = url.searchParams.get('q');
    if (url.pathname === '/api/products' && q) queries.push(q);
  });
  await search.pressSequentially('cuc vang');
  await expect.poll(() => queries).toEqual(['cuc vang']);
  await expect(
    page
      .locator('section')
      .filter({ has: search })
      .getByRole('heading', { name: /Cúc vàng đại đóa/ }),
  ).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue('');
});
