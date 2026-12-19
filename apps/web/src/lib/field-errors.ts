import { ApiError } from './api';

/** Lỗi theo trường như API trả về: khóa là tên trường (có thể lồng, ví dụ `lines.0.quantity`). */
export type FieldErrors = Record<string, string[]>;

/** Đổi `lines[0].quantity` về dạng `lines.0.quantity` mà backend dùng, để mọi nơi tra cùng một khóa. */
export function normalizeFieldKey(key: string): string {
  return key
    .replace(/\[(\w+)\]/g, '.$1')
    .replace(/^\.+|\.+$/g, '')
    .replace(/\.{2,}/g, '.');
}

/**
 * Lấy lỗi theo trường từ một lỗi bất kỳ. Chỉ `ApiError` có `fields` mới cho kết quả; khóa được chuẩn hóa,
 * thông báo rỗng bị bỏ. `alias` đổi khóa của API sang tên ô trên form (ví dụ `lineItems.1.title` → `title-1`)
 * và trả `undefined` nếu muốn giữ nguyên khóa.
 */
export function fieldErrorsFrom(
  error: unknown,
  alias?: (key: string) => string | undefined,
): FieldErrors {
  if (!(error instanceof ApiError) || !error.details.fields) return {};
  const result: FieldErrors = {};
  for (const [rawKey, list] of Object.entries(error.details.fields)) {
    const messages = (Array.isArray(list) ? list : [list]).filter(
      (message): message is string => typeof message === 'string' && message.trim().length > 0,
    );
    if (!messages.length) continue;
    const key = normalizeFieldKey(rawKey);
    const target = alias?.(key) ?? key;
    result[target] = [...(result[target] ?? []), ...messages];
  }
  return result;
}

/** Lỗi của các khóa con dưới `prefix` (`lines.2` → `{ quantity: [...] }`), dùng cho một dòng trong danh sách. */
export function nestedFieldErrors(errors: FieldErrors, prefix: string): FieldErrors {
  const start = `${prefix}.`;
  const result: FieldErrors = {};
  for (const [key, list] of Object.entries(errors)) {
    if (key.startsWith(start)) result[key.slice(start.length)] = list;
  }
  return result;
}

/** Khóa nhóm `lines.0.quantity` → `lines.0`, dùng gộp lỗi theo dòng. */
export function parentKey(key: string): string | undefined {
  const at = key.lastIndexOf('.');
  return at > 0 ? key.slice(0, at) : undefined;
}

export function withoutField(errors: FieldErrors, name: string): FieldErrors {
  if (!(name in errors)) return errors;
  const next = { ...errors };
  delete next[name];
  return next;
}

/** Thuộc tính trợ năng cho ô nhập: `aria-invalid` và `aria-describedby` nối tới gợi ý/lỗi do `Field` dựng. */
export function fieldAria(
  errors: FieldErrors | undefined,
  name: string,
  ids: { id: string; hint?: boolean },
): { 'aria-invalid': boolean; 'aria-describedby': string | undefined } {
  const invalid = Boolean(errors?.[name]?.length);
  return {
    'aria-invalid': invalid,
    'aria-describedby':
      [ids.hint && `${ids.id}-hint`, invalid && `${ids.id}-error`].filter(Boolean).join(' ') ||
      undefined,
  };
}

/**
 * Lỗi theo trường mà không ô nào trên form hiển thị (API đổi tên trường, form không có ô tương ứng): trả
 * về thông báo để hiện ở lỗi chung thay vì mất. `isShown` quyết định khóa nào đã có ô hiển thị.
 */
export function unmatchedFieldMessages(
  errors: FieldErrors,
  isShown: (key: string) => boolean,
): string[] {
  const messages: string[] = [];
  for (const [key, list] of Object.entries(errors)) {
    if (!isShown(key)) messages.push(...list);
  }
  return [...new Set(messages)];
}

/** Có ô nào trong `form` đang hiển thị lỗi cho khóa này không (ô có `name`/`data-field` và đã đánh dấu lỗi). */
export function isFieldShown(form: ParentNode, key: string): boolean {
  const selector = (attribute: string) => `[${attribute}="${key.replace(/["\\]/g, '\\$&')}"]`;
  const candidates = form.querySelectorAll<HTMLElement>(
    `${selector('name')}, ${selector('data-field')}`,
  );
  return Array.from(candidates).some(
    (element) =>
      element.getAttribute('aria-invalid') === 'true' ||
      element.hasAttribute('data-field') ||
      element.getAttribute('type') === 'hidden',
  );
}

/**
 * Thông báo chung cho nơi không có ô nhập để gắn lỗi (khung nhắn tin, nút thao tác nhanh): thông điệp của
 * API kèm lý do theo từng trường, để lỗi 422 không chỉ còn câu "Vui lòng kiểm tra dữ liệu đã nhập".
 */
export function errorSummary(error: Error): string {
  const reasons = [...new Set(Object.values(fieldErrorsFrom(error)).flat())];
  return reasons.length ? `${error.message} ${reasons.join(' ')}` : error.message;
}
