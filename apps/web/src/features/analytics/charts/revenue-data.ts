import { date, vnDay } from '../../../lib/format';
import { occasionsInDateRange } from '../../../lib/lunar';
import type { AdminAnalyticsResponse, Period } from '../api';

export type Grain = 'day' | 'week' | 'month';

/** Thứ tự và màu của kênh cố định ở mọi biểu đồ và bảng. */
export const CHANNELS = [
  { key: 'wholesale', label: 'Đơn sỉ', color: 'var(--chart-1)' },
  { key: 'retail', label: 'Bán lẻ', color: 'var(--chart-2)' },
  { key: 'tourism', label: 'Tham quan', color: 'var(--chart-3)' },
] as const;
/** Khi máy chủ chưa tách theo kênh, biểu đồ chỉ có một chuỗi tổng. */
export const TOTAL_CHANNEL = [
  { key: 'total', label: 'Doanh số', color: 'var(--chart-1)' },
] as const;

export interface Bucket {
  key: string;
  /** Nhãn trục ngang. */
  tick: string;
  /** Khoảng thời gian đầy đủ cho chú giải và bảng. */
  name: string;
  total: number;
  wholesale: number;
  retail: number;
  tourism: number;
  /** Dịp hoa, lễ rơi trong khoảng. */
  occasions: string[];
}

export interface RevenueSeries {
  grain: Grain;
  split: boolean;
  buckets: Bucket[];
}

export const grainOf = (period: Period): Grain =>
  period === '90d' ? 'week' : period === '12m' ? 'month' : 'day';

export const grainLabel: Record<Grain, string> = {
  day: 'theo ngày',
  week: 'theo tuần',
  month: 'theo tháng',
};

const DAY_MS = 86_400_000;
const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

function daysBetween(from: string, to: string) {
  const days: string[] = [];
  const end = Date.parse(to);
  for (let at = Date.parse(from); at <= end && days.length < 400; at += DAY_MS)
    days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}

/** Gom doanh số từng ngày thành cột theo ngày (7, 30 ngày), tuần (90 ngày) hoặc tháng (12 tháng). */
export function revenueSeries(
  data: Pick<AdminAnalyticsResponse, 'period' | 'from' | 'to'> & {
    finance: Pick<
      NonNullable<AdminAnalyticsResponse['finance']>,
      'dailySeries' | 'dailyByChannel'
    > | null;
  },
): RevenueSeries {
  const grain = grainOf(data.period);
  const split = Boolean(data.finance?.dailyByChannel);
  const values = new Map<string, [number, number, number, number]>();
  for (const row of data.finance?.dailyByChannel ?? []) {
    const parts = [
      Number(row.wholesaleVnd),
      Number(row.retailVnd),
      Number(row.tourismVnd),
    ] as const;
    values.set(row.day, [parts[0] + parts[1] + parts[2], ...parts]);
  }
  if (!split)
    for (const row of data.finance?.dailySeries ?? [])
      values.set(row.day, [Number(row.gmvVnd), 0, 0, 0]);

  const days = daysBetween(vnDay(data.from), vnDay(data.to));
  if (!days.length) return { grain, split, buckets: [] };
  const occasions = occasionsInDateRange(days[0]!, days[days.length - 1]!);
  const groups: { key: string; days: string[] }[] = [];
  days.forEach((day, index) => {
    const key =
      grain === 'month'
        ? day.slice(0, 7)
        : grain === 'week'
          ? // Tuần đếm lùi từ ngày cuối kỳ để cột gần nhất luôn đủ bảy ngày.
            String(Math.floor((days.length - 1 - index) / 7))
          : day;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.days.push(day);
    else groups.push({ key, days: [day] });
  });

  const buckets = groups.map(({ key, days: group }): Bucket => {
    const first = group[0]!;
    const last = group[group.length - 1]!;
    const sum = [0, 0, 0, 0];
    for (const day of group) values.get(day)?.forEach((value, i) => (sum[i]! += value));
    return {
      key,
      tick: grain === 'month' ? `${Number(key.slice(5, 7))}/${key.slice(2, 4)}` : shortDay(first),
      name:
        grain === 'month'
          ? `Tháng ${Number(key.slice(5, 7))}/${key.slice(0, 4)}${last === days.at(-1) ? ` · đến ${shortDay(last)}` : ''}`
          : grain === 'week' && first !== last
            ? `${date(first)} đến ${date(last)}`
            : date(first),
      total: sum[0]!,
      wholesale: sum[1]!,
      retail: sum[2]!,
      tourism: sum[3]!,
      occasions: occasions.filter((o) => group.includes(o.isoDate)).map((o) => o.name),
    };
  });
  return { grain, split, buckets };
}

const compact = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
/** Nhãn trục tiền viết gọn: 500 k, 2 tr, 1,5 tỷ. */
export const axisMoney = (value: number) =>
  value >= 1e9
    ? `${compact(value / 1e9)} tỷ`
    : value >= 1e6
      ? `${compact(value / 1e6)} tr`
      : value >= 1e3
        ? `${compact(value / 1e3)} k`
        : String(value);

/** Vạch trục tung tròn số: bước 1, 2 hoặc 5 lần lũy thừa 10, tối đa bốn khoảng. */
export function axisTicks(max: number) {
  if (max <= 0) return [0];
  const rough = max / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * unit).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
