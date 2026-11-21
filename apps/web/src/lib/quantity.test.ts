import { describe, expect, it } from 'vitest';
import { bundleHint, convertBundle } from './quantity';

describe('quy đổi bó ↔ cành (NT-TEC-03-3)', () => {
  it('bó sang cành theo số cành mỗi bó', () => {
    expect(convertBundle(300, 'bo', 20)).toEqual({ quantity: 6000, unit: 'canh' });
    expect(bundleHint(300, 'bo', 20)).toBe('300 bó ≈ 6.000 cành');
    expect(bundleHint(12, 'bo', 10)).toBe('12 bó ≈ 120 cành');
  });
  it('cành sang bó, bó lẻ làm tròn một chữ số thập phân', () => {
    expect(convertBundle(6000, 'canh', 20)).toEqual({ quantity: 300, unit: 'bo' });
    expect(bundleHint(6000, 'canh', 20)).toBe('6.000 cành ≈ 300 bó');
    expect(bundleHint(250, 'canh', 20)).toBe('250 cành ≈ 12,5 bó');
  });
  it('không quy đổi khi thiếu số cành mỗi bó, số lượng không hợp lệ hoặc đơn vị khác', () => {
    expect(bundleHint(300, 'bo', null)).toBeNull();
    expect(bundleHint(300, 'bo', undefined)).toBeNull();
    expect(bundleHint(300, 'bo', 0)).toBeNull();
    expect(bundleHint(0, 'bo', 20)).toBeNull();
    expect(bundleHint(Number.NaN, 'bo', 20)).toBeNull();
    expect(bundleHint(5, 'chau', 20)).toBeNull();
    expect(bundleHint(5, 'lang', 20)).toBeNull();
  });
});
