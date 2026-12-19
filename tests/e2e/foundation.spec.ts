import { test } from './fixtures';
import { expect } from '@playwright/test';

test('menu mobile: bàn phím, Escape và chuyển trang giữ focus native', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hoa');
  const opener = page.getByRole('button', { name: 'Menu' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Menu điều hướng' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Đóng menu' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await opener.click();
  await dialog.getByRole('link', { name: 'Tra cứu lô' }).click();
  await expect(page).toHaveURL('/tra-cuu');
  await expect(dialog).not.toBeVisible();
});

test('điều khiển lọc và xác thực dùng được bằng bàn phím', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hoa');
  const firstCard = page.locator('main article').first();
  await expect(firstCard).toBeInViewport();
  const filters = page.getByRole('button', { name: 'Lọc', exact: true });
  await filters.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Bộ lọc' });
  await expect(sheet).toBeVisible();
  const sort = sheet.getByLabel('Sắp xếp');
  await sort.focus();
  // Gõ chữ đầu tùy chọn đổi giá trị bằng bàn phím trên mọi nền tảng; mũi tên xuống chỉ đổi ngay ở một số bản Chromium,
  // bản khác mở danh sách chọn (đã gặp ở Chromium headless trên Linux).
  await page.keyboard.type('Giá t');
  await expect(page).toHaveURL(/sap-xep=price_asc/);
  await page.keyboard.press('Escape');
  await expect(sheet).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Lọc (1)', exact: true })).toBeFocused();
  const search = page.getByRole('searchbox', { name: 'Tìm hoa' });
  await search.fill('cúc');
  await search.press('Enter');
  await expect(page).toHaveURL(/tim=/);
  await page.getByRole('button', { name: 'Xóa từ khóa' }).press('Enter');
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();

  await page.goto('/ban-do');
  const onlyOpen = page.getByRole('switch', { name: 'Chỉ hiện vườn đang mở cửa' });
  await onlyOpen.press('Space');
  await expect(onlyOpen).toBeChecked();
  await expect(page).toHaveURL(/dang-mo=1/);

  await page.goto('/dang-nhap');
  const password = page.getByLabel('Mật khẩu', { exact: true });
  const reveal = page.getByRole('button', { name: 'Hiện mật khẩu' });
  await password.fill('ChuoiThu123');
  await expect(password).toHaveAttribute('type', 'password');
  await reveal.press('Space');
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('ChuoiThu123');
  await reveal.press('Space');
  await expect(password).toHaveAttribute('type', 'password');
});
