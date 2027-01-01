import { randomBytes } from 'node:crypto';
import { IsNull, Not } from 'typeorm';
import { vnDate } from '../../common/dates.js';
import { halfUp } from '../payments/money.js';

export const TOUR_TYPES = ['photo_pass', 'self_cut', 'workshop', 'group_tour'] as const;
export type TourType = (typeof TOUR_TYPES)[number];

export const TOUR_EXPERIENCE_STATUSES = ['active', 'paused'] as const;
export type TourExperienceStatus = (typeof TOUR_EXPERIENCE_STATUSES)[number];

export const TOUR_SLOT_STATUSES = ['open', 'closed'] as const;
export type TourSlotStatus = (typeof TOUR_SLOT_STATUSES)[number];

export const TOUR_BOOKING_STATUSES = [
  'pending_payment',
  'confirmed',
  'checked_in',
  'completed',
  'cancelled',
  'no_show',
] as const;
export type TourBookingStatus = (typeof TOUR_BOOKING_STATUSES)[number];

export const tourBookingTransitions: Record<TourBookingStatus, readonly TourBookingStatus[]> = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

export const TOUR_HOLD_TTL_MS = 15 * 60_000;
export const TOUR_COMMISSION_BPS = 500;
/** Sau giờ kết thúc buổi, khách còn từng này giờ để báo vườn không đón trước khi vé bị tính không đến. */
export const NO_SHOW_GRACE_HOURS = 24;

export function calculateTourPrice(
  unitPriceVnd: bigint,
  guests: number,
  groupDiscountMinGuests: number | null,
  groupDiscountBps: number,
): { unitPriceVnd: bigint; grossVnd: bigint; discountVnd: bigint; totalVnd: bigint } {
  if (unitPriceVnd <= 0n) throw new RangeError('Đơn giá trải nghiệm phải lớn hơn 0.');
  if (!Number.isInteger(guests) || guests <= 0) throw new RangeError('Số khách phải lớn hơn 0.');
  if (groupDiscountBps < 0 || groupDiscountBps > 5000) {
    throw new RangeError('Tỷ lệ giảm giá nhóm không hợp lệ.');
  }
  const grossVnd = unitPriceVnd * BigInt(guests);
  const eligible =
    groupDiscountMinGuests !== null && guests >= groupDiscountMinGuests && groupDiscountBps > 0;
  const discountVnd = eligible ? halfUp(grossVnd, BigInt(groupDiscountBps), 10_000n) : 0n;
  const totalVnd = grossVnd - discountVnd;
  if (totalVnd <= 0n) throw new RangeError('Tổng tiền đặt lịch phải lớn hơn 0.');
  return { unitPriceVnd, grossVnd, discountVnd, totalVnd };
}

export function normalizeVisitDate(visitDate: string | Date): string {
  // pg đọc DATE thành nửa đêm theo múi giờ tiến trình. Giữ nguyên ngày lịch.
  if (visitDate instanceof Date)
    return [
      visitDate.getFullYear(),
      String(visitDate.getMonth() + 1).padStart(2, '0'),
      String(visitDate.getDate()).padStart(2, '0'),
    ].join('-');
  return String(visitDate).slice(0, 10);
}

/** Chuyển ngày lịch (YYYY-MM-DD) và giờ HH:MM sang mốc UTC theo múi giờ Asia/Ho_Chi_Minh (+07:00). */
export function vnSlotTimestamp(visitDate: string | Date, hhmm: string): Date {
  const day = normalizeVisitDate(visitDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(hhmm)) {
    throw new RangeError('Ngày hoặc khung giờ tham quan không hợp lệ.');
  }
  return new Date(`${day}T${hhmm}:00+07:00`);
}

export function fitsVisit(
  slot: { startTime: string; endTime: string },
  durationMinutes: number,
): boolean {
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  return minutes(slot.endTime) - minutes(slot.startTime) >= durationMinutes;
}

export function canFreeCancel(
  visitDate: string | Date,
  startTime: string,
  freeCancelHours: number,
  now: Date,
): boolean {
  const start = vnSlotTimestamp(visitDate, startTime);
  const deadline = new Date(start.getTime() - freeCancelHours * 3_600_000);
  return now.getTime() <= deadline.getTime();
}

export function hasSlotEnded(visitDate: string | Date, endTime: string, now: Date): boolean {
  const end = vnSlotTimestamp(visitDate, endTime);
  return now.getTime() >= end.getTime();
}

/** Quyền thanh toán có thể đã hết trước khi tác vụ nền trả chỗ. */
export function ticketWindow(
  booking: {
    status: string;
    paymentExpiresAt: Date;
    visitDate: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    freeCancelHours: number;
  },
  now: Date,
) {
  const visitEnded = hasSlotEnded(booking.visitDate, booking.endTime, now);
  const holdExpired =
    booking.status === 'pending_payment' &&
    (booking.paymentExpiresAt <= now || visitEnded || !fitsVisit(booking, booking.durationMinutes));
  const start = vnSlotTimestamp(booking.visitDate, booking.startTime).getTime();
  const end = vnSlotTimestamp(booking.visitDate, booking.endTime).getTime();
  const changes =
    booking.status === 'pending_payment' && !holdExpired
      ? [booking.paymentExpiresAt.getTime(), end]
      : booking.status === 'confirmed'
        ? [
            start - booking.freeCancelHours * 3_600_000 + 1,
            start,
            end,
            end + NO_SHOW_GRACE_HOURS * 3_600_000 + 1,
          ]
        : [];
  // Khoảng chờ do máy chủ tính, không phụ thuộc giờ trên thiết bị quét vé.
  const next = Math.min(...changes.filter((time) => time > now.getTime()));
  return {
    visitEnded,
    holdExpired,
    refreshAfterMs: Number.isFinite(next) ? next - now.getTime() : null,
  };
}

/** Mốc cuối để báo vườn không đón; qua mốc này vé chưa check-in mới thành `no_show`. */
export function noShowDeadline(visitDate: string | Date, endTime: string): Date {
  const end = vnSlotTimestamp(visitDate, endTime);
  return new Date(end.getTime() + NO_SHOW_GRACE_HOURS * 3_600_000);
}

/** Cửa sổ báo vườn không đón: từ giờ bắt đầu đến hết hạn ân hạn (tính cả mốc cuối). */
export function canReportNoHost(
  visitDate: string | Date,
  startTime: string,
  endTime: string,
  now: Date,
): boolean {
  return now >= vnSlotTimestamp(visitDate, startTime) && now <= noShowDeadline(visitDate, endTime);
}

/** Vé khách đã báo vườn không đón và chưa có phán quyết; dùng chung cho danh sách và bảng việc. */
export const openTourReports = () => ({
  reportedAt: Not(IsNull()),
  reportResolution: IsNull(),
  status: 'confirmed' as const,
});

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateTourBookingCode(now: Date): string {
  const yymm = vnDate(now).slice(2, 7).replace('-', '');
  const bytes = randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return `TTV-${yymm}-${suffix}`;
}
