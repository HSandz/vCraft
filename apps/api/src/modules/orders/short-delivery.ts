import type { Allocation } from './order.entities.js';
import { itemTotal } from './delivery-items.js';
/**
 * Tiền hoàn cho số lượng không giao được khi BQL chốt giao thiếu: tính theo tỷ lệ trên giá trị phần hàng,
 * làm tròn xuống tới đồng (BigInt nên không mất chính xác).
 */
export function shortRefundVnd(
  gross: bigint,
  quantity: number,
  deliveredQty: number | null,
): bigint {
  if (deliveredQty === null || quantity <= 0 || deliveredQty >= quantity) return 0n;
  return (gross * BigInt(quantity - Math.max(0, deliveredQty))) / BigInt(quantity);
}

type Breakdown = Pick<
  Allocation,
  'quantity' | 'deliveredQty' | 'contractSnapshot' | 'deliveredItems'
>;

/** null dành cho đơn cũ giao thiếu chưa thể đối chiếu. Tuyệt đối không nội suy đơn giá bình quân. */
export function deliveryRefund(gross: bigint, part: Breakdown): bigint | null {
  const lines = part.contractSnapshot?.lines;
  if (!lines?.length || lines.length === 1)
    return shortRefundVnd(gross, part.quantity, part.deliveredQty);
  if (part.deliveredQty === null || part.deliveredQty === part.quantity) return 0n;
  if (!part.deliveredItems || itemTotal(part.deliveredItems) !== part.deliveredQty) return null;
  let value = 0n;
  const seen = new Set<string>();
  for (const item of part.deliveredItems) {
    const line = lines.find((l) => l.rfqLineItemId === item.refId);
    if (
      !line ||
      seen.has(item.refId) ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > line.quantity
    )
      return null;
    seen.add(item.refId);
    value += BigInt(line.unitPriceVnd) * BigInt(item.quantity);
  }
  return value > gross ? null : gross - value;
}
