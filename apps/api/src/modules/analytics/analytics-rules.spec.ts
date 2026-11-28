import { describe, expect, it } from 'vitest';
import {
  makeChannelBreakdown,
  medianNumber,
  periodWindow,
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
});
