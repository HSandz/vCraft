export interface HarvestedValidityLike {
  valid?: boolean;
  badInput?: boolean;
  rangeUnderflow?: boolean;
  rangeOverflow?: boolean;
  stepMismatch?: boolean;
}

/** Đổi trạng thái kiểm tra hợp lệ của ô `harvestedQty` thành thông báo tiếng Việt rõ ràng. */
export function harvestedValidityMessage(
  validity: HarvestedValidityLike,
  fallbackMessage = '',
): string | null {
  if (validity.valid) return null;
  if (validity.rangeUnderflow) return 'Sản lượng thu hoạch không được âm.';
  if (validity.rangeOverflow) return 'Sản lượng thực thu tối đa 10.000.000.';
  if (validity.stepMismatch || validity.badInput) {
    return 'Sản lượng thu hoạch thực tế phải là số nguyên.';
  }
  return fallbackMessage.trim() || 'Sản lượng thực thu không hợp lệ.';
}

/**
 * Quyết định có tự mở khối `<details>` thực thu hay không khi API trả lỗi:
 * mở khi có lỗi trường `harvestedQty`, hoặc khi API báo `BATCH_CAPACITY_BELOW_RESERVED`
 * và ô thực thu đang có giá trị (hoặc lô đã có thực thu trước đó).
 */
export function shouldRevealHarvestedDetails(input: {
  apiHarvestedErrors?: readonly string[] | null;
  apiErrorCode?: string | null;
  currentValue?: string | null;
  initialHarvestedQty?: number | null;
}): boolean {
  if (input.apiHarvestedErrors && input.apiHarvestedErrors.length > 0) return true;
  if (input.apiErrorCode === 'BATCH_CAPACITY_BELOW_RESERVED') {
    const hasCurrentValue = Boolean(input.currentValue?.trim());
    const hasInitialValue =
      input.initialHarvestedQty !== null && input.initialHarvestedQty !== undefined;
    return hasCurrentValue || hasInitialValue;
  }
  return false;
}
