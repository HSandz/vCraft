import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Xác nhận thao tác không hoàn tác (QT-CH-06): hộp thoại phải mở với tiêu điểm ở "Quay lại" (hành động an toàn),
 * rồi mới bấm nút xác nhận có tên `label`. Thao tác phá hủy hỏi lý do ngay trong hộp thoại: điền qua `fill`.
 */
export async function confirmAction(
  page: Page,
  label: string,
  fill?: (dialog: Locator) => Promise<void>,
) {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Quay lại' })).toBeFocused();
  await fill?.(dialog);
  await dialog.getByRole('button', { name: label, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Mở một thao tác nằm trong menu "Thao tác khác" của trang. */
export async function chooseMenuAction(page: Page, label: string) {
  await page.getByRole('button', { name: 'Thao tác khác', exact: true }).click();
  await page.getByRole('button', { name: label, exact: true }).click();
}
