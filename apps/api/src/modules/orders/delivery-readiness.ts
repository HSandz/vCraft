import type { EntityManager } from 'typeorm';
import { conflict } from '../../common/http.js';
import { readyForDelivery } from '../traceability/batch-rules.js';
import { Batch } from '../traceability/traceability.entities.js';
import { sourcedLines } from './delivery-items.js';
import { AllocationBatch, type Allocation, type DeliveryItem } from './order.entities.js';

type Lot = Pick<Batch, 'id' | 'status' | 'harvestedQty' | 'expectedHarvestOn'>;
type Source = Pick<Allocation, 'contractSnapshot' | 'lineSources'>;

const recalled = {
  code: 'BATCH_REVOKED',
  message: 'Lô bị thu hồi. Tạm dừng giao và chờ điều phối xác minh.',
};

/** Số giao gốc đã ghi sổ. Giao bù không giữ thêm hàng, nhưng vẫn phải kiểm tra thu hồi và hạn của phán quyết. */
export function replacementHold(lots: Lot[], deadline: Date | null, now: Date) {
  if (deadline && deadline <= now)
    return {
      code: 'REPLACEMENT_EXPIRED',
      message: 'Đã hết hạn giao bù. Chờ điều phối tiếp nhận lại khiếu nại.',
    };
  return lots.some((lot) => lot.status === 'revoked') ? recalled : null;
}

/** Đọc một lượt cho cả danh sách, kể cả chuyến đang đi trước lúc lô đổi trạng thái. */
export async function listDeliveryLots(manager: EntityManager, ids: string[]) {
  const grouped = new Map<string, Lot[]>();
  if (!ids.length) return grouped;
  const rows = await manager
    .createQueryBuilder(AllocationBatch, 'l')
    .innerJoin(Batch, 'b', 'b.id = l.batchId')
    .select('l.allocationId', 'allocationId')
    .addSelect('b.id', 'id')
    .addSelect('b.status', 'status')
    .addSelect('b.harvestedQty', 'harvestedQty')
    .addSelect('CAST(b.expectedHarvestOn AS VARCHAR)', 'expectedHarvestOn')
    .where('l.allocationId IN (:...ids)', { ids: [...new Set(ids)] })
    .getRawMany<Lot & { allocationId: string }>();
  for (const lot of rows) {
    const list = grouped.get(lot.allocationId) ?? [];
    list.push(lot);
    grouped.set(lot.allocationId, list);
  }
  return grouped;
}

/** Thu hồi tạm dừng cả phần việc. Ngày thu chỉ áp dụng cho các nguồn thực sự lên chuyến này.
 * Nếu chuyến cũ thiếu chi tiết, kiểm tra tất cả lô đã liên kết. */
export function deliveryHold(
  part: Source,
  lots: Lot[],
  items: DeliveryItem[] | null | undefined,
  day: string,
) {
  if (lots.some((lot) => lot.status === 'revoked')) return recalled;
  const refs = new Set(items?.map((item) => item.refId));
  const lines = sourcedLines(part);
  const selected = lines.length
    ? new Set(lines.filter((line) => refs.has(line.rfqLineItemId)).map((line) => line.batchId))
    : refs;
  const early = lots.some(
    (lot) => (!refs.size || selected.has(lot.id)) && !readyForDelivery(lot, day),
  );
  return early
    ? {
        code: 'BATCH_NOT_READY',
        message:
          'Chưa đến ngày thu hoạch của lô trên chuyến này. Nếu thu sớm, vườn cần xác nhận sản lượng thực thu.',
      }
    : null;
}

export function assertHarvest(
  part: Source,
  locked: Map<string, Batch>,
  items: DeliveryItem[] | null | undefined,
  day: string,
) {
  const reason = deliveryHold(part, [...locked.values()], items, day);
  if (reason) throw conflict(reason.message, reason.code);
}
