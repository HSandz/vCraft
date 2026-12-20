import { expect, type Page } from '@playwright/test';

/**
 * Điều hướng không gian làm việc. Dưới 1000 px các mục phụ nằm trong bảng "Thêm" của thanh tab đáy
 * nên phải mở bảng trước; từ 1000 px là cột bên luôn hiện. Trả về vùng điều hướng để kiểm tra liên kết.
 */
export async function openWorkspaceNav(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
  if ((page.viewportSize()?.width ?? 1440) < 1000) {
    const close = nav.getByRole('button', { name: 'Đóng', exact: true });
    const more = nav.getByRole('button', { name: /^Thêm/ });
    if (!(await close.isVisible()) && (await more.count())) {
      await more.click();
      await expect(close).toBeVisible();
    }
    const sheet = nav.locator('[popover]');
    if (await sheet.count()) return sheet;
  }
  return nav;
}

/** Đóng bảng "Thêm" trên điện thoại để thao tác tiếp trên trang; không làm gì ở máy tính. */
export async function closeWorkspaceNav(page: Page) {
  if ((page.viewportSize()?.width ?? 1440) >= 1000) return;
  const close = page
    .getByRole('navigation', { name: 'Không gian làm việc' })
    .getByRole('button', { name: 'Đóng', exact: true });
  if (await close.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(close).toBeHidden();
  }
}
