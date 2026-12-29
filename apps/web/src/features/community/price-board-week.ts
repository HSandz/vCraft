import { vnDay } from '../../lib/format';

const ISO_WEEK_RE = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/;
const DAY_MS = 86_400_000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export interface ParsedIsoWeek {
  year: number;
  week: number;
  start: Date;
  end: Date;
}

/** Giải mã chuỗi tuần ISO (`YYYY-Www`) sang ngày thứ Hai đầu tuần và Chủ nhật cuối tuần (UTC). */
export function parseIsoWeek(isoWeek: string): ParsedIsoWeek | null {
  const match = ISO_WEEK_RE.exec(isoWeek.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7; // 1 = Thứ 2 .. 7 = Chủ nhật
  const week1MondayMs = Date.UTC(year, 0, 4 - (jan4Dow - 1));
  const startMs = week1MondayMs + (week - 1) * 7 * DAY_MS;
  // Kiểm tra tuần 53 có thực sự thuộc năm ISO này (Thứ 5 của tuần phải nằm trong cùng năm).
  const thursday = new Date(startMs + 3 * DAY_MS);
  if (thursday.getUTCFullYear() !== year) return null;
  return {
    year,
    week,
    start: new Date(startMs),
    end: new Date(startMs + 6 * DAY_MS),
  };
}

/**
 * Định dạng nhãn tuần dễ đọc cho người dùng, giữ mã ISO làm giá trị kỹ thuật bên trong.
 * Ví dụ: `2026-W52` → `21–27/12/2026 · Tuần 52`, giao năm `2026-W01` → `29/12/2025–04/01/2026 · Tuần 1`.
 */
export function formatIsoWeekLabel(isoWeek: string | null | undefined): string {
  if (!isoWeek) return '';
  const parsed = parseIsoWeek(isoWeek);
  if (!parsed) return isoWeek;
  const { start, end, week } = parsed;
  const sd = pad2(start.getUTCDate());
  const sm = pad2(start.getUTCMonth() + 1);
  const sy = start.getUTCFullYear();
  const ed = pad2(end.getUTCDate());
  const em = pad2(end.getUTCMonth() + 1);
  const ey = end.getUTCFullYear();

  if (sy !== ey) {
    return `${sd}/${sm}/${sy}–${ed}/${em}/${ey} · Tuần ${week}`;
  }
  if (sm !== em) {
    return `${sd}/${sm}–${ed}/${em}/${ey} · Tuần ${week}`;
  }
  return `${sd}–${ed}/${em}/${ey} · Tuần ${week}`;
}

/** Bảng chưa có giá dùng tuần tại Tây Tựu. Năm ISO là năm của thứ Năm trong tuần. */
export function currentPriceWeek(now = new Date()) {
  const thursday = new Date(`${vnDay(now)}T00:00:00Z`);
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY_MS));
  return `${year}-W${pad2(week)}`;
}

/** Trang chủ chỉ nêu giá của tuần này hoặc tuần liền trước; bảng cũ hơn không còn đúng để tham khảo. */
export function isRecentPriceWeek(isoWeek: string | null | undefined, now = new Date()): boolean {
  const parsed = isoWeek ? parseIsoWeek(isoWeek) : null;
  if (!parsed) return false;
  const today = Date.parse(`${vnDay(now)}T00:00:00Z`);
  return today - parsed.end.getTime() <= 7 * DAY_MS;
}
