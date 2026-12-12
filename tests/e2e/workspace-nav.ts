import { expect, type Page } from '@playwright/test';

/**
 * Điều hướng không gian làm việc. Dưới 1000 px các liên kết nằm trong bảng "Chuyển mục" nên phải mở bảng trước;
 * từ 1000 px là cột bên luôn hiện. Trả về vùng điều hướng để kiểm tra liên kết.
 */
export async function openWorkspaceNav(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
  if ((page.viewportSize()?.width ?? 1440) < 1000) {
    const close = nav.getByRole('button', { name: 'Đóng', exact: true });
    if (!(await close.isVisible())) await nav.getByRole('button', { name: /^Chuyển mục/ }).click();
    await expect(close).toBeVisible();
  }
  return nav;
}

/** Đóng bảng "Chuyển mục" trên điện thoại để thao tác tiếp trên trang; không làm gì ở máy tính. */
export async function closeWorkspaceNav(page: Page) {
  if ((page.viewportSize()?.width ?? 1440) >= 1000) return;
  await page.keyboard.press('Escape');
  await expect(
    page
      .getByRole('navigation', { name: 'Không gian làm việc' })
      .getByRole('button', { name: 'Đóng', exact: true }),
  ).toBeHidden();
}
