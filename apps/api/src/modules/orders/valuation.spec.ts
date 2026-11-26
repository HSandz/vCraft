import { describe, expect, it } from 'vitest';
import {
  MAX_QUANTITY,
  MAX_UNIT_PRICE,
  PG_INT32_MAX,
  PG_INT32_MIN,
  applyReallocationDelta,
  averageUnitPrice,
  lineTotal,
  reallocationDelta,
  sumLineTotals,
  vndBigInt,
} from './valuation.js';

describe('quy tắc định giá đơn hàng và cột bigint (KT-02, QT-BG-07)', () => {
  it('tính đúng ca 30.000 bó × 80.000 đồng = 2.400.000.000 đồng vượt ngưỡng integer 32 bit', () => {
    const total = lineTotal(30_000, 80_000);
    expect(total).toBe(2_400_000_000);
    expect(total).toBeGreaterThan(PG_INT32_MAX);
    expect(
      sumLineTotals([
        { quantity: 15_000, unitPrice: 80_000 },
        { quantity: 15_000, unitPrice: 80_000 },
      ]),
    ).toBe(2_400_000_000);
  });

  it('tính chính xác quanh ngưỡng integer 32 bit và mức tối đa nghiệp vụ', () => {
    expect(lineTotal(1, PG_INT32_MAX)).toBe(2_147_483_647);
    expect(lineTotal(2, 1_073_741_824)).toBe(2_147_483_648);
    expect(lineTotal(MAX_QUANTITY, MAX_UNIT_PRICE)).toBe(100_000_000_000_000);
    expect(Number.isSafeInteger(lineTotal(MAX_QUANTITY, MAX_UNIT_PRICE))).toBe(true);
    expect(averageUnitPrice(2_400_000_000, 30_000)).toBe(80_000);
    expect(averageUnitPrice(0, 0)).toBe(0);
  });

  it('tính chênh lệch điều phối lại cho cả dấu dương, 0 và dấu âm vượt ngưỡng 32 bit', () => {
    const up = reallocationDelta(30_000, 10_000, 90_000);
    expect(up).toBe(2_400_000_000);
    expect(up).toBeGreaterThan(PG_INT32_MAX);

    const down = reallocationDelta(30_000, 90_000, 10_000);
    expect(down).toBe(-2_400_000_000);
    expect(down).toBeLessThan(PG_INT32_MIN);

    expect(reallocationDelta(30_000, 80_000, 80_000)).toBe(0);

    const base = 2_100_000_000;
    const afterIncrease = applyReallocationDelta(base, 300_000_000);
    expect(afterIncrease).toBe(2_400_000_000);
    expect(applyReallocationDelta(afterIncrease, -300_000_000)).toBe(base);
  });

  it('bộ chuyển đổi vndBigInt đọc chuỗi từ PostgreSQL thành number an toàn và từ chối giá trị không hợp lệ', () => {
    expect(vndBigInt.to(2_400_000_000)).toBe('2400000000');
    expect(vndBigInt.to(-2_400_000_000)).toBe('-2400000000');
    expect(vndBigInt.to(null)).toBeNull();
    expect(vndBigInt.from('2400000000')).toBe(2_400_000_000);
    expect(vndBigInt.from('-2400000000')).toBe(-2_400_000_000);
    expect(vndBigInt.from(0)).toBe(0);
    expect(vndBigInt.from(null)).toBeNull();

    expect(() => vndBigInt.from('9007199254740992')).toThrow(RangeError);
    expect(() => vndBigInt.to(12.5)).toThrow(RangeError);
    expect(() => lineTotal(1, 1.5)).toThrow(RangeError);
    expect(() => applyReallocationDelta(100, -200)).toThrow(RangeError);
  });
});
