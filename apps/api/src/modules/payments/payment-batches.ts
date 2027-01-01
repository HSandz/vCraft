import type { EntityManager } from 'typeorm';
import { conflict } from '../../common/http.js';
import { Allocation, AllocationBatch } from '../orders/order.entities.js';
import { RetailOrder, RetailOrderItem } from '../retail/retail.entities.js';
import { Batch } from '../traceability/traceability.entities.js';

type Target = { orderId: string } | { retailCheckoutGroupId: string };

/** Một lần chuyển trả cho cả nhóm đơn. Không xét lô của phần đã bàn giao hoặc đã hủy. */
export async function paymentBlocked(manager: EntityManager, target: Target, lock = false) {
  const query = manager.createQueryBuilder(Batch, 'b').select('b.status', 'status');
  if ('retailCheckoutGroupId' in target) {
    query
      .innerJoin(RetailOrderItem, 'i', 'i.batchId = b.id')
      .innerJoin(RetailOrder, 'r', 'r.id = i.retailOrderId')
      .where('r.checkoutGroupId = :group', { group: target.retailCheckoutGroupId })
      .andWhere("r.status = 'pending_payment'");
  } else {
    query
      .innerJoin(AllocationBatch, 'l', 'l.batchId = b.id')
      .innerJoin(Allocation, 'a', 'a.id = l.allocationId')
      .where('a.orderId = :orderId', { orderId: target.orderId })
      .andWhere("a.status IN ('pending','in_production','packed','in_transit')");
  }
  if (!lock) return query.andWhere("b.status = 'revoked'").getExists();
  // Khóa cả lô còn hợp lệ để thu hồi không thể xen giữa kiểm tra và ghi sổ.
  const rows = await query
    .orderBy('b.id')
    .setLock('pessimistic_read', undefined, ['b'])
    .getRawMany<{ status: Batch['status'] }>();
  return rows.some((row) => row.status === 'revoked');
}

export async function assertPaymentBatches(manager: EntityManager, target: Target) {
  if (await paymentBlocked(manager, target, true))
    throw conflict(
      'Tạm dừng thanh toán vì có lô bị thu hồi. Vui lòng chờ điều phối xác minh.',
      'BATCH_REVOKED',
    );
}
