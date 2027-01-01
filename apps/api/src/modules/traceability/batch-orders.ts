import type { EntityManager } from 'typeorm';
import { vnDate } from '../../common/dates.js';
import { farmOperators } from '../artisans/farm-access.js';
import { Shipment } from '../logistics/logistics.entities.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { Allocation, AllocationBatch, Order } from '../orders/order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { promisedDeliveryEnd } from '../retail/retail-rules.js';
import { RetailOrder, RetailOrderItem } from '../retail/retail.entities.js';
import type { Batch } from './traceability.entities.js';

interface AffectedOrder {
  id: string;
  batchId: string;
  code: string;
  buyerId: string;
  allocationId?: string;
}

/** Xét phần chưa giao và chuyến giao bù đang mở. Một lô có thể nằm trong nhiều dòng của cùng một đơn. */
export async function batchOrders(manager: EntityManager, ids: string[], harvestOn?: string) {
  if (!ids.length) return { retail: [], wholesale: [] };
  const retail = await manager
    .createQueryBuilder(RetailOrderItem, 'i')
    .innerJoin(RetailOrder, 'o', 'o.id = i.retailOrderId')
    .select('i.batchId', 'batchId')
    .addSelect('o.id', 'id')
    .addSelect('o.buyerId', 'buyerId')
    .addSelect('o.code', 'code')
    .addSelect('o.createdAt', 'createdAt')
    .addSelect('o.timeSlot', 'timeSlot')
    .distinct(true)
    .where('i.batchId IN (:...ids)', { ids })
    .andWhere("o.status IN ('pending_payment','confirmed','preparing','in_transit')")
    .getRawMany<AffectedOrder & { createdAt: Date; timeSlot: string }>();
  const parts = manager
    .createQueryBuilder(AllocationBatch, 'l')
    .innerJoin(Allocation, 'a', 'a.id = l.allocationId')
    .innerJoin(Order, 'o', 'o.id = a.orderId')
    .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
    .select('l.batchId', 'batchId')
    .addSelect('o.id', 'id')
    .addSelect('q.buyerId', 'buyerId')
    .addSelect('q.code', 'code')
    .addSelect('a.id', 'allocationId')
    .where('l.batchId IN (:...ids)', { ids })
    .andWhere("(o.status IS NULL OR o.status NOT IN ('cancelled','completed'))");
  const pending = "a.status IN ('pending','in_production','packed','in_transit')";
  if (harvestOn) parts.andWhere(pending).andWhere('a.committedOn < :harvestOn', { harvestOn });
  else {
    const replacement = parts
      .subQuery()
      .select('1')
      .from(Shipment, 'trip')
      .where('trip.allocationId = a.id AND trip.replacementDisputeId IS NOT NULL')
      .andWhere("trip.status IN ('planned','in_transit')")
      .getQuery();
    parts.andWhere(`(${pending} OR (a.status = 'disputed' AND EXISTS ${replacement}))`);
  }
  return {
    retail: retail.filter(
      (o) => !harvestOn || vnDate(promisedDeliveryEnd(o.createdAt, o.timeSlot)) < harvestOn,
    ),
    wholesale: await parts.getRawMany<AffectedOrder>(),
  };
}

export async function warnBatchOrders(
  manager: EntityManager,
  notifications: NotificationsService,
  batch: Batch,
  event: 'revoked' | 'restored' | 'harvest',
) {
  const { retail, wholesale } = await batchOrders(
    manager,
    [batch.id],
    event === 'harvest' ? (batch.expectedHarvestOn ?? undefined) : undefined,
  );
  if (!retail.length && !wholesale.length) return;
  const operators = await farmOperators(manager, batch.artisanId);
  const note =
    event === 'revoked'
      ? 'đã bị thu hồi. Tạm dừng giao, chờ điều phối xác minh.'
      : event === 'harvest'
        ? 'có ngày thu hoạch dự kiến muộn hơn hẹn giao. Cần kiểm tra lại lịch.'
        : 'đã được khôi phục. Kiểm tra lịch trước khi tiếp tục giao.';
  for (const [kind, orders] of [
    ['retail_order', retail],
    ['order', wholesale],
  ] as const) {
    for (const row of new Map(orders.map((o) => [o.id, o])).values()) {
      const message = {
        type: `${kind}.batch_${event}`,
        title: `${row.code} · Lô ${batch.code} ${note}`,
      };
      const anchor = row.allocationId ? '#phan-' + row.allocationId : '';
      const links =
        kind === 'retail_order'
          ? {
              farm: `/quan-ly/don-ban-le/${row.id}`,
              buyer: `/don-mua/${row.id}`,
              admin: `/quan-tri/don-ban-le?tim=${encodeURIComponent(row.code)}`,
            }
          : {
              farm: `/quan-ly/phan-viec/${row.id}${anchor}`,
              buyer: `/don-hang/${row.id}${anchor}`,
              admin: `/quan-tri/don-hang/${row.id}${anchor}`,
            };
      await notifications.notifyParties(manager, row.buyerId, operators, message, links);
      if (event !== 'restored')
        await notifications.notifyAdmins(
          manager,
          { ...message, link: links.admin },
          COORDINATOR_ROLES,
        );
    }
  }
}
