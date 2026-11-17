import { expect, test } from '@playwright/test';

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
