import type { FarmTourManageData } from './api';

export type ManagedBooking = FarmTourManageData['bookings'][number];
export type ManageTab = 'soat-ve' | 'lich';
export type GateTiming = 'ongoing' | 'upcoming' | 'past';
export type GateStatusFilter =
  'all' | 'waiting' | 'checked_in' | 'pending_payment' | 'reported' | 'closed';

export interface GateSession {
  key: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  experienceTitle: string;
  timing: GateTiming;
  bookings: ManagedBooking[];
  totalGuests: number;
  waitingBookings: number;
  waitingGuests: number;
  checkedInBookings: number;
  checkedInGuests: number;
  openReports: number;
}

const VN_OFFSET_MS = 7 * 3_600_000;

/** Ngày (YYYY-MM-DD) và giờ (HH:mm) hiện tại theo múi giờ Việt Nam (UTC+7). */
export function vnNowParts(now: Date = new Date()): { date: string; time: string } {
  const shifted = new Date(now.getTime() + VN_OFFSET_MS).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

export function sessionKeyOf(
  booking: Pick<
    ManagedBooking,
    'slotId' | 'visitDate' | 'startTime' | 'endTime' | 'experienceTitle'
  >,
): string {
  if (booking.slotId) return booking.slotId;
  return `${booking.visitDate.slice(0, 10)}|${booking.startTime}|${booking.endTime}|${booking.experienceTitle}`;
}

export function classifySessionTiming(
  visitDate: string,
  startTime: string,
  endTime: string,
  now: Date = new Date(),
): GateTiming {
  const current = vnNowParts(now);
  const day = visitDate.slice(0, 10);
  if (day > current.date) return 'upcoming';
  if (day < current.date) return 'past';
  if (current.time < startTime) return 'upcoming';
  if (current.time < endTime) return 'ongoing';
  return 'past';
}

export function isOpenReport(booking: Pick<ManagedBooking, 'reportedAt' | 'reportResolution'>) {
  return Boolean(booking.reportedAt && !booking.reportResolution);
}

/**
 * Gom vé theo mã khung. Dữ liệu cũ thiếu mã dùng ngày, giờ và tên trải nghiệm.
 * Ưu tiên xếp buổi đang diễn ra lên đầu, kế đến là buổi sắp tới gần nhất, rồi mới tới buổi đã qua.
 */
export function buildGateSessions(
  bookings: readonly ManagedBooking[],
  now: Date = new Date(),
): GateSession[] {
  const map = new Map<string, ManagedBooking[]>();
  for (const booking of bookings) {
    const key = sessionKeyOf(booking);
    const list = map.get(key);
    if (list) list.push(booking);
    else map.set(key, [booking]);
  }

  const sessions: GateSession[] = [];
  for (const [key, list] of map) {
    const first = list[0]!;
    const visitDate = first.visitDate.slice(0, 10);
    const timing = classifySessionTiming(visitDate, first.startTime, first.endTime, now);
    let totalGuests = 0;
    let waitingBookings = 0;
    let waitingGuests = 0;
    let checkedInBookings = 0;
    let checkedInGuests = 0;
    let openReports = 0;

    for (const b of list) {
      totalGuests += b.guests;
      if (isOpenReport(b)) {
        openReports += 1;
      } else if (b.status === 'confirmed' && !b.visitEnded) {
        waitingBookings += 1;
        waitingGuests += b.guests;
      } else if (b.status === 'checked_in' || b.status === 'completed') {
        checkedInBookings += 1;
        checkedInGuests += b.guests;
      }
    }

    sessions.push({
      key,
      visitDate,
      startTime: first.startTime,
      endTime: first.endTime,
      experienceTitle: first.experienceTitle,
      timing,
      bookings: list,
      totalGuests,
      waitingBookings,
      waitingGuests,
      checkedInBookings,
      checkedInGuests,
      openReports,
    });
  }

  const rank: Record<GateTiming, number> = { ongoing: 0, upcoming: 1, past: 2 };
  sessions.sort((a, b) => {
    const r = rank[a.timing] - rank[b.timing];
    if (r !== 0) return r;
    const stampA = `${a.visitDate} ${a.startTime}`;
    const stampB = `${b.visitDate} ${b.startTime}`;
    if (a.timing === 'past') {
      return (
        stampB.localeCompare(stampA) || a.experienceTitle.localeCompare(b.experienceTitle, 'vi')
      );
    }
    return stampA.localeCompare(stampB) || a.experienceTitle.localeCompare(b.experienceTitle, 'vi');
  });

  return sessions;
}

/**
 * Chọn buổi mặc định khi mở `/quan-ly/tham-quan`:
 * giữ tham số `?buoi=` nếu hợp lệ; nếu chưa chọn, ưu tiên buổi đang diễn ra hoặc sắp tới gần nhất,
 * còn nếu toàn bộ vé đã qua thì mở `all` để thấy danh sách gần đây.
 */
export function resolveSelectedSession(
  sessions: readonly GateSession[],
  requestedKey: string | null | undefined,
): string {
  if (requestedKey === 'all') return 'all';
  if (requestedKey && sessions.some((s) => s.key === requestedKey)) return requestedKey;
  const active = sessions.find((s) => s.timing === 'ongoing' || s.timing === 'upcoming');
  return active ? active.key : 'all';
}

export function resolveManageTab(raw: string | null | undefined): ManageTab {
  return raw === 'lich' ? 'lich' : 'soat-ve';
}

export function resolveGateStatusFilter(raw: string | null | undefined): GateStatusFilter {
  switch (raw) {
    case 'waiting':
    case 'checked_in':
    case 'pending_payment':
    case 'reported':
    case 'closed':
      return raw;
    default:
      return 'all';
  }
}

function foldVietnamese(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'D')
    .toLowerCase()
    .trim();
}

export function matchesGateStatus(booking: ManagedBooking, filter: GateStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'reported') return isOpenReport(booking);
  if (booking.holdExpired || (booking.status === 'confirmed' && booking.visitEnded))
    return filter === 'closed' && !isOpenReport(booking);
  if (filter === 'waiting') return booking.status === 'confirmed' && !isOpenReport(booking);
  if (filter === 'checked_in') {
    return booking.status === 'checked_in' || booking.status === 'completed';
  }
  if (filter === 'pending_payment') return booking.status === 'pending_payment';
  return booking.status === 'cancelled' || booking.status === 'no_show';
}

export function filterGateBookings(
  bookings: readonly ManagedBooking[],
  options: { sessionKey: string; query: string; status: GateStatusFilter },
): ManagedBooking[] {
  const foldedQuery = foldVietnamese(options.query);
  return bookings.filter((booking) => {
    if (options.sessionKey !== 'all' && sessionKeyOf(booking) !== options.sessionKey) {
      return false;
    }
    if (!matchesGateStatus(booking, options.status)) return false;
    if (!foldedQuery) return true;
    const haystack = foldVietnamese(
      `${booking.code} ${booking.buyerName} ${booking.experienceTitle}`,
    );
    return haystack.includes(foldedQuery);
  });
}

export const GATE_TIMING_LABELS: Record<GateTiming, string> = {
  ongoing: 'Đang diễn ra',
  upcoming: 'Sắp tới',
  past: 'Đã qua',
};

export interface GateSessionGroup {
  key: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  experienceTitle: string;
  timing: GateTiming;
  totalGuests: number;
  bookings: ManagedBooking[];
}

/**
 * Gom danh sách vé đã lọc theo từng buổi đón khách để tên trải nghiệm và khung giờ chỉ hiển thị
 * một lần ở đầu nhóm thay vì lặp lại trên từng hàng/thẻ vé (FARM-07).
 */
export function groupGateBookingsBySession(
  bookings: readonly ManagedBooking[],
  now: Date = new Date(),
): GateSessionGroup[] {
  const map = new Map<string, GateSessionGroup>();
  const groups: GateSessionGroup[] = [];
  for (const booking of bookings) {
    const key = sessionKeyOf(booking);
    const existing = map.get(key);
    if (existing) {
      existing.bookings.push(booking);
      existing.totalGuests += booking.guests;
    } else {
      const visitDate = booking.visitDate.slice(0, 10);
      const created: GateSessionGroup = {
        key,
        visitDate,
        startTime: booking.startTime,
        endTime: booking.endTime,
        experienceTitle: booking.experienceTitle,
        timing: classifySessionTiming(visitDate, booking.startTime, booking.endTime, now),
        totalGuests: booking.guests,
        bookings: [booking],
      };
      map.set(key, created);
      groups.push(created);
    }
  }
  return groups;
}
