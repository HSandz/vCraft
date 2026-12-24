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
