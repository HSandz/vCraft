import type { Home } from './api';

const SEASON_ORDER = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const prevMonth = (month: number) => ((month + 10) % 12) + 1;
const nextMonth = (month: number) => (month % 12) + 1;

/** Ô lớn và các ô đầu của trang chủ dành cho hoa đang nở: cây giống xếp sau, thứ tự còn lại giữ nguyên. */
export function bloomsFirst<T extends { form: string }>(products: readonly T[]): T[] {
  return [...products].sort(
    (a, b) => Number(a.form === 'seedling') - Number(b.form === 'seedling'),
  );
}

export interface SeasonRun {
  start: number;
  end: number;
}

/** Tách các tháng có hoa thành từng khoảng liên tục theo vòng mùa bắt đầu từ tháng 9. */
export function seasonRuns(months: number[]): SeasonRun[] {
  const active = new Set(months);
  const runs: SeasonRun[] = [];
  for (const start of SEASON_ORDER) {
    if (!active.has(start) || active.has(prevMonth(start))) continue;
    let end: number = start;
    while (active.has(nextMonth(end))) end = nextMonth(end);
    runs.push({ start, end });
  }
  return runs;
}

/** TK-31: một dòng mùa hoa cho trang sản phẩm, không dùng lưới 12 ô. */
export function formatProductSeason(months: number[], currentMonth: number): string {
  const active = new Set(months);
  const state = active.has(currentMonth) ? 'đang vào mùa' : 'ngoài mùa';
  if (months.length >= 12) return `quanh năm, ${state}`;
  const runs = seasonRuns(months).map(({ start, end }) =>
    start === end ? `tháng ${start}` : `tháng ${start} – tháng ${end}`,
  );
  if (!runs.length) return 'liên hệ nhà vườn';
  return `${runs.join(', ')}, ${state}`;
}

/** Loại hoa đang có trong tháng, theo thứ tự phân loại; bỏ nhóm gộp "Hoa khác". */
export function categoriesInSeason(calendar: Home['seasonCalendar'], month: number) {
  return calendar.filter((entry) => entry.slug !== 'hoa-khac' && entry.months.includes(month));
}
