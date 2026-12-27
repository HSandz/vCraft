import { expect } from '@playwright/test';
import { test } from './fixtures';

test('Thanh tìm hoa và mã lô gộp một ô ở đầu trang, giữ focus và đóng bằng Escape', async ({
  page,
}) => {
  // Trên /hoa, bấm nút tìm ở header sẽ đưa tiêu điểm vào ô tìm của chính trang danh mục.
  await page.goto('/hoa');
  const header = page.locator('#root > header');
  const trigger = header.getByRole('button', { name: 'Tìm hoa, mã lô', exact: true });
  await trigger.click();
  await expect(page.locator('main input[type="search"]').first()).toBeFocused();

  // Trên các trang công khai khác, mở thanh tìm gộp hoa + mã lô trong đầu trang.
  await page.goto('/nha-vuon');
  await trigger.click();
  const input = header.getByRole('combobox', { name: 'Tìm hoa, mã lô' });
  await expect(input).toBeFocused();
  const rect = await header.boundingBox();
  const box = await input.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(rect!.y);
  expect(box!.y + box!.height).toBeLessThanOrEqual(rect!.y + rect!.height);
  if (page.viewportSize()!.width < 1024) {
    await expect(input).toHaveCSS('font-size', '16px');
    expect(box!.height).toBeGreaterThanOrEqual(44);
    const submit = header.getByRole('button', { name: 'Tìm', exact: true });
    await expect(submit).toBeVisible();
    expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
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
  await page
    .getByRole('navigation', { name: 'Khám phá nhà vườn' })
    .getByRole('link', { name: /Lịch đón/ })
    .click();
  await expect(page).toHaveURL(/muc=lich-don/);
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

test('Trải nghiệm có lịch, đánh giá theo vé, giữ buổi đã chọn khi đóng lịch và tải lại', async ({
  page,
}) => {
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
  const slots: {
    id: string;
    visitDate: string;
    spotsLeft: number;
    startTime: string;
    endTime: string;
  }[] = items[0].slots;
  const free = slots.filter((entry) => entry.spotsLeft > 0);
  const first = free[0]!;
  const last = free.at(-1)!;
  expect(last.visitDate).not.toBe(first.visitDate);
  const checkDay = async (selected: typeof first) => {
    const times = page.locator('input[name=slotId]');
    await expect(page.locator('input[name=slotId]:checked')).toHaveValue(selected.id);
    expect(
      await times.evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value)),
    ).toEqual(
      slots.filter((entry) => entry.visitDate === selected.visitDate).map((entry) => entry.id),
    );
  };
  await checkDay(first);
  const showAll = page.getByRole('button', { name: 'Xem lịch đầy đủ' });
  await showAll.click();
  const calendar = page.getByRole('dialog', { name: 'Lịch tham quan đầy đủ' });
  const times = calendar.locator('button[aria-pressed]');
  await expect(times).toHaveCount(slots.length);
  const lastTime = calendar.locator('button[aria-pressed]:enabled').last();
  await expect(lastTime).toContainText(last.startTime + '–' + last.endTime);
  await lastTime.click();
  await expect(calendar).toBeHidden();
  await checkDay(last);
  expect(new URL(page.url()).searchParams.get('khung')).toBe(last.id);
  await page.reload();
  await checkDay(last);
  await showAll.click();
  await expect(lastTime).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await checkDay(last);
  await expect(page.locator('#tour-reviews article').first()).toBeVisible();
});

test('Gian hàng căn thẳng bộ lọc và chỉ tìm sau khi gõ xong', async ({ page }) => {
  await page.goto('/nha-vuon/cuc-den-dem-nha-minh');
  const search = page.getByRole('searchbox', { name: 'Tìm hoa trong vườn' });
  await expect(search).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const filters = page.getByRole('button', { name: 'Lọc', exact: true });
  const sort = page.getByRole('combobox', { name: 'Sắp xếp hoa trong vườn' });
  const top = (await search.boundingBox())!.y;
  expect(Math.abs((await filters.boundingBox())!.y - top)).toBeLessThan(1);
  if (page.viewportSize()!.width >= 768) {
    expect(Math.abs((await sort.boundingBox())!.y - top)).toBeLessThan(1);
  } else {
    await expect(sort).toBeHidden();
  }
  await filters.click();
  const dialog = page.getByRole('dialog', { name: 'Lọc hoa trong vườn' });
  const selects = dialog.locator('select[id^="store-"]');
  await expect(selects).toHaveCount(4);
  await expect(selects.first()).toHaveCSS('background-image', 'none');
  const first = (await selects.first().boundingBox())!;
  for (const select of await selects.all()) {
    const box = (await select.boundingBox())!;
    expect(Math.abs(box.x - first.x)).toBeLessThan(1);
    expect(Math.abs(box.width - first.width)).toBeLessThan(1);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(filters).toBeFocused();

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
