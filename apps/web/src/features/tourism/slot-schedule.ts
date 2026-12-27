const DAY_MS = 86_400_000;
const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

export interface SlotLike {
  id: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  spotsLeft: number;
  maxGuests: number;
}

export interface SlotDay<T extends SlotLike = SlotLike> {
  date: string;
  weekday: string;
  shortDate: string;
  slots: T[];
  availableCount: number;
  totalSpotsLeft: number;
  isSoldOut: boolean;
}

export interface SlotWeek<T extends SlotLike = SlotLike> {
  weekStart: string;
  weekEnd: string;
  label: string;
  days: SlotDay<T>[];
  availableSlots: number;
  totalSlots: number;
}

function parseIsoDay(isoDate: string): Date {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
}

function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Thứ Hai đầu tuần (ISO, T2–CN) của một ngày `YYYY-MM-DD`. */
export function mondayOfWeek(isoDate: string): string {
  const date = parseIsoDay(isoDate);
  const dow = date.getUTCDay() || 7; // 1 = T2 .. 7 = CN
  return toIsoDay(new Date(date.getTime() - (dow - 1) * DAY_MS));
}

export function sundayOfWeek(mondayIso: string): string {
  const start = parseIsoDay(mondayIso);
  return toIsoDay(new Date(start.getTime() + 6 * DAY_MS));
}

export function weekdayShort(isoDate: string): string {
  return WEEKDAYS[parseIsoDay(isoDate).getUTCDay()] ?? 'T2';
}

export function dayMonthShort(isoDate: string): string {
  const d = parseIsoDay(isoDate);
  return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}`;
}

export function formatWeekRange(mondayIso: string, sundayIso: string): string {
  const s = parseIsoDay(mondayIso);
  const e = parseIsoDay(sundayIso);
  const sd = pad2(s.getUTCDate());
  const sm = pad2(s.getUTCMonth() + 1);
  const sy = s.getUTCFullYear();
  const ed = pad2(e.getUTCDate());
  const em = pad2(e.getUTCMonth() + 1);
  const ey = e.getUTCFullYear();

  if (sy !== ey) return `${sd}/${sm}–${ed}/${em}/${String(ey).slice(-2)}`;
  if (sm !== em) return `${sd}/${sm}–${ed}/${em}`;
  return `${sd}–${ed}/${em}`;
}

/**
 * Nhóm các khung giờ tham quan theo tuần (T2–CN) và ngày để khách chọn ngày theo tuần trước,
 * sau đó chọn khung giờ trong ngày mà không phải cuộn qua hàng chục hàng dọc (VISIT-01).
 */
export function buildSlotWeeks<T extends SlotLike>(slots: readonly T[]): SlotWeek<T>[] {
  if (!slots.length) return [];
  const sorted = [...slots].sort((a, b) => {
    const cmp = a.visitDate.localeCompare(b.visitDate);
    if (cmp !== 0) return cmp;
    return a.startTime.localeCompare(b.startTime);
  });

  const weekMap = new Map<string, Map<string, T[]>>();
  for (const slot of sorted) {
    const dayKey = slot.visitDate.slice(0, 10);
    const weekStart = mondayOfWeek(dayKey);
    let daysInWeek = weekMap.get(weekStart);
    if (!daysInWeek) {
      daysInWeek = new Map<string, T[]>();
      weekMap.set(weekStart, daysInWeek);
    }
    const daySlots = daysInWeek.get(dayKey) ?? [];
    daySlots.push(slot);
    daysInWeek.set(dayKey, daySlots);
  }

  const weeks: SlotWeek<T>[] = [];
  for (const [weekStart, daysInWeek] of weekMap) {
    const weekEnd = sundayOfWeek(weekStart);
    const days: SlotDay<T>[] = [];
    let availableSlots = 0;
    let totalSlots = 0;

    for (const [dayKey, daySlots] of daysInWeek) {
      const availableCount = daySlots.filter((s) => s.spotsLeft > 0).length;
      const totalSpotsLeft = daySlots.reduce((sum, s) => sum + Math.max(0, s.spotsLeft), 0);
      availableSlots += availableCount;
      totalSlots += daySlots.length;
      days.push({
        date: dayKey,
        weekday: weekdayShort(dayKey),
        shortDate: dayMonthShort(dayKey),
        slots: daySlots,
        availableCount,
        totalSpotsLeft,
        isSoldOut: availableCount === 0,
      });
    }

    weeks.push({
      weekStart,
      weekEnd,
      label: formatWeekRange(weekStart, weekEnd),
      days,
      availableSlots,
      totalSlots,
    });
  }

  return weeks;
}

/** Tìm tuần và ngày mặc định từ khung giờ đang chọn hoặc ngày đầu tiên còn chỗ. */
export function resolveSelectedDay<T extends SlotLike>(
  weeks: readonly SlotWeek<T>[],
  activeSlotId?: string | null,
): { weekStart: string; date: string } | null {
  if (!weeks.length) return null;
  if (activeSlotId) {
    for (const week of weeks) {
      for (const day of week.days) {
        if (day.slots.some((s) => s.id === activeSlotId)) {
          return { weekStart: week.weekStart, date: day.date };
        }
      }
    }
  }
  for (const week of weeks) {
    const openDay = week.days.find((d) => !d.isSoldOut);
    if (openDay) return { weekStart: week.weekStart, date: openDay.date };
  }
  const firstWeek = weeks[0]!;
  return { weekStart: firstWeek.weekStart, date: firstWeek.days[0]!.date };
}
