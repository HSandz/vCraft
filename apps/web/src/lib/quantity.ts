import { unitName } from './format';

/**
 * Quy đổi bó ↔ cành theo số cành mỗi bó của sản phẩm (NT-TEC-03-3). Chỉ để hiển thị gợi ý cạnh ô số lượng;
 * dữ liệu lưu vẫn là số lượng và đơn vị người dùng chọn. Đơn vị khác (chậu, lẵng) hoặc sản phẩm chưa có
 * số cành mỗi bó thì không quy đổi (trả null).
 */
export function convertBundle(
  quantity: number,
  unit: string,
  bundleSize: number | null | undefined,
): { quantity: number; unit: 'canh' | 'bo' } | null {
  if (!bundleSize || bundleSize < 1 || !Number.isFinite(quantity) || quantity <= 0) return null;
  if (unit === 'bo') return { quantity: quantity * bundleSize, unit: 'canh' };
  if (unit === 'canh') return { quantity: quantity / bundleSize, unit: 'bo' };
  return null;
}

/** Câu hiển thị, ví dụ "300 bó ≈ 6.000 cành"; null khi không quy đổi được. Số bó lẻ làm tròn một chữ số thập phân. */
export function bundleHint(
  quantity: number,
  unit: string,
  bundleSize: number | null | undefined,
): string | null {
  const converted = convertBundle(quantity, unit, bundleSize);
  if (!converted) return null;
  const format = (value: number) =>
    new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value);
  return `${format(quantity)} ${unitName[unit]} ≈ ${format(converted.quantity)} ${unitName[converted.unit]}`;
}
