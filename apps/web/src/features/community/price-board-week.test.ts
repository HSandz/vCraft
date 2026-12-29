import { describe, expect, it } from 'vitest';
import {
  currentPriceWeek,
  formatIsoWeekLabel,
  isRecentPriceWeek,
  parseIsoWeek,
} from './price-board-week';

describe('Định dạng tuần bảng giá hoa sỉ (PUB-03)', () => {
  it('định dạng đúng tuần cùng tháng theo chuẩn Việt Nam', () => {
    expect(formatIsoWeekLabel('2026-W52')).toBe('21–27/12/2026 · Tuần 52');
    expect(formatIsoWeekLabel('2026-W10')).toBe('02–08/03/2026 · Tuần 10');
  });

  it('định dạng đúng tuần giao tháng trong cùng năm', () => {
    expect(formatIsoWeekLabel('2026-W49')).toBe('30/11–06/12/2026 · Tuần 49');
    expect(formatIsoWeekLabel('2026-W14')).toBe('30/03–05/04/2026 · Tuần 14');
  });

  it('xử lý chính xác các tuần giao năm và năm có 53 tuần ISO', () => {
    expect(formatIsoWeekLabel('2026-W01')).toBe('29/12/2025–04/01/2026 · Tuần 1');
    expect(formatIsoWeekLabel('2026-W53')).toBe('28/12/2026–03/01/2027 · Tuần 53');
    expect(formatIsoWeekLabel('2025-W01')).toBe('30/12/2024–05/01/2025 · Tuần 1');
    // Năm 2025 chỉ có 52 tuần ISO, W53 không hợp lệ.
    expect(parseIsoWeek('2025-W53')).toBeNull();
    expect(formatIsoWeekLabel('2025-W53')).toBe('2025-W53');
  });

  it('giữ nguyên chuỗi dự phòng khi đầu vào không đúng định dạng ISO', () => {
    expect(formatIsoWeekLabel('')).toBe('');
    expect(formatIsoWeekLabel(null)).toBe('');
    expect(formatIsoWeekLabel('tuần này')).toBe('tuần này');
  });
});

it('chuyển tuần mới vào nửa đêm thứ Hai ở Tây Tựu, kể cả lúc giao năm ISO', () => {
  expect(currentPriceWeek(new Date('2026-12-31T17:00:00Z'))).toBe('2026-W53');
  expect(currentPriceWeek(new Date('2027-01-03T16:59:59Z'))).toBe('2026-W53');
  expect(currentPriceWeek(new Date('2027-01-03T17:00:00Z'))).toBe('2027-W01');
  expect(currentPriceWeek(new Date('2025-12-28T17:00:00Z'))).toBe('2026-W01');
});

it('trang chủ chỉ dùng giá tuần này và tuần liền trước theo ngày Việt Nam', () => {
  const lastMoment = new Date('2026-12-20T16:59:59Z'); // Chủ nhật 20/12 tại Việt Nam.
  expect(isRecentPriceWeek('2026-W51', lastMoment)).toBe(true);
  expect(isRecentPriceWeek('2026-W50', lastMoment)).toBe(true);
  expect(isRecentPriceWeek('2026-W50', new Date('2026-12-20T17:00:00Z'))).toBe(false);
  expect(isRecentPriceWeek(null)).toBe(false);
});
