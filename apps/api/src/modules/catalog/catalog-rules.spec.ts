import { describe, expect, it } from 'vitest';
import { normalizeWholesaleTiers } from './catalog-rules.js';

describe('normalizeWholesaleTiers', () => {
  it('returns null when tiers are empty or absent', () => {
    expect(normalizeWholesaleTiers(undefined)).toBeNull();
    expect(normalizeWholesaleTiers(null)).toBeNull();
    expect(normalizeWholesaleTiers([])).toBeNull();
  });

  it('sorts tiers ascending by minQty and truncates decimals', () => {
    expect(
      normalizeWholesaleTiers([
        { minQty: 50.8, unitPrice: 8500.4 },
        { minQty: 20, unitPrice: 9200 },
      ]),
    ).toEqual([
      { minQty: 20, unitPrice: 9200 },
      { minQty: 50, unitPrice: 8500 },
    ]);
  });

  it('throws on duplicate minQty thresholds', () => {
    expect(() =>
      normalizeWholesaleTiers([
        { minQty: 20, unitPrice: 9200 },
        { minQty: 20, unitPrice: 9000 },
      ]),
    ).toThrow('DUPLICATE_TIER_QTY:20');
  });
});
