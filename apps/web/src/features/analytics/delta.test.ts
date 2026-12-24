import { describe, expect, it } from 'vitest';
import { countChange, revenueChange } from './delta';

describe('so sánh với kỳ trước', () => {
  it('nói rõ tăng, giảm và không bao giờ ra Infinity', () => {
    expect(revenueChange('46820000', '39544000')).toEqual({ text: 'Tăng 18,4%', tone: 'up' });
    expect(revenueChange('50', '100')).toEqual({ text: 'Giảm 50%', tone: 'down' });
    expect(revenueChange('100', '100').text).toBe('Không đổi');
    expect(revenueChange('100', '0').text).toBe('Kỳ trước chưa có doanh số');
  });
  it('chênh lệch số đếm', () => {
    expect(countChange(18, 14)?.text).toBe('+4');
    expect(countChange(24, 30)?.text).toBe('−6');
    expect(countChange(3, 3)).toBeNull();
    expect(countChange(3, undefined)).toBeNull();
  });
});
