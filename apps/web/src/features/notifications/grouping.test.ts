import { describe, expect, it } from 'vitest';
import {
  reviewGroups,
  formatNotificationDayLabel,
  groupNotificationsByDay,
  vnCalendarDay,
} from './grouping';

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

it('lọc tin cần xem và gom đúng hồ sơ khi có nhiều thông báo', () => {
  const item = {
    id: 'a',
    createdAt: '2026-12-12T09:41:00Z',
    type: 'bid.submitted',
    link: '/yeu-cau-bao-gia/bee22b57-e204-402b-a829-ddde78d24831',
    title: 'Chào giá',
    read: false,
  };
  const groups = reviewGroups([
    item,
    { ...item, id: 'b', link: item.link + '#chao-gia' },
    { ...item, id: 'c', read: true },
    { ...item, id: 'd', type: 'payment.settled' },
    { ...item, id: 'e', link: null },
  ]);
  expect(groups.map((g) => g.items.map((row) => row.id))).toEqual([['a', 'b'], ['e']]);
});
