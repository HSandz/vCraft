import { describe, expect, it } from 'vitest';
import { shortRefundVnd } from './short-delivery.js';

describe('tiền hoàn phần giao thiếu', () => {
  it('tính theo tỷ lệ số chưa giao và làm tròn xuống tới đồng', () => {
    expect(shortRefundVnd(10_000_000n, 1000, 600)).toBe(4_000_000n);
    expect(shortRefundVnd(1_000n, 3, 2)).toBe(333n);
    expect(shortRefundVnd(1_000n, 3, 0)).toBe(1_000n);
  });

  it('giao đủ hoặc chưa ghi số giao thì không hoàn', () => {
    expect(shortRefundVnd(1_000n, 3, 3)).toBe(0n);
    expect(shortRefundVnd(1_000n, 3, null)).toBe(0n);
  });

  it('giữ chính xác với số tiền lớn', () => {
    expect(shortRefundVnd(9_007_199_254_740_993n, 2, 1)).toBe(4_503_599_627_370_496n);
  });
});
