import { describe, expect, it } from 'vitest';
import { axisMoney, axisTicks, revenueSeries } from './revenue-data';

const report = (
  period: '7d' | '90d' | '12m',
  from: string,
  to: string,
  days: [string, string][],
) => ({
  period,
  from,
  to,
  finance: {
    dailyByChannel: days.map(([day, amount]) => ({
      day,
      wholesaleVnd: amount,
      retailVnd: '1000',
      tourismVnd: '0',
    })),
  } as never,
});

describe('chuỗi doanh số cho biểu đồ', () => {
  it('đủ mọi ngày của kỳ theo giờ Việt Nam, ngày trống bằng 0', () => {
    const series = revenueSeries(
      report('7d', '2026-12-15T17:00:00.000Z', '2026-12-22T16:59:59.999Z', [
        ['2026-12-18', '5000'],
      ]),
    );
    expect(series.buckets).toHaveLength(7);
    expect(series.buckets[0]!.name).toBe('16/12/2026');
    expect(series.buckets.map((b) => b.total)).toEqual([0, 0, 6000, 0, 0, 0, 0]);
  });

  it('kỳ 90 ngày gom theo tuần, tuần cuối đủ bảy ngày và không mất tiền', () => {
    const series = revenueSeries(
      report('90d', '2026-09-23T17:00:00.000Z', '2026-12-22T16:59:59.999Z', [
        ['2026-09-24', '2000'],
        ['2026-12-22', '3000'],
      ]),
    );
    expect(series.grain).toBe('week');
    expect(series.buckets).toHaveLength(13);
    expect(series.buckets.at(-1)!.name).toBe('16/12/2026 đến 22/12/2026');
    expect(series.buckets.reduce((sum, b) => sum + b.total, 0)).toBe(7000);
  });

  it('12 cột liên tiếp, cột hiện tại ghi ngày cuối và tổng khớp ngày ghi sổ', () => {
    const series = revenueSeries(
      report('12m', '2025-12-31T17:00:00.000Z', '2026-12-16T16:59:59.999Z', [
        ['2026-01-01', '1000'],
        ['2026-12-16', '3000'],
      ]),
    );
    expect(series.buckets).toHaveLength(12);
    expect(series.buckets[0]?.name).toBe('Tháng 1/2026');
    expect(series.buckets.at(-1)?.name).toBe('Tháng 12/2026 · đến 16/12');
    expect(series.buckets.reduce((n, b) => n + b.total, 0)).toBe(6000);
  });

  it('vạch trục tròn số và phủ hết giá trị lớn nhất', () => {
    expect(axisTicks(19_000_000)).toEqual([0, 5e6, 10e6, 15e6, 20e6]);
    expect(axisTicks(12_000_000)).toEqual([0, 5e6, 10e6, 15e6]);
    expect(axisTicks(0)).toEqual([0]);
  });

  it('nhãn trục tiền viết gọn', () => {
    expect([0, 500_000, 2_000_000, 1_500_000_000].map(axisMoney)).toEqual([
      '0',
      '500 k',
      '2 tr',
      '1,5 tỷ',
    ]);
  });
});
