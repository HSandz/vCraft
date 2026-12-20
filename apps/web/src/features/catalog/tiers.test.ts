import { describe, expect, it } from 'vitest';
import { normalizeWholesaleTiers } from './tiers';

describe('normalizeWholesaleTiers', () => {
  it('ẩn các bậc thấp hơn mức đặt sỉ tối thiểu khi đã có bậc bằng mức tối thiểu', () => {
    const tiers = [
      { minQty: 20, unitPrice: 18_000 },
      { minQty: 100, unitPrice: 15_000 },
      { minQty: 300, unitPrice: 13_000 },
    ];
    expect(normalizeWholesaleTiers(tiers, 100)).toEqual([
      { minQty: 100, unitPrice: 15_000 },
      { minQty: 300, unitPrice: 13_000 },
    ]);
  });

  it('gộp các bậc thấp hơn thành bậc đầu tiên từ mức tối thiểu nếu chưa có bậc đúng bằng tối thiểu', () => {
    const tiers = [
      { minQty: 20, unitPrice: 18_000 },
      { minQty: 50, unitPrice: 16_000 },
      { minQty: 200, unitPrice: 13_500 },
    ];
    expect(normalizeWholesaleTiers(tiers, 100)).toEqual([
      { minQty: 100, unitPrice: 16_000 },
      { minQty: 200, unitPrice: 13_500 },
    ]);
  });

  it('vẫn giữ một bậc bắt đầu từ mức tối thiểu khi mọi bậc gốc đều nhỏ hơn mức tối thiểu', () => {
    const tiers = [
      { minQty: 20, unitPrice: 18_000 },
      { minQty: 50, unitPrice: 16_000 },
    ];
    expect(normalizeWholesaleTiers(tiers, 100)).toEqual([{ minQty: 100, unitPrice: 16_000 }]);
  });

  it('sắp xếp tăng dần và giữ nguyên mọi bậc khi không có mức tối thiểu', () => {
    const tiers = [
      { minQty: 200, unitPrice: 12_000 },
      { minQty: 50, unitPrice: 15_000 },
    ];
    expect(normalizeWholesaleTiers(tiers, null)).toEqual([
      { minQty: 50, unitPrice: 15_000 },
      { minQty: 200, unitPrice: 12_000 },
    ]);
  });

  it('trả về mảng rỗng khi không có bảng giá', () => {
    expect(normalizeWholesaleTiers(undefined, 100)).toEqual([]);
    expect(normalizeWholesaleTiers([], 100)).toEqual([]);
  });
});
