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
  const days = period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : 365;
  const startUtcMs =
    period === '12m'
      ? Date.UTC(year - 1, month, day, 0, 0, 0, 0) - VN_TZ_OFFSET_MS
      : Date.UTC(year, month, day - (days - 1), 0, 0, 0, 0) - VN_TZ_OFFSET_MS;
  const endUtcMs = Date.UTC(year, month, day + 1, 0, 0, 0, 0) - VN_TZ_OFFSET_MS - 1;
  return {
    period,
    from: new Date(startUtcMs),
    to: new Date(endUtcMs),
    days,
  };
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
