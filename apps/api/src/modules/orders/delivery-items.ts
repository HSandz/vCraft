import { conflict, invalid } from '../../common/http.js';
import type { Allocation, AllocationBatch, DeliveryItem } from './order.entities.js';

type Part = Pick<Allocation, 'contractSnapshot' | 'lineSources'>;
export function sourcedLines(part: Part) {
  return (
    part.contractSnapshot?.lines?.map((line) => ({
      ...line,
      batchId:
        line.batchId ??
        part.lineSources?.find((s) => s.rfqLineItemId === line.rfqLineItemId)?.batchId ??
        null,
    })) ?? []
  );
}

/** Không cộng cành với cây/chậu. Dữ liệu cũ giao thiếu nhiều dòng chưa đối chiếu trả về null. */
export function quantityTotals(
  part: Pick<Allocation, 'quantity' | 'contractSnapshot' | 'deliveredQty' | 'deliveredItems'>,
  unit: string,
  received = false,
) {
  const lines = part.contractSnapshot?.lines;
  const actual = part.deliveredQty ?? (received ? part.quantity : 0);
  if (!lines?.length) return [{ unit, quantity: received ? actual : part.quantity }];
  if (
    received &&
    actual < part.quantity &&
    lines.length > 1 &&
    (!part.deliveredItems || itemTotal(part.deliveredItems) !== actual)
  )
    return null;
  const totals = new Map<string, number>();
  for (const line of lines) {
    const n =
      !received || actual === part.quantity
        ? line.quantity
        : lines.length === 1
          ? actual
          : (part.deliveredItems?.find((i) => i.refId === line.rfqLineItemId)?.quantity ?? 0);
    if (n) totals.set(line.unit, (totals.get(line.unit) ?? 0) + n);
  }
  return [...totals].map(([unit, quantity]) => ({ unit, quantity }));
}

export function sourceTotals(part: Part) {
  const result = new Map<string, number>();
  for (const line of sourcedLines(part)) {
    if (line.batchId) result.set(line.batchId, (result.get(line.batchId) ?? 0) + line.quantity);
  }
  return result;
}

/** Một lô có thể phục vụ nhiều dòng có giá khác nhau. Ưu tiên định danh dòng hợp đồng. */
export function deliverySources(
  part: Part,
  links: Pick<AllocationBatch, 'batchId' | 'allocatedQty'>[],
): DeliveryItem[] {
  const lines = sourcedLines(part);
  return lines.length
    ? lines.map((l) => ({ refId: l.rfqLineItemId, quantity: l.quantity }))
    : links
        .filter((l) => l.allocatedQty > 0)
        .map((l) => ({ refId: l.batchId, quantity: l.allocatedQty }));
}

export function itemTotal(items: readonly DeliveryItem[]) {
  return items.reduce((n, item) => n + item.quantity, 0);
}

/** Lập chuyến chỉ tự điền khi còn một nguồn hoặc giao hết phần còn lại. */
export function selectItems(
  available: DeliveryItem[],
  quantity: number,
  requested?: DeliveryItem[] | null,
): DeliveryItem[] {
  if (!requested?.length) {
    if (available.length === 1 && quantity <= available[0]!.quantity)
      return [{ refId: available[0]!.refId, quantity }];
    if (itemTotal(available) === quantity) return available;
    throw conflict(
      'Cần xác định số lượng theo từng mặt hàng hoặc lô trước khi lập chuyến.',
      'DELIVERY_ITEMS_REQUIRED',
    );
  }
  const seen = new Set<string>();
  for (const item of requested) {
    const source = available.find((a) => a.refId === item.refId);
    if (
      !source ||
      seen.has(item.refId) ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > source.quantity
    )
      throw invalid({
        items: ['Dòng hàng hoặc lô không hợp lệ, bị lặp hoặc vượt số còn phải giao.'],
      });
    seen.add(item.refId);
  }
  if (itemTotal(requested) !== quantity)
    throw invalid({ items: ['Tổng theo từng dòng phải bằng số lượng của chuyến.'] });
  return requested.map(({ refId, quantity }) => ({ refId, quantity }));
}

/** Trừ cả chuyến đang mở. Không tự gán dòng cho chuyến cũ đã giao một phần. */
export function remainingItems(
  sources: DeliveryItem[],
  trips: { items: DeliveryItem[] | null; plannedQty: number }[],
) {
  const available = sources.map((s) => ({ ...s }));
  for (const trip of trips) {
    const selected = selectItems(
      available.filter((i) => i.quantity > 0),
      trip.plannedQty,
      trip.items,
    );
    for (const item of selected)
      available.find((a) => a.refId === item.refId)!.quantity -= item.quantity;
  }
  return available.filter((item) => item.quantity > 0);
}

export function deliveredItems(
  sources: DeliveryItem[],
  trips: { items: DeliveryItem[] | null; plannedQty: number }[],
) {
  const left = remainingItems(sources, trips);
  return sources
    .map((s) => ({
      ...s,
      quantity: s.quantity - (left.find((i) => i.refId === s.refId)?.quantity ?? 0),
    }))
    .filter((i) => i.quantity > 0);
}
