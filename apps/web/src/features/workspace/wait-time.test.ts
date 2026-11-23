import { describe, expect, it } from 'vitest';
import { formatOverdue, formatWaitTime } from './wait-time';

describe('formatWaitTime & formatOverdue', () => {
  it('định dạng thời gian chờ dưới 1 giờ, theo giờ và theo ngày', () => {
    const now = new Date('2026-11-23T12:00:00.000Z');
    expect(formatWaitTime('2026-11-23T11:30:00.000Z', now)).toBe('Chờ dưới 1 giờ');
    expect(formatWaitTime('2026-11-23T07:00:00.000Z', now)).toBe('Chờ 5 giờ');
    expect(formatWaitTime('2026-11-21T10:00:00.000Z', now)).toBe('Chờ 2 ngày');
    expect(formatWaitTime(null, now)).toBe('Đang chờ');
  });

  it('tính số ngày quá hạn theo ngày Việt Nam', () => {
    // 2026-11-23T18:00:00Z là 01:00 ngày 24/11/2026 tại Việt Nam (+7)
    const vnMorning = new Date('2026-11-23T18:00:00.000Z');
    expect(formatOverdue('2026-11-22', vnMorning)).toBe('Quá hạn 2 ngày');
    expect(formatOverdue('2026-11-24', vnMorning)).toBeNull();
  });
});
