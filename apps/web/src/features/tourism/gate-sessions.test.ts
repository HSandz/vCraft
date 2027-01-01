import { describe, expect, it } from 'vitest';
import {
  buildGateSessions,
  classifySessionTiming,
  filterGateBookings,
  groupGateBookingsBySession,
  matchesGateStatus,
  resolveManageTab,
  resolveSelectedSession,
  sessionKeyOf,
  type ManagedBooking,
} from './gate-sessions';

function makeBooking(overrides: Partial<ManagedBooking> = {}): ManagedBooking {
  return {
    id: 'bk-1',
    code: 'TTV-2612-AA01',
    status: 'confirmed',
    guests: 2,
    totalVnd: '240000',
    experienceTitle: 'Chụp ảnh giữa vườn cúc họa mi',
    buyerName: 'Nguyễn Thu Hà',
    visitDate: '2026-12-26',
    startTime: '14:00',
    endTime: '16:00',
    checkedInAt: null,
    reportedAt: null,
    reportReason: null,
    reportResolution: null,
    reportNote: null,
    version: 1,
    ...overrides,
  };
}

describe('Phân buổi đón khách & lọc danh sách vé tại cổng vườn', () => {
  // 14:30 giờ Việt Nam ngày 26/12/2026 (07:30 UTC)
  const vnAfternoon = new Date('2026-12-26T07:30:00Z');

  it('không gộp hai khung cùng tên, loại vé hết giờ khỏi hàng chờ soát vé và thanh toán', () => {
    const expired = makeBooking({ slotId: 'a', status: 'pending_payment', holdExpired: true });
    const ended = makeBooking({ slotId: 'b', visitEnded: true });
    expect(buildGateSessions([expired, ended], vnAfternoon)).toHaveLength(2);
    expect(matchesGateStatus(expired, 'pending_payment')).toBe(false);
    expect(matchesGateStatus(ended, 'waiting')).toBe(false);
    for (const ticket of [expired, ended]) expect(matchesGateStatus(ticket, 'closed')).toBe(true);
  });

  it('phân loại đúng buổi đang diễn ra, sắp tới và đã qua theo giờ Việt Nam', () => {
    expect(classifySessionTiming('2026-12-26', '14:00', '16:00', vnAfternoon)).toBe('ongoing');
    expect(classifySessionTiming('2026-12-26', '16:00', '17:30', vnAfternoon)).toBe('upcoming');
    expect(classifySessionTiming('2026-12-27', '08:00', '10:00', vnAfternoon)).toBe('upcoming');
    expect(classifySessionTiming('2026-12-26', '08:00', '10:00', vnAfternoon)).toBe('past');
    expect(classifySessionTiming('2026-12-25', '15:00', '17:00', vnAfternoon)).toBe('past');
  });

  it('ưu tiên buổi đang diễn ra, sau đó buổi sắp tới gần nhất, rồi buổi đã qua mới nhất', () => {
    const pastOld = makeBooking({
      id: '1',
      visitDate: '2026-12-20',
      startTime: '09:00',
      endTime: '11:00',
    });
    const pastRecent = makeBooking({
      id: '2',
      visitDate: '2026-12-25',
      startTime: '15:00',
      endTime: '17:00',
    });
    const ongoing = makeBooking({
      id: '3',
      visitDate: '2026-12-26',
      startTime: '14:00',
      endTime: '16:00',
    });
    const upcomingFar = makeBooking({
      id: '4',
      visitDate: '2026-12-29',
      startTime: '08:00',
      endTime: '10:00',
    });
    const upcomingNear = makeBooking({
      id: '5',
      visitDate: '2026-12-26',
      startTime: '16:30',
      endTime: '18:00',
    });

    const sessions = buildGateSessions(
      [pastOld, upcomingFar, pastRecent, upcomingNear, ongoing],
      vnAfternoon,
    );

    expect(sessions.map((s) => `${s.visitDate} ${s.startTime} (${s.timing})`)).toEqual([
      '2026-12-26 14:00 (ongoing)',
      '2026-12-26 16:30 (upcoming)',
      '2026-12-29 08:00 (upcoming)',
      '2026-12-25 15:00 (past)',
      '2026-12-20 09:00 (past)',
    ]);

    expect(resolveSelectedSession(sessions, null)).toBe(sessionKeyOf(ongoing));
    expect(resolveSelectedSession(sessions, 'all')).toBe('all');
    expect(resolveSelectedSession(sessions, sessionKeyOf(pastRecent))).toBe(
      sessionKeyOf(pastRecent),
    );
  });

  it('trả về all nếu mọi buổi đều đã qua và chưa chọn buổi cụ thể', () => {
    const pastOnly = buildGateSessions(
      [makeBooking({ id: '1', visitDate: '2026-12-20', startTime: '09:00', endTime: '11:00' })],
      vnAfternoon,
    );
    expect(resolveSelectedSession(pastOnly, null)).toBe('all');
  });

  it('lọc đúng theo buổi, tên khách có/không dấu, mã vé và trạng thái máy chủ', () => {
    const b1 = makeBooking({
      id: '1',
      code: 'TTV-2612-AA01',
      buyerName: 'Đỗ Ngọc Bích',
      status: 'confirmed',
    });
    const b2 = makeBooking({
      id: '2',
      code: 'TTV-2612-BB02',
      buyerName: 'Nguyễn Thu Hà',
      status: 'checked_in',
      checkedInAt: '2026-12-26T07:10:00Z',
    });
    const b3 = makeBooking({
      id: '3',
      code: 'TTV-2612-CC03',
      buyerName: 'Trần Việt Anh',
      status: 'confirmed',
      reportedAt: '2026-12-26T07:20:00Z',
      reportReason: 'Không có người ra đón',
    });
    const otherSession = makeBooking({
      id: '4',
      code: 'TTV-2612-DD04',
      buyerName: 'Đỗ Ngọc Bích',
      visitDate: '2026-12-28',
    });

    const all = [b1, b2, b3, otherSession];
    const currentKey = sessionKeyOf(b1);

    expect(
      filterGateBookings(all, { sessionKey: currentKey, query: 'do ngoc bich', status: 'all' }).map(
        (b) => b.id,
      ),
    ).toEqual(['1']);

    expect(
      filterGateBookings(all, { sessionKey: 'all', query: 'ttv-2612-bb02', status: 'all' }).map(
        (b) => b.id,
      ),
    ).toEqual(['2']);

    // Vé bị khách báo không được xếp lẫn vào Chờ soát vé
    expect(
      filterGateBookings(all, { sessionKey: currentKey, query: '', status: 'waiting' }).map(
        (b) => b.id,
      ),
    ).toEqual(['1']);

    expect(
      filterGateBookings(all, { sessionKey: currentKey, query: '', status: 'reported' }).map(
        (b) => b.id,
      ),
    ).toEqual(['3']);
  });

  it('gom các vé cùng buổi để tên buổi và giờ chỉ đặt ở đầu nhóm', () => {
    const now = new Date('2026-12-26T08:00:00+07:00');
    const a1 = makeBooking({
      id: 'a1',
      guests: 2,
      visitDate: '2026-12-27',
      startTime: '09:00',
      endTime: '11:00',
    });
    const a2 = makeBooking({
      id: 'a2',
      guests: 3,
      visitDate: '2026-12-27',
      startTime: '09:00',
      endTime: '11:00',
    });
    const b1 = makeBooking({
      id: 'b1',
      guests: 1,
      visitDate: '2026-12-28',
      startTime: '14:00',
      endTime: '16:00',
    });

    const groups = groupGateBookingsBySession([a1, a2, b1], now);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.bookings.map((b) => b.id)).toEqual(['a1', 'a2']);
    expect(groups[0]!.totalGuests).toBe(5);
    expect(groups[1]!.bookings.map((b) => b.id)).toEqual(['b1']);
    expect(groups[1]!.totalGuests).toBe(1);
  });

  it('đọc tham số ?muc= đúng cho deep link', () => {
    expect(resolveManageTab(null)).toBe('soat-ve');
    expect(resolveManageTab('soat-ve')).toBe('soat-ve');
    expect(resolveManageTab('lich')).toBe('lich');
    expect(resolveManageTab('khac')).toBe('soat-ve');
  });
});
