import { describe, expect, it } from 'vitest';
import type { TourBookingSummary } from './api';
import { bookingGroup, groupHistorySessions, partitionTourBookings } from './booking-priority';

function makeBooking(overrides: Partial<TourBookingSummary>): TourBookingSummary {
  return {
    id: overrides.id ?? 'id-1',
    code: overrides.code ?? 'TTV-2612-AAA1',
    experienceId: overrides.experienceId ?? 'exp-1',
    slotId: overrides.slotId ?? 'slot-1',
    artisanId: overrides.artisanId ?? 'art-1',
    guests: overrides.guests ?? 2,
    unitPriceVnd: '120000',
    discountVnd: '0',
    totalVnd: overrides.totalVnd ?? '240000',
    status: overrides.status ?? 'confirmed',
    visitDate: overrides.visitDate ?? '2026-12-27',
    startTime: overrides.startTime ?? '09:00',
    endTime: overrides.endTime ?? '11:00',
    experienceTitle: overrides.experienceTitle ?? 'Workshop cắm hoa ly',
    experienceType: 'workshop',
    farmName: overrides.farmName ?? 'Vườn ly Cô Thu',
    farmSlug: overrides.farmSlug ?? 'vuon-ly-co-thu',
    photo: null,
    createdAt: overrides.createdAt ?? '2026-12-26T08:00:00.000Z',
  };
}

describe('booking-priority (VISIT-02)', () => {
  const today = '2026-12-26';

  it('hết giờ trong ngày hoặc hết hạn giữ chỗ thì đưa vào lịch sử trước cả lượt quét nền', () => {
    const finished = { ...makeBooking({ visitDate: today }), visitEnded: true };
    const expired = { ...makeBooking({ status: 'pending_payment' }), holdExpired: true };
    expect(partitionTourBookings([finished, expired], today).counts).toMatchObject({
      pending: 0,
      upcoming: 0,
      past: 2,
    });
  });

  it('places pending payment and soonest upcoming bookings ahead of cancelled/past history', () => {
    const items = [
      makeBooking({
        id: 'c1',
        code: 'TTV-2612-C001',
        status: 'cancelled',
        visitDate: '2026-12-27',
      }),
      makeBooking({
        id: 'c2',
        code: 'TTV-2612-C002',
        status: 'cancelled',
        visitDate: '2026-12-27',
      }),
      makeBooking({
        id: 'u2',
        code: 'TTV-2612-U002',
        status: 'confirmed',
        visitDate: '2026-12-29',
      }),
      makeBooking({
        id: 'p1',
        code: 'TTV-2612-P001',
        status: 'pending_payment',
        visitDate: '2026-12-28',
      }),
      makeBooking({
        id: 'u1',
        code: 'TTV-2612-U001',
        status: 'confirmed',
        visitDate: '2026-12-26',
      }),
      makeBooking({
        id: 'past1',
        code: 'TTV-2611-OLD1',
        status: 'completed',
        visitDate: '2026-11-10',
      }),
    ];

    const result = partitionTourBookings(items, today);
    expect(result.priority.map((b) => b.code)).toEqual([
      'TTV-2612-P001',
      'TTV-2612-U001',
      'TTV-2612-U002',
    ]);
    expect(result.history.map((b) => b.code)).toEqual([
      'TTV-2612-C001',
      'TTV-2612-C002',
      'TTV-2611-OLD1',
    ]);
    expect(result.counts).toEqual({
      all: 6,
      upcoming: 2,
      pending: 1,
      past: 1,
      cancelled: 2,
    });
  });

  it('groups repeated history bookings for the same session while keeping every code accessible', () => {
    const items = [
      makeBooking({
        id: '1',
        code: 'TTV-2612-GLE3',
        status: 'cancelled',
        guests: 1,
        totalVnd: '260000',
        visitDate: '2026-12-27',
        startTime: '14:00',
        endTime: '16:30',
      }),
      makeBooking({
        id: '2',
        code: 'TTV-2612-UPK6',
        status: 'cancelled',
        guests: 1,
        totalVnd: '260000',
        visitDate: '2026-12-27',
        startTime: '14:00',
        endTime: '16:30',
      }),
      makeBooking({
        id: '3',
        code: 'TTV-2612-XYZ9',
        status: 'completed',
        guests: 2,
        totalVnd: '520000',
        visitDate: '2026-12-20',
        startTime: '09:00',
        endTime: '11:00',
      }),
    ];

    const groups = groupHistorySessions(items, today);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.items.map((b) => b.code)).toEqual(['TTV-2612-GLE3', 'TTV-2612-UPK6']);
    expect(groups[0]!.totalGuests).toBe(2);
    expect(groups[0]!.totalVnd).toBe('520000');
    expect(groups[1]!.items.map((b) => b.code)).toEqual(['TTV-2612-XYZ9']);
    expect(bookingGroup(items[2]!, today)).toBe('past');
  });
});
