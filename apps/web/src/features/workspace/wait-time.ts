import { vnDay } from '../../lib/format';

/** Tính nhãn thời gian đã chờ từ mốc ISO tới hiện tại (dùng trên tổng quan BQL). */
export function formatWaitTime(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return 'Đang chờ';
  const started = Date.parse(iso);
  if (Number.isNaN(started)) return 'Đang chờ';
  const diffMs = Math.max(0, now.getTime() - started);
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 1) return 'Chờ dưới 1 giờ';
  if (hours < 24) return `Chờ ${hours} giờ`;
  const days = Math.floor(hours / 24);
  return `Chờ ${days} ngày`;
}

function dayEpochMs(day: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Tính số ngày quá hạn của ngày cần giao (`YYYY-MM-DD`) theo giờ Việt Nam. */
export function formatOverdue(
  neededOn: string | null | undefined,
  now = new Date(),
): string | null {
  if (!neededOn) return null;
  const neededMs = dayEpochMs(neededOn);
  const todayMs = dayEpochMs(vnDay(now));
  if (neededMs === null || todayMs === null) return null;
  const diffDays = Math.round((todayMs - neededMs) / 86_400_000);
  return diffDays > 0 ? `Quá hạn ${diffDays} ngày` : null;
}
