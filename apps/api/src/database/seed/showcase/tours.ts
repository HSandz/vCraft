import { TourismService, TOUR_EXPERIENCE_PHOTO } from '../../../modules/tourism/tourism.service.js';
import {
  TourBooking,
  TourExperience,
  TourSlot,
} from '../../../modules/tourism/tourism.entities.js';
import { TOURS, TOUR_CANCEL_REASONS, TOUR_REPORTS } from './content.js';
import type { Buyer, Farm, ShowcaseContext } from './context.js';
import { review } from './stories.js';
import { DAY, HOUR, MINUTE, later, type Story } from './timeline.js';

export type BookingEnd =
  | 'pending'
  | 'expired'
  | 'confirmed'
  | 'cancelled'
  | 'checked_in'
  | 'completed'
  | 'no_show'
  | 'reported'
  | 'refunded'
  | 'released';

export interface TourVisit {
  experience: TourExperience;
  farm: Farm;
  category: number;
  /** Ngày tham quan (YYYY-MM-DD). */
  date: string;
  hours: { startTime: string; endTime: string };
  maxGuests: number;
  openedAt: Date;
  bookings: { buyer: Buyer; guests: number; end: BookingEnd; after: number }[];
  /** Vườn hủy cả buổi, hoàn đủ tiền cho mọi vé. */
  cancelled?: boolean;
}

export const TOUR_HOURS = {
  photo_pass: { startTime: '06:30', endTime: '08:00' },
  self_cut: { startTime: '08:00', endTime: '10:00' },
  workshop: { startTime: '14:00', endTime: '16:30' },
  group_tour: { startTime: '09:00', endTime: '11:00' },
} as const;

export async function createTours(ctx: ShowcaseContext): Promise<void> {
  const tourism = ctx.app.get(TourismService);
  for (const seed of TOURS) {
    const farm =
      typeof seed.farm === 'string' ? ctx.farm(seed.farm) : ctx.farm(ctx.newFarmSlug(seed.farm));
    const created = await tourism.createExperience(farm.user, {
      title: seed.title,
      type: seed.type,
      description: seed.description,
      durationMinutes: seed.durationMinutes,
      pricePerGuestVnd: seed.price,
      groupDiscountMinGuests: seed.groupMin,
      groupDiscountBps: seed.groupBps,
      freeCancelHours: 24,
    });
    await ctx.images.replace(
      TOUR_EXPERIENCE_PHOTO,
      created.id,
      seed.photos.map((id) => ctx.images.byId(id)),
      'public',
    );
    if (seed.paused)
      ctx.scheduled.push({
        at: later(ctx.now, -30 * DAY),
        label: 'tạm dừng trải nghiệm hết mùa',
        run: async () => {
          const row = await ctx.manager.findOneByOrFail(TourExperience, { id: created.id });
          await tourism.updateExperience(farm.user, row.id, {
            title: row.title,
            type: row.type,
            description: row.description,
            durationMinutes: row.durationMinutes,
            pricePerGuestVnd: row.pricePerGuestVnd,
            freeCancelHours: row.freeCancelHours,
            status: 'paused',
            version: row.version,
          });
        },
      });
  }
}

/** Một buổi tham quan với nhiều vé; mỗi vé có một kết cục riêng. */
export async function* tourStory(ctx: ShowcaseContext, visit: TourVisit): Story {
  const { app, manager } = ctx;
  const tourism = app.get(TourismService);
  const owner = visit.farm.user;
  yield visit.openedAt;
  const slot = await tourism.createSlot(owner, visit.experience.id, {
    visitDate: visit.date,
    ...visit.hours,
    maxGuests: visit.maxGuests,
  });
  const starts = new Date(`${visit.date}T${visit.hours.startTime}:00+07:00`);
  const ends = new Date(`${visit.date}T${visit.hours.endTime}:00+07:00`);
  const held: { code: string; id: string; booking: TourVisit['bookings'][number] }[] = [];
  const version = async (id: string) =>
    (await manager.findOneByOrFail(TourBooking, { id })).version;
  for (const booking of [...visit.bookings].sort((a, b) => a.after - b.after)) {
    const at = later(visit.openedAt, booking.after);
    yield at;
    const made = await tourism.book(
      booking.buyer.user,
      slot.id,
      { guests: booking.guests, paymentMethod: ctx.onlineProvider() },
      '127.0.0.1',
    );
    const row = { code: made.booking.code, id: made.booking.id, booking };
    if (booking.end === 'pending') continue;
    if (booking.end === 'expired') {
      yield later(at, 16 * MINUTE);
      await tourism.sweep();
      continue;
    }
    yield later(at, 4 * MINUTE);
    await ctx.pay(booking.buyer.user, made.payment.id);
    if (booking.end === 'cancelled') {
      yield later(at, 90 * MINUTE);
      await tourism.cancel(booking.buyer.user, row.code, {
        version: await version(row.id),
        reason: ctx.pick(TOUR_CANCEL_REASONS),
      });
      continue;
    }
    held.push(row);
  }
  if (visit.cancelled) {
    yield later(starts, -15 * HOUR);
    const { version: slotVersion } = await manager.findOneByOrFail(TourSlot, { id: slot.id });
    await tourism.cancelSlot(owner, slot.id, {
      version: slotVersion,
      reason: 'Dự báo mưa to và gió giật, vườn không bảo đảm lối đi an toàn.',
    });
    return;
  }
  const arriving = held.filter(({ booking }) => ['checked_in', 'completed'].includes(booking.end));
  for (const [index, row] of arriving.entries()) {
    yield later(starts, (2 + index * 4) * MINUTE);
    const pass = await tourism.detail(row.booking.buyer.user, row.code);
    await tourism.checkIn(owner, row.code, { proof: pass.gateCode!.split('.')[1]! });
  }
  const reporting = held.filter(({ booking }) =>
    ['reported', 'refunded', 'released'].includes(booking.end),
  );
  for (const row of reporting) {
    const cases = TOUR_REPORTS.filter(
      ({ decision }) => decision === (row.booking.end === 'released' ? 'release' : 'refund'),
    );
    const report = ctx.pick(cases);
    yield later(starts, 35 * MINUTE);
    await tourism.report(row.booking.buyer.user, row.code, {
      version: await version(row.id),
      reason: report.reason,
    });
    if (row.booking.end === 'reported') continue;
    yield later(ends, 5 * HOUR);
    await tourism.resolveReport(ctx.operator('coordinator'), row.id, {
      decision: report.decision,
      note: report.note,
    });
  }
  yield later(ends, 5 * MINUTE);
  if (held.some(({ booking }) => booking.end === 'completed')) await tourism.sweep();
  if (held.some(({ booking }) => booking.end === 'no_show')) {
    yield later(ends, 26 * HOUR);
    await tourism.sweep();
  }
  for (const row of held)
    if (row.booking.end === 'completed' && ctx.chance(58))
      yield* review(ctx, {
        kind: 'tour',
        buyer: row.booking.buyer,
        farm: visit.farm,
        target: { tourBookingId: row.id },
        category: visit.category,
        after: later(ctx.clock.now(), (3 + ctx.random(40)) * HOUR),
      });
}
