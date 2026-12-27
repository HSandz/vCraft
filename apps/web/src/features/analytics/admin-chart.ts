import { date } from '../../lib/format';
import { MODERATOR_ROLES, ORDER_ADMIN_ROLES, type Role } from '../auth/api';
import type { Bucket, RevenueSeries } from './charts/revenue-data';

export interface AdminStatisticsPermissions {
  canViewArtisans: boolean;
  canViewOrders: boolean;
  canViewDisputes: boolean;
}

/** Tách quyền xem số liệu tổng hợp khỏi quyền mở đường dẫn nghiệp vụ đích (OPS-01). */
export function adminStatisticsPermissions(role: Role | undefined): AdminStatisticsPermissions {
  return {
    canViewArtisans: Boolean(role && (MODERATOR_ROLES as readonly string[]).includes(role)),
    canViewOrders: Boolean(role && (ORDER_ADMIN_ROLES as readonly string[]).includes(role)),
    canViewDisputes: Boolean(role && (ORDER_ADMIN_ROLES as readonly string[]).includes(role)),
  };
}

/** Kiểm tra chuỗi ngày đủ dài để gộp theo tuần trên màn hình nhỏ (OPS-11). */
export function canAggregateWeekly(series: RevenueSeries): boolean {
  return series.grain === 'day' && series.buckets.length > 10;
}

/**
 * Gộp các cột theo ngày thành cụm 7 ngày (đếm lùi từ ngày cuối kỳ) để biểu đồ 30 ngày
 * trên màn hẹp 390 px có cột rộng, nhãn ngày và đơn vị tiền đọc rõ (OPS-11).
 */
export function collapseSeriesToWeeks(series: RevenueSeries): RevenueSeries {
  if (!canAggregateWeekly(series)) return series;
  const { buckets, split } = series;
  const groups: Bucket[][] = [];
  for (let i = buckets.length; i > 0; i -= 7) {
    groups.unshift(buckets.slice(Math.max(0, i - 7), i));
  }
  const weekly: Bucket[] = groups.map((group) => {
    const first = group[0]!;
    const last = group[group.length - 1]!;
    const occasions = [...new Set(group.flatMap((b) => b.occasions))];
    return {
      key: `${first.key}_${last.key}`,
      tick: first.key === last.key ? first.tick : `${first.tick}–${last.tick}`,
      name: first.key === last.key ? date(first.key) : `${date(first.key)} đến ${date(last.key)}`,
      total: group.reduce((s, b) => s + b.total, 0),
      wholesale: group.reduce((s, b) => s + b.wholesale, 0),
      retail: group.reduce((s, b) => s + b.retail, 0),
      tourism: group.reduce((s, b) => s + b.tourism, 0),
      occasions,
    };
  });
  return { grain: 'week', split, buckets: weekly };
}
