import { describe, expect, it } from 'vitest';
import {
  formatLunarToday,
  lunarToSolar,
  occasionCountdownText,
  occasionsInDateRange,
  solarToLunar,
  timeOfDayGreeting,
  upcomingFlowerOccasion,
} from './lunar';

describe('lunar calendar conversion (TK-14)', () => {
  it('chính xác cho các ngày Tết Nguyên Đán đã biết (2024–2027)', () => {
    expect(solarToLunar(2024, 2, 10)).toMatchObject({
      day: 1,
      month: 1,
      year: 2024,
      isLeap: false,
    });
    expect(solarToLunar(2025, 1, 29)).toMatchObject({
      day: 1,
      month: 1,
      year: 2025,
      isLeap: false,
    });
    expect(solarToLunar(2026, 2, 17)).toMatchObject({
      day: 1,
      month: 1,
      year: 2026,
      isLeap: false,
    });
    expect(solarToLunar(2027, 2, 6)).toMatchObject({ day: 1, month: 1, year: 2027, isLeap: false });
  });

  it('chính xác cho các ngày Rằm tháng Giêng và Tết Trung Thu', () => {
    expect(solarToLunar(2025, 2, 12)).toMatchObject({
      day: 15,
      month: 1,
      year: 2025,
      dayLabel: 'Rằm',
      monthLabel: 'tháng Giêng',
    });
    expect(solarToLunar(2025, 10, 6)).toMatchObject({ day: 15, month: 8, year: 2025 });
    expect(solarToLunar(2026, 3, 3)).toMatchObject({ day: 15, month: 1, year: 2026 });
    expect(solarToLunar(2026, 9, 25)).toMatchObject({ day: 15, month: 8, year: 2026 });
  });

  it('xử lý đúng tháng nhuận âm lịch (2023, 2025, 2028)', () => {
    expect(solarToLunar(2023, 3, 22)).toMatchObject({
      day: 1,
      month: 2,
      year: 2023,
      isLeap: true,
      monthLabel: 'tháng Hai (nhuận)',
    });
    expect(solarToLunar(2025, 6, 25)).toMatchObject({
      day: 1,
      month: 6,
      year: 2025,
      isLeap: false,
    });
    expect(solarToLunar(2025, 7, 25)).toMatchObject({
      day: 1,
      month: 6,
      year: 2025,
      isLeap: true,
      monthLabel: 'tháng Sáu (nhuận)',
    });
    expect(solarToLunar(2028, 6, 23)).toMatchObject({
      day: 1,
      month: 5,
      year: 2028,
      isLeap: true,
    });
  });

  it('đổi ngược từ âm lịch về đúng ngày dương lịch', () => {
    expect(lunarToSolar(1, 1, 2026, false)).toEqual({ year: 2026, month: 2, day: 17 });
    expect(lunarToSolar(1, 6, 2025, true)).toEqual({ year: 2025, month: 7, day: 25 });
    expect(lunarToSolar(1, 6, 2025, false)).toEqual({ year: 2025, month: 6, day: 25 });
    expect(lunarToSolar(1, 3, 2025, true)).toBeNull();
  });

  it('tính dịp cao điểm hoa sắp tới và đếm ngược chính xác theo giờ Việt Nam', () => {
    // 02/12/2026 (23/10 âm): 09/12/2026 là Mùng 1 tháng Một (cách 7 ngày)
    const dec2 = new Date('2026-12-02T12:00:00+07:00');
    const info = formatLunarToday(dec2);
    expect(info.solarLabel).toBe('02/12/2026');
    expect(info.lunar.day).toBe(24);
    expect(info.lunar.month).toBe(10);

    const occasion = upcomingFlowerOccasion(dec2);
    expect(occasion).not.toBeNull();
    expect(occasion!.daysUntil).toBeGreaterThanOrEqual(0);
    expect(occasionCountdownText(occasion!)).toMatch(/^(Hôm nay là|Còn \d+ ngày đến)/);

    const mar1 = new Date('2026-03-01T09:00:00+07:00');
    const marOccasions = occasionsInDateRange('2026-03-01', '2026-03-10');
    expect(marOccasions.some((o) => o.shortLabel === 'Rằm Giêng')).toBe(true);
    expect(marOccasions.some((o) => o.shortLabel === '8/3')).toBe(true);
    expect(upcomingFlowerOccasion(mar1)?.shortLabel).toBe('Rằm Giêng');
  });

  it('trả lời chào theo giờ Việt Nam', () => {
    expect(timeOfDayGreeting(new Date('2026-12-02T07:00:00+07:00'), 'anh Lâm')).toBe(
      'Chào buổi sáng, anh Lâm',
    );
    expect(timeOfDayGreeting(new Date('2026-12-02T12:00:00+07:00'), 'anh Lâm')).toBe(
      'Chào buổi trưa, anh Lâm',
    );
    expect(timeOfDayGreeting(new Date('2026-12-02T15:00:00+07:00'), 'anh Lâm')).toBe(
      'Chào buổi chiều, anh Lâm',
    );
    expect(timeOfDayGreeting(new Date('2026-12-02T20:00:00+07:00'), 'anh Lâm')).toBe(
      'Chào buổi tối, anh Lâm',
    );
  });
});
