import type { ValueTransformer } from 'typeorm';

/** Quy tắc định giá đơn hàng (tiền đồng nguyên, KT-02, QT-BG-07, QĐ-14) và ánh xạ PostgreSQL bigint. */

export const MIN_UNIT_PRICE = 1;
export const MAX_UNIT_PRICE = 100_000_000;
export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 1_000_000;
export const PG_INT32_MIN = -2_147_483_648;
export const PG_INT32_MAX = 2_147_483_647;

export function assertSafeVnd(value: number, label = 'Số tiền'): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} phải là số nguyên an toàn trong JavaScript.`);
  }
  return value;
}

function assertNonNegativeInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} phải là số nguyên không âm.`);
  }
  return value;
}

export function lineTotal(quantity: number, unitPrice: number): number {
  assertNonNegativeInt(quantity, 'Số lượng');
  assertNonNegativeInt(unitPrice, 'Đơn giá');
  return assertSafeVnd(quantity * unitPrice, 'Thành tiền');
}

export function sumLineTotals(lines: readonly { quantity: number; unitPrice: number }[]): number {
  let sum = 0;
  for (const line of lines) {
    sum = assertSafeVnd(sum + lineTotal(line.quantity, line.unitPrice), 'Tổng giá trị đơn');
  }
  return sum;
}

export function averageUnitPrice(totalValue: number, totalQuantity: number): number {
  assertNonNegativeInt(totalValue, 'Tổng giá trị');
  assertNonNegativeInt(totalQuantity, 'Tổng số lượng');
  return totalQuantity > 0 ? Math.round(totalValue / totalQuantity) : 0;
}

export function reallocationDelta(
  quantity: number,
  sourceUnitPrice: number,
  receiverUnitPrice: number,
): number {
  assertNonNegativeInt(quantity, 'Số lượng điều phối lại');
  assertNonNegativeInt(sourceUnitPrice, 'Đơn giá nguồn');
  assertNonNegativeInt(receiverUnitPrice, 'Đơn giá nhận');
  return assertSafeVnd(quantity * (receiverUnitPrice - sourceUnitPrice), 'Chênh lệch giá trị đơn');
}

export function applyReallocationDelta(currentTotalValue: number, delta: number): number {
  assertSafeVnd(currentTotalValue, 'Tổng giá trị đơn hiện tại');
  assertSafeVnd(delta, 'Chênh lệch giá trị đơn');
  const next = assertSafeVnd(currentTotalValue + delta, 'Tổng giá trị đơn sau điều phối');
  if (next < 0) {
    throw new RangeError('Tổng giá trị đơn sau điều phối không được âm.');
  }
  return next;
}

/**
 * PostgreSQL `pg` trả cột `bigint` (OID 20) dạng chuỗi. Chuyển về `number` an toàn (tổng tối đa theo
 * QT-BG-07 và DTO hiện hành là 1.000.000 × 100.000.000 = 10^14, nhỏ hơn `Number.MAX_SAFE_INTEGER`) để
 * giữ nguyên hợp đồng JSON `number` và các phép cộng trừ trên entity.
 */
export const vndBigInt: ValueTransformer = {
  to: (value: number | null | undefined) => {
    if (value === null || value === undefined) return value;
    return String(assertSafeVnd(value, 'Giá trị tiền lưu CSDL'));
  },
  from: (value: string | number | null | undefined) => {
    if (value === null || value === undefined) return value;
    const parsed = typeof value === 'number' ? value : Number(value);
    return assertSafeVnd(parsed, 'Giá trị tiền đọc từ CSDL');
  },
};
