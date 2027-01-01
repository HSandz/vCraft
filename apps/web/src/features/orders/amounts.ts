import { unitName } from '../../lib/format';
import type { Allocation } from './api';

export const itemCount = (part: Allocation, refId: string) =>
  part.deliveredItems?.find((item) => item.refId === refId)?.quantity ??
  (part.deliveredQty === part.quantity
    ? part.contractSnapshot?.lines?.find((l) => l.rfqLineItemId === refId)?.quantity
    : undefined) ??
  (part.deliveredQty && !part.deliveredItems ? null : 0);

export function quantityLabel(
  parts: Allocation[],
  unit: string,
  field: 'ordered' | 'delivered' | 'missing' = 'ordered',
) {
  const amounts = new Map<string, number>();
  const append = (key: string, n: number) => amounts.set(key, (amounts.get(key) ?? 0) + n);
  for (const part of parts) {
    const lines = part.contractSnapshot?.lines;
    const cancelled = ['cancelled', 'reallocated'].includes(part.status);
    if (lines?.length) {
      for (const line of lines) {
        const delivered = itemCount(part, line.rfqLineItemId);
        if (delivered == null && field !== 'ordered') return 'Chờ đối chiếu từng dòng';
        const n =
          field === 'missing'
            ? cancelled || part.shortfallReason
              ? line.quantity - (delivered ?? 0)
              : 0
            : field === 'ordered'
              ? line.quantity
              : (delivered ?? 0);
        append(line.unit, n);
      }
    } else {
      const n =
        field === 'missing'
          ? cancelled || part.shortfallReason
            ? part.quantity - (part.deliveredQty ?? 0)
            : 0
          : field === 'ordered'
            ? part.quantity
            : (part.deliveredQty ?? 0);
      append(unit, n);
    }
  }
  return [...amounts]
    .filter(([, n]) => field !== 'missing' || n)
    .map(([key, n]) => `${n.toLocaleString('vi-VN')} ${unitName[key] ?? key}`)
    .join(' · ');
}
