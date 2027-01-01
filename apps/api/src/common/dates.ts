/**
 * Quy ước ngày giờ (KT-09, SRS 1.4): thời điểm lưu ở UTC, nhưng "ngày hiện tại"
 * và "hết ngày" tính theo giờ Việt Nam (UTC+7, không có giờ mùa hè).
 */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function vnShift(date: Date): Date {
  return new Date(date.getTime() + VN_OFFSET_MS);
}

/** Ngày lịch (YYYY-MM-DD) tại Việt Nam của một thời điểm. */
export function vnDate(date: Date): string {
  return vnShift(date).toISOString().slice(0, 10);
}

/** Giờ địa phương HH:MM để so với khung giờ trên cùng một ngày lịch. */
export function vnTime(date: Date): string {
  return vnShift(date).toISOString().slice(11, 16);
}

/** Thời điểm cuối ngày 23:59:59.999 (giờ Việt Nam) của một ngày lịch. */
export function vnEndOfDay(day: string): Date {
  return new Date(Date.parse(`${day}T23:59:59.999Z`) - VN_OFFSET_MS);
}

export function addDays(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + amount * DAY_MS).toISOString().slice(0, 10);
}

/** Thứ trong tuần theo giờ Việt Nam: 0 = Chủ nhật … 6 = Thứ bảy. */
export function vnWeekday(date: Date): number {
  return vnShift(date).getUTCDay();
}

/** Số phút kể từ 00:00 giờ Việt Nam. */
export function vnMinutes(date: Date): number {
  const shifted = vnShift(date);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function toIso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}
