import { expect, type Page } from '@playwright/test';

/**
 * Chọn một gợi ý trong ô combobox: gõ `typed` (có thể không dấu), rồi bấm gợi ý có tên `option`.
 * Ô nhìn thấy chứa chữ hiển thị; giá trị gửi API (id hoặc slug) nằm trong ô ẩn cùng `name`.
 */
export async function chooseSuggestion(page: Page, label: string, typed: string, option: string) {
  const box = page.getByRole('combobox', { name: label });
  await box.fill(typed);
  await page.getByRole('option', { name: option }).first().click();
  await expect(box).toHaveValue(new RegExp(`^${option}`));
}

/** Giá trị thật mà form sẽ gửi cho trường `name` (ô ẩn của combobox). */
export const sentValue = (page: Page, name: string) =>
  page.locator(`input[type="hidden"][name="${name}"]`);
