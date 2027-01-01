import type { TourBookingSummary } from './api';

export type BookingGroupKey = 'pending' | 'upcoming' | 'past' | 'cancelled';

export function bookingGroup(item: TourBookingSummary, today: string): BookingGroupKey {
  if (item.status === 'cancelled') return 'cancelled';
  if (item.holdExpired || item.visitEnded) return 'past';
  if (item.status === 'pending_payment') return 'pending';
  return item.status === 'confirmed' && item.visitDate >= today ? 'upcoming' : 'past';
}

function compareSessionAsc(a: TourBookingSummary, b: TourBookingSummary): number {
  const dateCmp = a.visitDate.localeCompare(b.visitDate);
  if (dateCmp !== 0) return dateCmp;
  const timeCmp = a.startTime.localeCompare(b.startTime);
  if (timeCmp !== 0) return timeCmp;
  return a.code.localeCompare(b.code);
}

function compareSessionDesc(a: TourBookingSummary, b: TourBookingSummary): number {
  const dateCmp = b.visitDate.localeCompare(a.visitDate);
  if (dateCmp !== 0) return dateCmp;
  const timeCmp = b.startTime.localeCompare(a.startTime);
  if (timeCmp !== 0) return timeCmp;
  return b.createdAt.localeCompare(a.createdAt);
}

export interface PartitionedBookings {
  /** Vé cần thanh toán (ưu tiên đầu) và vé sắp tới gần nhất để khách mở ngay tại cổng vườn. */
  priority: TourBookingSummary[];
  /** Các vé đã qua hoặc đã hủy. */
  history: TourBookingSummary[];
  counts: {
    all: number;
    upcoming: number;
    pending: number;
    past: number;
    cancelled: number;
  };
}

/**
 * Tách vé đang cần dùng (chờ thanh toán, sắp tới) khỏi lịch sử đã qua/đã hủy
 * để vé đã hủy không lấn át vé hợp lệ ở đầu danh sách (VISIT-02).
 */
export function partitionTourBookings(
  items: readonly TourBookingSummary[],
  today: string,
): PartitionedBookings {
  const pending: TourBookingSummary[] = [];
  const upcoming: TourBookingSummary[] = [];
  const past: TourBookingSummary[] = [];
  const cancelled: TourBookingSummary[] = [];

  for (const item of items) {
    const g = bookingGroup(item, today);
    if (g === 'pending') pending.push(item);
    else if (g === 'upcoming') upcoming.push(item);
    else if (g === 'past') past.push(item);
    else cancelled.push(item);
  }

  pending.sort(compareSessionAsc);
  upcoming.sort(compareSessionAsc);
  const history = [...past, ...cancelled].sort(compareSessionDesc);

  return {
    priority: [...pending, ...upcoming],
    history,
    counts: {
      all: items.length,
      upcoming: upcoming.length,
      pending: pending.length,
      past: past.length,
      cancelled: cancelled.length,
    },
  };
}

export interface BookingHistoryGroup {
  key: string;
  groupKey: BookingGroupKey;
  representative: TourBookingSummary;
  items: TourBookingSummary[];
  totalGuests: number;
  totalVnd: string;
}

/**
 * Gom các vé lịch sử cùng buổi (cùng trải nghiệm, vườn, ngày giờ và nhóm trạng thái)
 * nhưng luôn giữ đầy đủ từng mã vé trong `items` để khách mở được mọi mã (VISIT-02).
 */
export function groupHistorySessions(
  items: readonly TourBookingSummary[],
  today: string,
): BookingHistoryGroup[] {
  const map = new Map<string, BookingHistoryGroup>();
  const ordered: BookingHistoryGroup[] = [];

  for (const item of items) {
    const groupKey = bookingGroup(item, today);
    const key = [
      groupKey,
      item.experienceId,
      item.farmSlug,
      item.visitDate,
      item.startTime,
      item.endTime,
    ].join('|');
    const existing = map.get(key);
    if (existing) {
      existing.items.push(item);
      existing.totalGuests += item.guests;
      existing.totalVnd = (BigInt(existing.totalVnd) + BigInt(item.totalVnd || '0')).toString();
    } else {
      const created: BookingHistoryGroup = {
        key,
        groupKey,
        representative: item,
        items: [item],
        totalGuests: item.guests,
        totalVnd: item.totalVnd || '0',
      };
      map.set(key, created);
      ordered.push(created);
    }
  }

  return ordered;
}
