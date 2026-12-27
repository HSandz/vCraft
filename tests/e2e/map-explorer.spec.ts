import { expect } from '@playwright/test';
import { test } from './fixtures';

test('Bản đồ vườn: chọn từ danh sách, xem trọn thẻ, đóng và tìm lại', async ({ page }) => {
  await page.goto('/ban-do');
  const mobile = page.viewportSize()!.width < 1024;
  if (mobile) await page.getByRole('radio', { name: 'Danh sách' }).check();
  const first = page.getByRole('button', { name: /Xem ghim$/ }).first();
  await first.click();
  await expect(page).toHaveURL(/vuon=/);
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  const sheet = page.getByRole('complementary', { name: /Chi tiết/ });
  await expect(sheet).toHaveCount(1);
  await expect(sheet).toBeVisible();
  const closeBtn = sheet.getByRole('button', { name: 'Đóng chi tiết nhà vườn' });
  await expect(closeBtn).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const heading = sheet.getByRole('heading', { level: 2 });
  const farmName = ((await heading.textContent()) ?? '').trim();
  const tip = page.locator('.leaflet-tooltip');
  await expect(tip).toHaveCount(1);
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText(farmName);
  await expect
    .poll(() =>
      tip.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const map = el.closest('.leaflet-container')!.getBoundingClientRect();
        return (
          box.left >= map.left &&
          box.right <= map.right &&
          box.top >= map.top + 55 &&
          box.bottom <= map.bottom
        );
      }),
    )
    .toBe(true);
  await expect(heading).toBeInViewport();
  await expect(sheet.getByRole('link', { name: 'Chỉ đường' })).toBeInViewport();
  await expect(sheet.getByRole('link', { name: 'Xem hồ sơ' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/vuon=/);
  await expect(sheet).toHaveCount(0);
  await expect(tip).toHaveCount(0);
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await expect(first).toBeFocused();
  if (mobile) await page.getByRole('radio', { name: 'Bản đồ', exact: true }).check();
  const marker = page.locator('.leaflet-marker-icon[title]').first();
  await marker.press('Enter');
  await expect(page).toHaveURL(/vuon=/);
  await expect(sheet).toHaveCount(1);
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await expect(tip).toBeVisible();
  await expect(closeBtn).toBeFocused();
  await expect(marker).toHaveAttribute('aria-pressed', 'true');
  await closeBtn.click();
  await expect(sheet).toHaveCount(0);
  await expect(tip).toHaveCount(0);
  await expect(page).not.toHaveURL(/vuon=/);
  await expect(marker).toBeFocused();
  await expect(marker).toHaveAttribute('aria-pressed', 'false');
  await marker.click();
  await expect(sheet).toHaveCount(1);
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await expect(tip).toBeVisible();
  await expect(closeBtn).toBeFocused();
  await marker.click();
  await expect(page).not.toHaveURL(/vuon=/);
  await expect(sheet).toHaveCount(0);
  await expect(tip).toHaveCount(0);
  await expect(marker).toBeFocused();
  await page.getByRole('searchbox', { name: 'Tìm theo tên vườn' }).fill('khong-co-vuon-nay');
  await expect(page.getByRole('heading', { name: 'Chưa có nhà vườn phù hợp' })).toBeInViewport();
  await page.getByRole('button', { name: 'Xóa tên vườn' }).click();
  await expect(marker).toBeVisible();
});

test('Rê chuột trên danh sách đưa ghim về giữa, giữ danh sách và URL', async ({ page }) => {
  await page.goto('/ban-do');
  await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bản đồ minh họa' })).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  const map = page.locator('.leaflet-container');
  const rows = page.getByRole('button', { name: /Xem ghim$/ });
  const marker = page.locator('.leaflet-marker-icon[title]').first();
  const centerDistance = async (target = marker) => {
    const frame = (await map.boundingBox())!;
    const box = (await target.boundingBox())!;
    // Ghim vườn neo ở đầu nhọn bên dưới, điểm chung neo giữa biểu tượng vuông.
    const anchorY = target === marker ? box.height : box.height / 2;
    return Math.hypot(
      box.x + box.width / 2 - frame.x - frame.width / 2,
      box.y + anchorY - frame.y - frame.height / 2,
    );
  };
  await rows.nth(1).hover();
  await rows.first().hover();
  await expect.poll(() => centerDistance()).toBeLessThan(2);
  const place = page
    .getByRole('region', { name: /Điểm chung của làng/ })
    .locator('article')
    .first();
  await place.hover();
  await expect.poll(() => centerDistance(page.locator('.landmark-marker').first())).toBeLessThan(2);
  await rows.first().hover();
  await expect.poll(() => centerDistance()).toBeLessThan(2);
  await expect(rows.first()).toBeVisible();
  await expect(page).toHaveURL(/\/ban-do$/);
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await rows.first().click();
  await expect(page).toHaveURL(/vuon=/);
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  const sheet = page.getByRole('complementary', { name: /Chi tiết/ });
  await expect(sheet).toHaveCount(1);
  await expect(sheet.getByRole('button', { name: 'Đóng chi tiết nhà vườn' })).toBeFocused();
  await expect(page.locator('.leaflet-tooltip')).toHaveCount(1);
});

test('Bản đồ vườn: giá và lịch trải nghiệm theo dữ liệu công khai', async ({ page, request }) => {
  const { items } = await (await request.get('/api/map/artisans')).json();
  const garden = items.find((pin: { experiences: unknown[] }) => pin.experiences.length);
  expect(garden).toBeTruthy();
  await page.goto('/ban-do?vuon=' + garden.slug);
  const sheet = page.getByRole('complementary', { name: /Chi tiết/ });
  await expect(sheet).toHaveCount(1);
  await expect(sheet).toBeVisible();
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await expect(page.locator('.leaflet-tooltip')).toHaveText(garden.name);
  const closeBtn = sheet.getByRole('button', { name: 'Đóng chi tiết nhà vườn' });
  await expect(closeBtn).not.toBeFocused();
  expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(false);
  await expect(sheet.getByRole('heading', { level: 2, name: garden.name })).toBeInViewport();
  await expect(sheet.getByRole('link', { name: 'Chỉ đường' })).toBeInViewport();
  await expect(sheet.getByRole('link', { name: 'Xem hồ sơ' })).toBeInViewport();
  if (garden.experiences.some((exp: { nextSlot: unknown }) => exp.nextSlot)) {
    await expect(sheet.getByRole('link', { name: 'Đặt lịch tham quan' })).toBeInViewport();
  }
  for (const exp of garden.experiences) {
    const card = sheet.getByRole('link', { name: new RegExp(exp.title) });
    await expect(card).toContainText(Number(exp.pricePerGuestVnd).toLocaleString('vi-VN') + ' đ');
    await expect(card).toContainText(
      exp.nextSlot ? exp.nextSlot.startTime : 'Chưa có lịch còn chỗ',
    );
  }
  await page.reload();
  await expect(sheet).toBeVisible();
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await expect(closeBtn).not.toBeFocused();
  expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(false);
});

test('Bản đồ vườn: thu mở cột, kéo ngăn và lọc loại hoa từ bản đồ', async ({ page, request }) => {
  await page.goto('/ban-do');
  const map = page.locator('.leaflet-container');
  await expect(map).toBeVisible();
  const frame = (await map.boundingBox())!;
  if (page.viewportSize()!.width < 1024) {
    const handle = page.getByRole('button', { name: 'Mở rộng', exact: true });
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 80, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByRole('button', { name: /Xem ghim$/ }).first()).toBeInViewport();
    await expect(map).toBeInViewport();
    expect((await map.boundingBox())!.height).toBeLessThan(frame.height);
    await handle.press('Enter');
    await expect(map).toBeHidden();
    await page.getByRole('radio', { name: 'Bản đồ', exact: true }).check();
  } else {
    await page.getByRole('button', { name: 'Thu gọn bảng lọc' }).click();
    expect((await map.boundingBox())!.width).toBeGreaterThan(frame.width);
    await page.getByRole('button', { name: 'Bộ lọc và danh sách' }).click();
  }
  await page.getByRole('button', { name: 'Bộ lọc', exact: true }).click();
  await page.getByLabel('Loại hoa chính').selectOption('hoa-cuc');
  await expect(page).toHaveURL(/phan-loai=hoa-cuc/);
  const { items } = await (await request.get('/api/map/artisans?category=hoa-cuc')).json();
  await page.getByRole('button', { name: 'Xem ' + items.length + ' nhà vườn' }).click();
  await expect(page.locator('.leaflet-marker-icon:not(.landmark-marker)')).toHaveCount(
    items.length,
  );
});

test('Bản đồ vườn: chỉ cuộn nội dung bên trong, trang khác vẫn có chân trang', async ({ page }) => {
  await page.goto('/ban-do/');
  await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
  const checkViewport = async () => {
    await expect(page.locator('footer')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(() =>
        page.evaluate(() => [
          window.scrollY,
          document.documentElement.scrollHeight - window.innerHeight,
        ]),
      )
      .toEqual([0, 0]);
  };
  await checkViewport();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('radio', { name: 'Danh sách' }).check();
  const listContainer = page.getByRole('region', { name: 'Danh sách nhà vườn' }).locator('..');
  const last = page.getByRole('button', { name: /Xem ghim$/ }).last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  const beforeScroll = await listContainer.evaluate((el) => el.scrollTop);
  expect(beforeScroll).toBeGreaterThan(0);
  await checkViewport();
  await last.click();
  const sheet = page.getByRole('complementary', { name: /Chi tiết/ });
  await expect(sheet).toHaveCount(1);
  await expect(sheet).toBeVisible();
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await expect(page.locator('.leaflet-tooltip')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Đóng chi tiết nhà vườn' })).toBeFocused();
  await checkViewport();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await expect
    .poll(async () => Math.abs((await listContainer.evaluate((el) => el.scrollTop)) - beforeScroll))
    .toBeLessThanOrEqual(2);
  await checkViewport();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.leaflet-container')).toBeInViewport();
  await checkViewport();
  await page.getByRole('banner').getByRole('link').first().click();
  await expect(page.getByRole('contentinfo')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBeGreaterThan(390);
});
