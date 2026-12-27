import { describe, expect, it } from 'vitest';
import {
  adminStatisticsPermissions,
  canAggregateWeekly,
  collapseSeriesToWeeks,
} from './admin-chart';
import type { RevenueSeries } from './charts/revenue-data';

describe('adminStatisticsPermissions (OPS-01)', () => {
  it('tách quyền mở liên kết theo đúng vai trò BQL', () => {
    expect(adminStatisticsPermissions('moderator')).toEqual({
      canViewArtisans: true,
      canViewOrders: false,
      canViewDisputes: false,
    });
    expect(adminStatisticsPermissions('coordinator')).toEqual({
      canViewArtisans: false,
      canViewOrders: true,
      canViewDisputes: true,
    });
    expect(adminStatisticsPermissions('finance_admin')).toEqual({
      canViewArtisans: false,
      canViewOrders: true,
      canViewDisputes: true,
    });
    expect(adminStatisticsPermissions('super_admin')).toEqual({
      canViewArtisans: true,
      canViewOrders: true,
      canViewDisputes: true,
    });
  });
});

describe('collapseSeriesToWeeks (OPS-11)', () => {
  const makeDaily = (days: number): RevenueSeries => ({
    grain: 'day',
    split: true,
    buckets: Array.from({ length: days }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0');
      return {
        key: `2026-12-${day}`,
        tick: `${day}/12`,
        name: `${day}/12/2026`,
        total: 100_000,
        wholesale: 60_000,
        retail: 30_000,
        tourism: 10_000,
        occasions: idx === 14 ? ['Rằm'] : [],
      };
    }),
  });

  it('không gộp chuỗi 7 ngày nhưng gộp chuỗi 30 ngày thành 5 cột tuần bảo toàn tổng doanh số', () => {
    const week = makeDaily(7);
    expect(canAggregateWeekly(week)).toBe(false);
    expect(collapseSeriesToWeeks(week)).toBe(week);

    const month = makeDaily(30);
    expect(canAggregateWeekly(month)).toBe(true);
    const collapsed = collapseSeriesToWeeks(month);
    expect(collapsed.grain).toBe('week');
    expect(collapsed.buckets).toHaveLength(5);
    expect(collapsed.buckets.reduce((s, b) => s + b.total, 0)).toBe(3_000_000);
    expect(collapsed.buckets.reduce((s, b) => s + b.wholesale, 0)).toBe(1_800_000);
    expect(collapsed.buckets.flatMap((b) => b.occasions)).toEqual(['Rằm']);
  });
});
