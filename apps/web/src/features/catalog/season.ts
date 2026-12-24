import type { Category } from '../../lib/types';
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

export interface SeasonEntry {
  slug: string;
  name: string;
  productCount: number;
  range: string;
}

export interface SeasonColumn {
  id: 'peak' | 'ending' | 'coming';
  label: string;
  items: SeasonEntry[];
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

/** Nhãn gọn cho cột trang chủ: "Th.10–Th.3", "Th.4" hoặc "Quanh năm". */
export function formatSeasonShort(months: number[]): string {
  if (months.length >= 12) return 'Quanh năm';
  return seasonRuns(months)
    .map(({ start, end }) => (start === end ? `Th.${start}` : `Th.${start}–Th.${end}`))
    .join(', ');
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

/** TK-39: xếp loài đang có mùa theo đầu, giữa hoặc cuối vụ trong tháng được chọn. */
export function classifySeasons(
  calendar: Home['seasonCalendar'],
  categories: Category[],
  month: number,
): SeasonColumn[] {
  const previous = prevMonth(month);
  const next = nextMonth(month);
  const counts = new Map(categories.map((cat) => [cat.slug, cat.productCount ?? 0]));
  const peak: SeasonEntry[] = [];
  const ending: SeasonEntry[] = [];
  const coming: SeasonEntry[] = [];

  for (const entry of calendar) {
    if (entry.slug === 'hoa-khac' || !entry.months.includes(month)) continue;
    const item: SeasonEntry = {
      slug: entry.slug,
      name: entry.name,
      productCount: counts.get(entry.slug) ?? 0,
      range: formatSeasonShort(entry.months),
    };
    if (!entry.months.includes(next)) ending.push(item);
    else if (!entry.months.includes(previous)) coming.push(item);
    else peak.push(item);
  }

  return (
    [
      { id: 'peak', label: 'Đang rộ', items: peak },
      { id: 'coming', label: 'Bắt đầu vào mùa', items: coming },
      { id: 'ending', label: 'Cuối mùa', items: ending },
    ] as SeasonColumn[]
  ).filter((col) => col.items.length > 0);
}
