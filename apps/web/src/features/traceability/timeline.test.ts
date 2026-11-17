import { describe, expect, it } from 'vitest';
import { dayLabel, dayNumber } from './timeline';

describe('Ngày trong câu chuyện lứa hoa', () => {
  it('đếm ngày lịch qua tháng, năm và ngày nhuận', () => {
    expect(dayNumber('2026-12-31', '2027-01-01')).toBe(2);
    expect(dayNumber('2028-02-28', '2028-03-01')).toBe(3);
    expect(dayNumber('2026-11-17', '2026-11-17')).toBe(1);
  });
  it('giữ ngày làm đất trước ngày bắt đầu thay vì ép thành ngày 1', () => {
    expect(dayLabel(dayNumber('2026-08-22', '2026-08-20'))).toBe('Trước ngày bắt đầu 2 ngày');
  });
});
