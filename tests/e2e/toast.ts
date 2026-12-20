import type { Locator, Page } from '@playwright/test';

/**
 * Thông báo nổi (Sonner, `apps/web/src/components/toaster.tsx`) chứa `text`. Kết quả sau thao tác hiện ở
 * đây thay cho dòng trạng thái tại chỗ; thẻ có `role="status"` (lỗi là `role="alert"`).
 */
export function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toaster]').getByText(text).first();
}
