import type { Category } from '../../lib/types';
import type { Home } from './api';

const SEASON_ORDER = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const prevMonth = (month: number) => ((month + 10) % 12) + 1;
const nextMonth = (month: number) => (month % 12) + 1;

export interface SeasonRun {
  start: number;
  end: number;
}

export interface SeasonEntry {
  slug: string;
  name: string;
  productCount: number;
  months: number[];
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

/**
 * TK-30: chia các loại hoa (trừ "hoa-khac") thành tối đa ba nhóm "Đang rộ", "Sắp hết mùa",
 * "Sắp vào mùa" cho tháng hiện tại; ẩn cột rỗng.
 */
export function classifySeasons(
  calendar: Home['seasonCalendar'],
  categories: Category[],
  month: number,
): SeasonColumn[] {
  const next = nextMonth(month);
  const counts = new Map(categories.map((cat) => [cat.slug, cat.productCount ?? 0]));
  const peak: SeasonEntry[] = [];
  const ending: SeasonEntry[] = [];
  const coming: SeasonEntry[] = [];

  for (const entry of calendar) {
    if (entry.slug === 'hoa-khac' || entry.months.length === 0) continue;
    const item: SeasonEntry = {
      slug: entry.slug,
      name: entry.name,
      productCount: counts.get(entry.slug) ?? 0,
      months: entry.months,
      range: formatSeasonShort(entry.months),
    };
    const inNow = entry.months.includes(month);
    const inNext = entry.months.includes(next);
    if (inNow && inNext) peak.push(item);
    else if (inNow) ending.push(item);
    else if (inNext) coming.push(item);
  }

  return (
    [
      { id: 'peak', label: 'Đang rộ', items: peak },
      { id: 'ending', label: 'Sắp hết mùa', items: ending },
      { id: 'coming', label: 'Sắp vào mùa', items: coming },
    ] as SeasonColumn[]
  ).filter((col) => col.items.length > 0);
}

/** Chọn một ảnh tĩnh `*-still` cạnh cột Đang rộ, tránh trùng ảnh nổi bật ngay phía dưới. */
export function pickSeasonStill(
  columns: SeasonColumn[],
  excludeSlug: string | undefined | null,
  hasStill: (name: string) => boolean,
): SeasonEntry | null {
  const pool = columns.flatMap((col) => col.items);
  return (
    pool.find((item) => item.slug !== excludeSlug && hasStill(`${item.slug}-still`)) ??
    pool.find((item) => hasStill(`${item.slug}-still`)) ??
    null
  );
}
