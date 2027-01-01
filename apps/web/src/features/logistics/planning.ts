import type { Allocation, DeliveryItem } from '../orders/api';
import { unitName } from '../../lib/format';

interface Trip {
  status: string;
  replacementDisputeId: string | null;
  plannedQty: number;
  items?: DeliveryItem[] | null;
}

export function pendingLoad(
  part: Pick<
    Allocation,
    'quantity' | 'deliveredQty' | 'deliveredItems' | 'contractSnapshot' | 'batches'
  >,
  trips: Trip[],
  unit: string,
) {
  const active = trips.filter(
    (t) => !t.replacementDisputeId && ['in_transit', 'planned'].includes(t.status),
  );
  const planned = active.reduce((n, t) => n + t.plannedQty, 0);
  const delivered = part.deliveredQty ?? 0;
  const remaining = Math.max(0, part.quantity - delivered - planned);
  const lines = part.contractSnapshot?.lines;
  const sources = lines?.length
    ? lines.map((l) => ({
        refId: l.rfqLineItemId,
        title: l.title,
        unit: l.unit,
        quantity: l.quantity,
      }))
    : part.batches
        .filter((b) => b.allocatedQty)
        .map((b) => ({
          refId: b.id,
          title: b.code,
          quantity: b.allocatedQty!,
          unit: b.unit ?? unit,
        }));
  const items = sources.map((source) => {
    const sent =
      part.deliveredItems?.find((i) => i.refId === source.refId)?.quantity ??
      (sources.length === 1
        ? delivered
        : delivered === part.quantity
          ? source.quantity
          : part.deliveredItems
            ? 0
            : trips
                .filter((t) => !t.replacementDisputeId && t.status === 'delivered')
                .reduce(
                  (sum, t) =>
                    sum + (t.items?.find((item) => item.refId === source.refId)?.quantity ?? 0),
                  0,
                ));
    const reserved = active.reduce(
      (sum, t) =>
        sum +
        (t.items?.find((i) => i.refId === source.refId)?.quantity ??
          (sources.length === 1
            ? t.plannedQty
            : t.plannedQty === part.quantity
              ? source.quantity
              : 0)),
      0,
    );
    return {
      ...source,
      unit: unitName[source.unit] ?? source.unit,
      sent,
      reserved,
      remaining: Math.max(0, source.quantity - sent - reserved),
    };
  });
  const ambiguous = items.length > 0 && items.reduce((n, i) => n + i.remaining, 0) !== remaining;
  return { delivered, planned, remaining, items, ambiguous };
}

export function changedDelivery(
  order: { receiveMethod: string; deliveryTimeSlot?: string | null },
  mode: string,
  slot: string,
) {
  return (
    (order.receiveMethod === 'delivery' ? mode === 'pickup' : order.receiveMethod !== mode) ||
    Boolean(order.deliveryTimeSlot && slot !== order.deliveryTimeSlot)
  );
}
