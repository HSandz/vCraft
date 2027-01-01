import { date } from '../../lib/format';
import type { Trace } from './api';

export function lotSaleIssue(
  batch: Pick<
    Trace,
    | 'status'
    | 'saleEndsOn'
    | 'acceptsNewOrders'
    | 'harvestedQty'
    | 'expectedHarvestOn'
    | 'deliveryOn'
    | 'availableQty'
  >,
) {
  if (batch.status === 'closed') return 'Lô đã đóng. Bạn vẫn có thể xem nhật ký và tem QR.';
  if (!batch.acceptsNewOrders)
    return batch.saleEndsOn
      ? `Lô đã ngừng nhận đơn từ sau ngày ${date(batch.saleEndsOn)}.`
      : 'Lô đang ngừng nhận đơn mới.';
  if (batch.harvestedQty === 0 || batch.availableQty === 0) return 'Lô đã hết số lượng có thể đặt.';
  if (batch.harvestedQty === null && !batch.expectedHarvestOn)
    return 'Vườn chưa xác nhận ngày thu hoạch. Chưa thể đặt lẻ từ lô này.';
  if (
    batch.harvestedQty === null &&
    batch.expectedHarvestOn &&
    batch.expectedHarvestOn > batch.deliveryOn
  )
    return `Dự kiến thu ${date(batch.expectedHarvestOn)}, sau ngày giao ${date(batch.deliveryOn)}. Chưa thể đặt lẻ từ lô này.`;
  if (batch.availableQty === null) return 'Vườn chưa công bố số lượng bán lẻ cho lô này.';
  return null;
}
