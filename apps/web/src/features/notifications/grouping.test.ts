import { describe, expect, it } from 'vitest';
import { formatNotificationDayLabel, groupNotificationsByDay, vnCalendarDay } from './grouping';

describe('notifications day grouping', () => {
  it('vnCalendarDay tính đúng ranh giới ngày theo giờ Việt Nam (UTC+7)', () => {
    // 2026-11-20T18:00:00Z = 01:00 ngày 21/11/2026 tại Việt Nam
    expect(vnCalendarDay('2026-11-20T18:00:00Z')).toBe('2026-11-21');
    // 2026-11-20T16:30:00Z = 23:30 ngày 20/11/2026 tại Việt Nam
    expect(vnCalendarDay('2026-11-20T16:30:00Z')).toBe('2026-11-20');
  });

  it('formatNotificationDayLabel trả về Hôm nay, Hôm qua hoặc dd/MM', () => {
    const now = new Date('2026-11-21T08:00:00Z');
    expect(formatNotificationDayLabel('2026-11-21', now)).toBe('Hôm nay');
    expect(formatNotificationDayLabel('2026-11-20', now)).toBe('Hôm qua');
    expect(formatNotificationDayLabel('2026-11-05', now)).toBe('05/11');
  });

  it('groupNotificationsByDay giữ nguyên thứ tự và tách nhóm theo ngày', () => {
    const now = new Date('2026-11-21T08:00:00Z');
    const groups = groupNotificationsByDay(
      [
        { id: '1', createdAt: '2026-11-21T07:00:00Z' },
        { id: '2', createdAt: '2026-11-20T18:00:00Z' },
        { id: '3', createdAt: '2026-11-20T10:00:00Z' },
        { id: '4', createdAt: '2026-11-12T04:00:00Z' },
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.items.map((x) => x.id)])).toEqual([
      ['Hôm nay', ['1', '2']],
      ['Hôm qua', ['3']],
      ['12/11', ['4']],
    ]);
  });
});
