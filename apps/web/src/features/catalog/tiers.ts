import type { WholesaleTier } from './api';

/**
 * Chuẩn hóa bảng giá sỉ theo bậc số lượng so với mức đặt sỉ tối thiểu (`minWholesaleQty`).
 * - Ẩn các bậc nhỏ hơn mức tối thiểu để không mâu thuẫn với ghi chú "Đặt sỉ tối thiểu ...".
 * - Nếu có bậc nằm dưới mức tối thiểu nhưng chưa có bậc đúng bằng mức tối thiểu, nâng bậc cao nhất
 *   dưới mức tối thiểu lên làm bậc đầu tiên ("từ {minWholesaleQty}") với đơn giá tương ứng.
 */
export function normalizeWholesaleTiers(
  tiers: readonly WholesaleTier[] | undefined | null,
  minWholesaleQty?: number | null,
): WholesaleTier[] {
  if (!tiers || tiers.length === 0) return [];
  const sorted = [...tiers]
    .filter((tier) => Number.isFinite(tier.minQty) && tier.minQty > 0 && tier.unitPrice > 0)
    .sort((a, b) => a.minQty - b.minQty);

  if (!sorted.length) return [];

  const minQty =
    minWholesaleQty && Number.isFinite(minWholesaleQty) && minWholesaleQty > 1
      ? Math.floor(minWholesaleQty)
      : null;

  if (!minQty) return sorted;

  const atOrAbove = sorted.filter((tier) => tier.minQty >= minQty);
  const hasExactMin = atOrAbove.some((tier) => tier.minQty === minQty);
  if (hasExactMin) return atOrAbove;

  const below = sorted.filter((tier) => tier.minQty < minQty);
  const highestBelow = below.at(-1);
  if (!highestBelow) return atOrAbove;

  return [{ minQty, unitPrice: highestBelow.unitPrice }, ...atOrAbove];
}
