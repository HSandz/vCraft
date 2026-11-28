import type { WholesaleTier } from './catalog.entities.js';

/** Kiểm tra và chuẩn hóa bảng giá sỉ theo bậc số lượng (FR-CAT-01). */
export function normalizeWholesaleTiers(
  tiers: readonly WholesaleTier[] | null | undefined,
): WholesaleTier[] | null {
  if (!tiers || tiers.length === 0) return null;
  const sorted = [...tiers]
    .map((tier) => ({
      minQty: Math.trunc(tier.minQty),
      unitPrice: Math.trunc(tier.unitPrice),
    }))
    .sort((a, b) => a.minQty - b.minQty);
  const seen = new Set<number>();
  for (const tier of sorted) {
    if (seen.has(tier.minQty)) {
      throw new Error(`DUPLICATE_TIER_QTY:${tier.minQty}`);
    }
    seen.add(tier.minQty);
  }
  return sorted;
}
