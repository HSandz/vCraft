import { describe, expect, it } from 'vitest';
import { visitStatus } from './visit-status.js';

const week = (slot: { open: string; close: string } | null) =>
  Array.from({ length: 7 }, () => slot);
const base = {
  visitEnabled: true,
  visitSchedule: week({ open: '08:00', close: '17:00' }),
  visitPaused: false,
  visitPausedReason: null,
  visitReopenOn: null,
};

describe('trạng thái tham quan theo giờ Việt Nam (MAP-02)', () => {
  // 2026-11-14 là thứ Bảy. 03:00 UTC = 10:00 giờ Việt Nam; 11:00 UTC = 18:00 giờ Việt Nam.
  it('thứ Bảy 8:00–17:00: 10:00 đang mở, 18:00 đã đóng kèm giờ mở lại', () => {
    const saturday = [...week(null).slice(0, 6), { open: '08:00', close: '17:00' }];
    const profile = { ...base, visitSchedule: saturday };
    expect(visitStatus(profile, new Date('2026-11-14T03:00:00Z'))).toMatchObject({
      state: 'open',
      label: 'Đang mở cửa đón khách',
      todayHours: '08:00–17:00',
    });
    const evening = visitStatus(profile, new Date('2026-11-14T11:00:00Z'));
    expect(evening.state).toBe('closed');
    expect(evening.label).toContain('Đã đóng cửa — mở lại');
  });

  it('tạm ngưng thắng lịch mở cửa; không khai lịch hoặc không đón khách thì không đón', () => {
    const now = new Date('2026-11-14T03:00:00Z');
    expect(
      visitStatus({ ...base, visitPaused: true, visitReopenOn: '2026-11-20' }, now),
    ).toMatchObject({
      state: 'paused',
      label: 'Tạm ngưng đón khách — mở lại 20/11/2026',
      todayHours: null,
    });
    // Đúng ngày mở lại thì lịch thường có hiệu lực, không còn báo ngày đã qua.
    expect(
      visitStatus({ ...base, visitPaused: true, visitReopenOn: '2026-11-14' }, now).state,
    ).toBe('open');
    expect(visitStatus({ ...base, visitPaused: true, visitReopenOn: null }, now)).toMatchObject({
      state: 'paused',
      todayHours: null,
    });
    expect(visitStatus({ ...base, visitEnabled: false }, now).state).toBe('none');
    expect(visitStatus({ ...base, visitSchedule: week(null) }, now).state).toBe('none');
  });

  it('sát giờ biên: đúng giờ mở là mở, đúng giờ đóng là đóng', () => {
    expect(visitStatus(base, new Date('2026-11-14T01:00:00Z')).state).toBe('open'); // 08:00
    expect(visitStatus(base, new Date('2026-11-14T10:00:00Z')).state).toBe('closed'); // 17:00
  });
});
