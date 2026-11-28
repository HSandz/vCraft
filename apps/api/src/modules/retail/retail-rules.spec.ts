import { describe, expect, it } from 'vitest';
import { settlement } from '../payments/money.js';
import { codAllowed } from './retail-rules.js';

describe('quy tắc thanh toán bán lẻ', () => {
  it('cho COD đến đúng 2 triệu nếu từng vườn đồng ý', () => {
    expect(codAllowed(2_000_000n, [true, true])).toBe(true);
    expect(codAllowed(2_000_001n, [true])).toBe(false);
    expect(codAllowed(100_000n, [true, false])).toBe(false);
  });

  it('làm tròn phí 5% theo số nguyên và giữ nguyên tổng giao dịch', () => {
    const result = settlement(120_010n, 1000n, 500);
    expect(result).toEqual({ refund: 1000n, commission: 5951n, net: 113059n });
    expect(result.refund + result.commission + result.net).toBe(120010n);
  });
});
