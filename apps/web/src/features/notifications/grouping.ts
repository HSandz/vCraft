export interface DayGroup<T> {
  key: string;
  label: string;
  items: T[];
}

/** Đổi thời điểm ISO sang chuỗi ngày YYYY-MM-DD theo múi giờ Asia/Ho_Chi_Minh (UTC+7). */
export function vnCalendarDay(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Nhãn nhóm ngày cho danh sách thông báo: Hôm nay / Hôm qua / dd/MM. */
export function formatNotificationDayLabel(dayKey: string, now: Date = new Date()): string {
  const todayKey = vnCalendarDay(now);
  if (dayKey === todayKey) return 'Hôm nay';
  const yesterdayKey = vnCalendarDay(new Date(now.getTime() - 86_400_000));
  if (dayKey === yesterdayKey) return 'Hôm qua';
  const [, month, day] = dayKey.split('-');
  return `${day}/${month}`;
}

/** Nhóm thông báo theo ngày tạo ở Việt Nam, giữ nguyên thứ tự nhận từ API. */
export function groupNotificationsByDay<T extends { createdAt: string }>(
  items: readonly T[],
  now: Date = new Date(),
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  const byKey = new Map<string, DayGroup<T>>();
  for (const item of items) {
    const key = vnCalendarDay(item.createdAt);
    let group = byKey.get(key);
    if (!group) {
      group = { key, label: formatNotificationDayLabel(key, now), items: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

// Chỉ lọc loại sự kiện, không suy diễn trạng thái hiện tại của đơn từ nội dung tin.
const reviewTypes = new Set([
  'request.received',
  'request.coordination',
  'bid.submitted',
  'bid.revision_requested',
  'plan.sent',
  'allocation.inspection',
  'reallocation.needs_buyer',
  'reallocation.receiver',
  'reallocation.source',
  'payment.review',
  'payment.retail_refund_pending',
  'payment.tour_refund_pending',
  'dispute.mediation',
  'dispute.opened',
  'retail_dispute.opened',
  'retail_dispute.contested',
  'complaint.created',
]);

export function reviewGroups<
  T extends {
    id: string;
    createdAt: string;
    type?: string;
    link: string | null;
    title: string;
    read: boolean;
  },
>(items: readonly T[]) {
  const groups = new Map<string, DayGroup<T>>();
  for (const item of items) {
    if (item.read || !reviewTypes.has(item.type ?? '')) continue;
    const link = item.link?.split(/[?#]/)[0];
    const key = link && /\/[\da-f-]{32,36}$/i.test(link) ? link : item.id;
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { key, label: item.title, items: [item] });
  }
  return Array.from(groups.values()).map((group) => ({
    ...group,
    label:
      group.items.length > 1
        ? `${group.label} · ${group.items.length} thông báo cùng hồ sơ`
        : formatNotificationDayLabel(vnCalendarDay(group.items[0]!.createdAt)),
  }));
}
