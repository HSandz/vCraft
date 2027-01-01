import { describe, expect, it } from 'vitest';
import {
  dailyChannelGmv,
  makeChannelBreakdown,
  medianNumber,
  periodWindow,
  previousWindow,
  ratioBps,
  reconcileRevenue,
} from './analytics-rules.js';

describe('analytics rules', () => {
  it('reconciles wholesale, retail, and tourism ledgers exactly', () => {
    const wholesale = makeChannelBreakdown(4_750_000n, 250_000n);
    const retail = makeChannelBreakdown(950_000n, 50_000n);
    const tourism = makeChannelBreakdown(1_900_000n, 100_000n);
    const total = reconcileRevenue([wholesale, retail, tourism]);
    expect(total).toEqual({
      gmvVnd: '8000000',
      netEarningsVnd: '7600000',
      commissionVnd: '400000',
      reconciled: true,
    });
  });

  it('computes ratio bps, medians, and VN timezone windows cleanly', () => {
    expect(ratioBps(3, 4)).toBe(7500);
    expect(ratioBps(0, 0)).toBe(0);
    expect(medianNumber([15, 45, 30])).toBe(30);
    expect(medianNumber([10, 20, 30, 40])).toBe(25);
    expect(medianNumber([])).toBeNull();
    const w = periodWindow('7d', new Date('2026-10-10T10:00:00.000Z'));
    expect(w.days).toBe(7);
    expect(w.from.toISOString()).toBe('2026-10-03T17:00:00.000Z');
  });

  it.each([
    ['2026-12-31T16:59:59.999Z', '2025-12-31T17:00:00.000Z', 365, '2024-12-31T17:00:00.000Z'],
    ['2026-12-31T17:00:00.000Z', '2026-01-31T17:00:00.000Z', 335, '2025-01-31T17:00:00.000Z'],
    ['2024-02-29T05:00:00.000Z', '2023-02-28T17:00:00.000Z', 366, '2022-02-28T17:00:00.000Z'],
    ['2025-02-28T15:00:00.000Z', '2024-02-29T17:00:00.000Z', 365, '2023-02-28T17:00:00.000Z'],
  ])('đúng 12 tháng lịch tại %s, kỳ trước liền kề', (today, start, count, previousStart) => {
    const current = periodWindow('12m', new Date(today));
    expect(current.from.toISOString()).toBe(start);
    expect(current.days).toBe(count);
    expect(dailyChannelGmv(current, [])).toHaveLength(count);
    expect(new Set(dailyChannelGmv(current, []).map((d) => d.day.slice(0, 7))).size).toBe(12);
    const before = previousWindow(current);
    expect(before.from.toISOString()).toBe(previousStart);
    expect(before.to.getTime() + 1).toBe(current.from.getTime());
    expect(new Set(dailyChannelGmv(before, []).map((d) => d.day.slice(0, 7))).size).toBe(12);
  });

  it('builds an adjacent previous window of equal length and a gapless daily series', () => {
    const current = periodWindow('30d', new Date('2026-10-10T10:00:00.000Z'));
    const before = previousWindow(current);
    expect(before.to.getTime()).toBe(current.from.getTime() - 1);
    expect(before.to.getTime() - before.from.getTime()).toBe(
      current.to.getTime() - current.from.getTime(),
    );
    expect(before).toEqual({
      from: periodWindow('30d', before.to).from,
      to: periodWindow('30d', before.to).to,
    });
    const daily = dailyChannelGmv(current, [
      { createdAt: current.from, channel: 'retail', amountVnd: '5' },
      { createdAt: current.to, channel: 'retail', amountVnd: '7' },
    ]);
    expect(daily).toHaveLength(30);
    expect(daily[0]).toEqual({
      day: '2026-09-11',
      wholesaleVnd: '0',
      retailVnd: '5',
      tourismVnd: '0',
    });
    expect(daily.at(-1)).toMatchObject({ day: '2026-10-10', retailVnd: '7' });
  });
});
