import type { FieldErrors } from '../../lib/field-errors';
import { ownFarmError } from './api';

export type DraftStep = 0 | 1 | 2;

export interface DraftVisibilityContext {
  step: DraftStep;
  scope: string;
  receiveMethod: string;
  extraCount: number;
  addressesLoading?: boolean;
}

const STEP_0_FIELDS = new Set([
  'categoryId',
  'title',
  'specification',
  'quantity',
  'unit',
  'desiredUnitPrice',
  'files',
]);

const STEP_1_FIELDS = new Set([
  'neededOn',
  'receiveMethod',
  'deliveryAddress',
  'deliveryTimeSlot',
  'scope',
  'targetArtisanSlug',
  'contactName',
  'contactPhone',
  'contactEmail',
  'bidDeadline',
]);

const EXTRA_LINE_FIELD = /^(category|title|quantity|unit|spec)-(\d+)$/;

/** Xác định bước biểu mẫu sở hữu trường lỗi của bản nháp; `null` nếu là lỗi ngoài hai bước nhập. */
export function stepForDraftField(key: string): 0 | 1 | null {
  if (STEP_0_FIELDS.has(key) || EXTRA_LINE_FIELD.test(key)) return 0;
  if (key === 'lineItems' || key.startsWith('lineItems.')) return 0;
  if (STEP_1_FIELDS.has(key)) return 1;
  return null;
}

/**
 * Chọn bước cần mở khi có lỗi trường (từ kiểm tra cục bộ hoặc API 422).
 * Nếu lỗi chỉ thuộc một bước thì chuyển thẳng tới bước đó; nếu cả hai bước cùng lỗi thì ưu tiên bước 0
 * khi đang ở bước 0/2, hoặc giữ bước 1 nếu người dùng đang sửa ở bước 1.
 */
export function targetStepForDraftErrors(
  errors: FieldErrors,
  currentStep: DraftStep,
): 0 | 1 | null {
  let hasStep0 = false;
  let hasStep1 = false;
  for (const [key, list] of Object.entries(errors)) {
    if (!list?.length) continue;
    const owner = stepForDraftField(key);
    if (owner === 0) hasStep0 = true;
    else if (owner === 1) hasStep1 = true;
  }
  if (hasStep0 && hasStep1) return currentStep === 1 ? 1 : 0;
  if (hasStep0) return 0;
  if (hasStep1) return 1;
  return null;
}

/**
 * Ô tương ứng của khóa lỗi có đang thực sự hiển thị trên bước hiện tại không.
 * Dùng thay cho việc chỉ kiểm tra DOM của `isFieldShown` vốn bỏ qua thuộc tính `hidden` của từng bước.
 */
export function isDraftFieldVisible(key: string, context: DraftVisibilityContext): boolean {
  if (key === 'referenceProductId') return true;
  if (context.step === 2) return false;
  if (context.step === 0) {
    if (STEP_0_FIELDS.has(key)) return true;
    const match = EXTRA_LINE_FIELD.exec(key);
    return Boolean(match && Number(match[2]) < context.extraCount);
  }
  if (key === 'deliveryAddress') {
    return context.receiveMethod !== 'pickup' && !context.addressesLoading;
  }
  if (key === 'targetArtisanSlug') {
    return context.scope === 'targeted';
  }
  return STEP_1_FIELDS.has(key);
}

/** Lấy danh sách thông báo lỗi của các trường không đang hiển thị trên bước hiện tại (loại trùng). */
export function hiddenDraftFieldMessages(
  errors: FieldErrors,
  context: DraftVisibilityContext,
): string[] {
  const messages: string[] = [];
  for (const [key, list] of Object.entries(errors)) {
    if (!list?.length || isDraftFieldVisible(key, context)) continue;
    for (const message of list) {
      const trimmed = message.trim();
      if (trimmed) messages.push(trimmed);
    }
  }
  return [...new Set(messages)];
}

/**
 * Dựng lỗi hiển thị trong `<Feedback>` của biểu mẫu nháp: luôn giữ thông điệp lỗi gốc (sau khi chuyển mã
 * `OWN_FARM`) và ghép thêm mọi thông báo lỗi trường đang bị ẩn (khác bước hoặc ô không dựng theo điều kiện)
 * để lỗi 422 không bao giờ bị nuốt.
 */
export function draftFeedbackError(
  rawError: Error | null,
  fields: FieldErrors,
  context: DraftVisibilityContext,
): Error | null {
  const base = ownFarmError(rawError);
  const hidden = hiddenDraftFieldMessages(fields, context);
  if (!base) {
    return hidden.length ? new Error(hidden.join(' ')) : null;
  }
  const missing = hidden.filter((message) => !base.message.includes(message));
  return missing.length ? new Error(`${base.message} ${missing.join(' ')}`) : base;
}

/** Tìm ô nhập lỗi đầu tiên đang thực sự hiển thị (bỏ qua bước có `hidden` và `<details>` đang đóng). */
export function findFirstVisibleInvalid(form: ParentNode | null): HTMLElement | null {
  if (!form) return null;
  const candidates = form.querySelectorAll<HTMLElement>('[aria-invalid="true"]');
  for (const element of candidates) {
    if (element.closest('[hidden]')) continue;
    if (element.closest('details:not([open])')) continue;
    return element;
  }
  return null;
}
