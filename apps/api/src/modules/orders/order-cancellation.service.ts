import { allocationSubtotal } from '../payments/money.js';

import { FulfillmentService } from './fulfillment.service.js';

import { PaymentsService } from '../payments/payments.service.js';

import { transactionRepository } from '../operations/idempotency.js';
import { assertCompleteRequest } from '../quotations/quotation.entities.js';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import type { Repository } from 'typeorm';

import { HistoryService } from '../../common/history.js';
import { conflict, notFound } from '../../common/http.js';

import type { AuthUser } from '../auth/auth.types.js';

import { NotificationsService } from '../notifications/notifications.service.js';

import { Shipment } from '../logistics/logistics.entities.js';

import { RequestLocker } from '../quotations/request-locker.js';

import { nextStatus } from '../quotations/request-rules.js';
import { releaseBatchLinks } from './batch-capacity.js';
import { Allocation, Order } from './order.entities.js';

import { ReallocationsService } from './reallocations.service.js';

import { withAllocation } from './allocation-lock.js';
import { OrderQueryService } from './order-query.service.js';

/** BQL hủy cả đơn hoặc một phần phân bổ chưa giao: hoàn ký quỹ, nhả lô, đóng yêu cầu và báo các bên. */
@Injectable()
export class OrderCancellationService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Allocation) private readonly allocations: Repository<Allocation>,
    private readonly locker: RequestLocker,
    private readonly payments: PaymentsService,
    private readonly fulfillment: FulfillmentService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly reallocations: ReallocationsService,
    private readonly query: OrderQueryService,
  ) {}

  async cancelOrder(admin: AuthUser, orderId: string, reason: string) {
    const order = await transactionRepository(this.orders).findOneBy({ id: orderId });
    if (!order) throw notFound('Không tìm thấy đơn hàng.');
    await this.locker.run(order.requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const lockedOrder = await manager.findOneByOrFail(Order, { id: orderId });
      if (lockedOrder.status === 'awaiting_deposit') {
        await this.fulfillment.cancelUnfunded(manager, lockedOrder, request, reason, admin);
        return;
      }
      if (nextStatus(request.status, 'cancel_after_accept', 'admin') === null) {
        throw conflict('Đơn hàng không còn ở trạng thái cho phép hủy.', 'CONFLICT', {
          status: request.status,
        });
      }
      const all = await manager.getRepository(Allocation).findBy({ orderId });
      if (
        all.some((a) => ['in_transit', 'delivered', 'disputed', 'confirmed'].includes(a.status))
      ) {
        throw conflict(
          'Đã có phần được giao nên không hủy cả đơn được. Hãy hủy riêng phần chưa giao.',
          'HAS_DELIVERED_PART',
        );
      }
      for (const a of all.toSorted((a, b) => a.artisanId.localeCompare(b.artisanId))) {
        if (a.status === 'cancelled' || a.status === 'reallocated') continue;
        await this.payments.escrow.refundCancelled(manager, a, admin.id);
        await manager
          .getRepository(Shipment)
          .update({ allocationId: a.id, status: 'planned' }, { status: 'cancelled' });
        await this.history.record(manager, {
          entityType: 'allocation',
          entityId: a.id,
          from: a.status,
          to: 'cancelled',
          actorId: admin.id,
          reason,
        });
        a.status = 'cancelled';
        a.cancelReason = reason;
        await manager.getRepository(Allocation).save(a);
        await releaseBatchLinks(manager, a.id);
      }
      if (lockedOrder.status)
        await this.payments.orderStatus(manager, lockedOrder, 'cancelled', admin.id, reason);
      await this.reallocations.expireForOrder(manager, orderId, request.buyerId);
      await this.locker.end(manager, request, 'cancelled', {
        reason,
        actorId: admin.id,
        cancelledBy: 'admin',
      });
    });
    return this.query.orderDetail(admin, orderId);
  }

  async cancelAllocation(admin: AuthUser, allocationId: string, reason: string) {
    const allocation = await transactionRepository(this.allocations).findOneBy({
      id: allocationId,
    });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    const order = await transactionRepository(this.orders).findOneByOrFail({
      id: allocation.orderId,
    });
    await withAllocation(
      this.locker,
      order.requestId,
      allocationId,
      async (manager, request, current) => {
        if (!['pending', 'in_production'].includes(current.status)) {
          throw conflict('Chỉ hủy được phần đang chờ bắt đầu hoặc đang sản xuất.', 'CONFLICT', {
            status: current.status,
          });
        }
        const others = await manager.getRepository(Allocation).findBy({ orderId: order.id });
        if (
          !others.some(
            (a) => a.id !== current.id && a.status !== 'cancelled' && a.status !== 'reallocated',
          )
        ) {
          throw conflict(
            'Đây là phần cuối cùng của đơn. Hãy dùng chức năng hủy đơn.',
            'LAST_ALLOCATION',
          );
        }
        const from = current.status;
        await this.payments.escrow.refundCancelled(manager, current, admin.id);
        current.status = 'cancelled';
        current.cancelReason = reason;
        await manager.getRepository(Allocation).save(current);
        await releaseBatchLinks(manager, current.id);
        await this.history.record(manager, {
          entityType: 'allocation',
          entityId: current.id,
          from,
          to: 'cancelled',
          actorId: admin.id,
          reason,
        });
        const lockedOrder = await manager.findOneByOrFail(Order, { id: order.id });
        if (lockedOrder.status) {
          lockedOrder.totalValue -= Number(allocationSubtotal(current));
          await manager.save(Order, lockedOrder);
        }
        await this.reallocations.expireForAllocation(manager, current.id, 'Phần nguồn đã bị hủy.');
        if (lockedOrder.status && lockedOrder.status !== 'awaiting_deposit') {
          await this.fulfillment.refreshOrder(manager, lockedOrder, request, admin.id);
        } else {
          await this.locker.resyncOrder(manager, request);
        }
        const artisanAccounts = await this.locker.accountIdsOf(manager, [current.artisanId]);
        await this.notifications.notify(manager, [request.buyerId], {
          type: 'allocation.cancelled',
          title: `BQL đã hủy một phần của đơn "${request.title}"`,
          body: reason,
          link: `/don-hang/${order.id}`,
        });
        await this.notifications.notify(manager, artisanAccounts, {
          type: 'allocation.cancelled',
          title: `BQL đã hủy một phần của đơn "${request.title}"`,
          body: reason,
          link: `/quan-ly/phan-viec/${order.id}`,
        });
      },
    );
    return this.query.orderDetail(admin, order.id);
  }
}
