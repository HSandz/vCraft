import type { Allocation } from '../orders/order.entities.js';

export const subtotal = (quantity: number, unitPrice: number) =>
  BigInt(quantity) * BigInt(unitPrice);

export const allocationSubtotal = (
  allocation: Pick<Allocation, 'quantity' | 'unitPrice' | 'valuationVnd'>,
) =>
  allocation.valuationVnd != null
    ? BigInt(allocation.valuationVnd)
    : subtotal(allocation.quantity, allocation.unitPrice);

export function halfUp(amount: bigint, numerator: bigint, denominator: bigint): bigint {
  if (amount < 0n || numerator < 0n || denominator <= 0n)
    throw new RangeError('Tỷ lệ tiền không hợp lệ.');
  return (2n * amount * numerator + denominator) / (2n * denominator);
}

export const byRate = (amount: bigint, bps: number) => halfUp(amount, BigInt(bps), 10_000n);

export function wholesaleMilestones(total: bigint, bps: number) {
  const rounded = byRate(total, bps);
  const deposit = total > 0n && rounded === 0n ? 1n : rounded;
  return { deposit, balance: total - deposit };
}

export function splitByWeight(amount: bigint, weights: readonly bigint[]): bigint[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0n);
  if (amount < 0n || amount > total || weights.some((weight) => weight < 0n))
    throw new RangeError('Phân bổ tiền không hợp lệ.');
  if (total === 0n) return weights.map(() => 0n);
  let prefix = 0n;
  let allocated = 0n;
  return weights.map((weight) => {
    prefix += weight;
    const next = halfUp(amount, prefix, total);
    const part = next - allocated;
    allocated = next;
    return part;
  });
}

export function settlement(gross: bigint, refund: bigint, commissionBps: number) {
  if (refund < 0n || refund > gross) throw new RangeError('Tiền hoàn vượt ký quỹ.');
  const commission = byRate(gross - refund, commissionBps);
  return { refund, commission, net: gross - refund - commission };
}
