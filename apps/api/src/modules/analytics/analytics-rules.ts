import { addDays, vnDate } from '../../common/dates.js';

export const ANALYTICS_PERIODS = ['7d', '30d', '90d', '12m'] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

const VN_TZ_OFFSET_MS = 7 * 60 * 60 * 1000;

export function parseAnalyticsPeriod(raw?: string): AnalyticsPeriod {
  if (!raw) return '30d';
  if ((ANALYTICS_PERIODS as readonly string[]).includes(raw)) {
    return raw as AnalyticsPeriod;
  }
  return '30d';
}

export function periodWindow(
  period: AnalyticsPeriod,
  now = new Date(),
): { period: AnalyticsPeriod; from: Date; to: Date; days: number } {
  const vnNow = new Date(now.getTime() + VN_TZ_OFFSET_MS);
  const year = vnNow.getUTCFullYear();
  const month = vnNow.getUTCMonth();
  const day = vnNow.getUTCDate();
  const count = period === '7d' ? 7 : period === '30d' ? 30 : 90;
  // Mốc đầu theo lịch Việt Nam. Cột cuối chỉ tính đến hết ngày đang xem.
  const startUtcMs =
    (period === '12m' ? Date.UTC(year, month - 11, 1) : Date.UTC(year, month, day - (count - 1))) -
    VN_TZ_OFFSET_MS;
  const endUtcMs = Date.UTC(year, month, day + 1) - VN_TZ_OFFSET_MS - 1;
  const days = (endUtcMs + 1 - startUtcMs) / 86_400_000;
  return {
    period,
    from: new Date(startUtcMs),
    to: new Date(endUtcMs),
    days,
  };
}

/** Kỳ liền trước gồm cùng số ngày hoặc 12 tháng lịch trọn vẹn ngay trước tháng đầu tiên. */
export function previousWindow(window: { from: Date; to: Date; period?: AnalyticsPeriod }): {
  from: Date;
  to: Date;
} {
  if (window.period === '12m') {
    const to = new Date(window.from.getTime() - 1);
    return { from: periodWindow('12m', to).from, to };
  }
  const length = window.to.getTime() - window.from.getTime() + 1;
  return {
    from: new Date(window.from.getTime() - length),
    to: new Date(window.from.getTime() - 1),
  };
}

export type RevenueChannel = 'wholesale' | 'retail' | 'tourism';

/** GMV từng kênh cho mỗi ngày lịch Việt Nam trong cửa sổ, kể cả ngày không có doanh thu. */
export function dailyChannelGmv(
  window: { from: Date; to: Date },
  rows: readonly { createdAt: Date; channel: RevenueChannel; amountVnd: string }[],
): { day: string; wholesaleVnd: string; retailVnd: string; tourismVnd: string }[] {
  const days = new Map<string, Record<RevenueChannel, bigint>>();
  const last = vnDate(window.to);
  for (let day = vnDate(window.from); day <= last; day = addDays(day, 1)) {
    days.set(day, { wholesale: 0n, retail: 0n, tourism: 0n });
  }
  for (const row of rows) {
    const total = days.get(vnDate(row.createdAt));
    if (total) total[row.channel] += BigInt(row.amountVnd);
  }
  return [...days].map(([day, total]) => ({
    day,
    wholesaleVnd: total.wholesale.toString(),
    retailVnd: total.retail.toString(),
    tourismVnd: total.tourism.toString(),
  }));
}

export function ratioBps(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator <= 0) return 0;
  return Math.round((numerator * 10_000) / denominator);
}

export function medianNumber(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]!);
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export interface ChannelRevenueBreakdown {
  gmvVnd: string;
  netEarningsVnd: string;
  commissionVnd: string;
}

export function makeChannelBreakdown(
  netVnd: bigint,
  commissionVnd: bigint,
): ChannelRevenueBreakdown {
  const gmvVnd = netVnd + commissionVnd;
  return {
    gmvVnd: gmvVnd.toString(),
    netEarningsVnd: netVnd.toString(),
    commissionVnd: commissionVnd.toString(),
  };
}

export function reconcileRevenue(
  channels: readonly ChannelRevenueBreakdown[],
): ChannelRevenueBreakdown & { reconciled: boolean } {
  let gmv = 0n;
  let net = 0n;
  let commission = 0n;
  for (const ch of channels) {
    gmv += BigInt(ch.gmvVnd);
    net += BigInt(ch.netEarningsVnd);
    commission += BigInt(ch.commissionVnd);
  }
  return {
    gmvVnd: gmv.toString(),
    netEarningsVnd: net.toString(),
    commissionVnd: commission.toString(),
    reconciled: gmv === net + commission,
  };
}
