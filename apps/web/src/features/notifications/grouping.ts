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
