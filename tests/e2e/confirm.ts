import { expect, type Page } from '@playwright/test';

/**
 * Xác nhận thao tác không hoàn tác (QT-CH-06): hộp thoại phải mở với tiêu điểm ở "Quay lại" (hành động an toàn),
 * rồi mới bấm nút xác nhận có tên `label`.
 */
export async function confirmAction(page: Page, label: string) {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Quay lại' })).toBeFocused();
  await dialog.getByRole('button', { name: label, exact: true }).click();
  await expect(dialog).toBeHidden();
}
