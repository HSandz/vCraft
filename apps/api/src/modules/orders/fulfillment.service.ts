import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, notFound } from '../../common/http.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ShipmentsService } from '../logistics/shipments.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { orderReceiptWaiting } from '../payments/bank-receipts.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { lockBatchesOrdered, releaseBatchLinks } from './batch-capacity.js';
import { deliveryRefund } from './short-delivery.js';
import { allocationSubtotal } from '../payments/money.js';
import { sweepEach } from '../../common/sweep.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Allocation, AllocationBatch, Order } from './order.entities.js';

/** Khiếu nại còn hiệu lực làm đóng băng ký quỹ của phần hàng (chưa đóng, chưa còn ở nháp). */
const FREEZING_DISPUTE_STATUSES = [
  'awaiting_vendor_response',
  'under_mediation',
  'resolved',
] as const;

@Injectable()
export class FulfillmentService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly locker: RequestLocker,
    private readonly payments: PaymentsService,
    private readonly shipments: ShipmentsService,
    private readonly metrics: FarmMetricsService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
  ) {}

  async confirm(user: AuthUser, orderId: string, allocationId: string) {
    return this.payments.withOrder(orderId, async (manager, order, request) => {
      if (request.buyerId !== user.id) throw forbidden();
      const part = await manager.findOneBy(Allocation, { id: allocationId, orderId });
      if (!part) throw notFound('Không tìm thấy phần hàng.');
      if (part.status !== 'confirmed')
        await this.confirmLocked(manager, order, request, part, user.id);
      return { id: part.id, status: part.status, orderStatus: order.status };
    });
  }

  private async confirmLocked(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    part: Allocation,
    actorId: string | null,
  ) {
    if (part.status !== 'delivered' || !part.inspectionEndsAt || !order.status)
      throw conflict('Phần hàng chưa ở giai đoạn kiểm nhận.', 'INSPECTION_NOT_OPEN');
    const open = await manager.getRepository(Dispute).findOne({
      select: { id: true },
      where: { allocationId: part.id, status: In([...FREEZING_DISPUTE_STATUSES]) },
    });
    if (open) throw conflict('Ký quỹ đang bị đóng băng do khiếu nại.', 'ESCROW_FROZEN');
    await this.settle(manager, order, request, part, 0n, actorId);
  }

  async settle(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    part: Allocation,
    refund: bigint,
    actorId: string | null,
  ) {
    // Phần chốt giao thiếu luôn được hoàn tiền của số chưa giao, kể cả khi phán quyết thấp hơn.
    const short = deliveryRefund(allocationSubtotal(part), part);
    if (short === null)
      throw conflict(
        'Cần BQL đối chiếu từng dòng giao thiếu trước khi quyết toán.',
        'DELIVERY_ITEMS_REQUIRED',
      );
    await this.payments.escrow.release(
      manager,
      order,
      part,
      refund > short ? refund : short,
      actorId,
    );
    part.receivedAt = this.clock.now();
    await this.shipments.allocationStatus(manager, part, 'confirmed', actorId);
    await this.metrics.recalculateOperations(manager, part.artisanId);
    await this.shipments.refreshOrder(manager, order, request, actorId);
    await this.notifications.notifyParties(
      manager,
      request.buyerId,
      await this.locker.accountIdsOf(manager, [part.artisanId]),
      {
        type: 'allocation.confirmed',
        title: `Đã hoàn tất kiểm nhận đơn ${request.code}`,
      },
      { buyer: `/don-hang/${order.id}`, farm: `/quan-ly/phan-viec/${order.id}` },
    );
  }

  refreshOrder(manager: EntityManager, order: Order, request: QuotationRequest, actorId?: string) {
    return this.shipments.refreshOrder(manager, order, request, actorId);
  }

  async cancelUnfunded(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    reason: string,
    user?: AuthUser,
  ) {
    if (order.status !== 'awaiting_deposit') throw conflict('Chỉ hủy được đơn đang chờ đặt cọc.');
    const parts = await this.payments.activeAllocations(manager, order.id);
    const partIds = parts.map((p) => p.id);
    if (partIds.length) {
      const batchIds = await manager
        .getRepository(AllocationBatch)
        .createQueryBuilder('ab')
        .select('ab.batchId', 'batchId')
        .distinct(true)
        .where('ab.allocationId IN (:...partIds)', { partIds })
        .getRawMany<{ batchId: string }>();
      await lockBatchesOrdered(
        manager,
        batchIds.map((b) => b.batchId),
      );
    }
    for (const p of parts) {
      await releaseBatchLinks(manager, p.id);
      p.cancelReason = reason;
      await this.shipments.allocationStatus(manager, p, 'cancelled', user?.id);
    }
    await this.payments.orderStatus(manager, order, 'cancelled', user?.id, reason);
    await this.locker.end(manager, request, 'cancelled', {
      reason,
      actorId: user?.id,
      cancelledBy: user?.role === 'member' ? 'buyer' : user ? 'admin' : undefined,
    });
    await this.history.record(manager, {
      entityType: 'order_expiry',
      entityId: order.id,
      from: 'awaiting_deposit',
      to: 'cancelled',
      actorId: user?.id,
      reason,
    });
  }

  async cancelBuyer(user: AuthUser, orderId: string) {
    return this.payments.withOrder(orderId, async (manager, order, request) => {
      if (request.buyerId !== user.id) throw forbidden();
      if (order.status !== 'cancelled')
        await this.cancelUnfunded(manager, order, request, 'Khách mua hủy đơn chờ đặt cọc.', user);
      return { status: order.status };
    });
  }

  async sweep() {
    const now = this.clock.now();
    const query = this.database.getRepository(Order).createQueryBuilder('o');
    const expired = await query
      .select('o.id', 'id')
      .where("o.status = 'awaiting_deposit'")
      .andWhere('o.depositDueAt <= :now', { now })
      .andWhere(`NOT ${orderReceiptWaiting(query, 'o')}`)
      .orderBy('o.depositDueAt', 'ASC')
      .addOrderBy('o.id', 'ASC')
      .limit(100)
      .getRawMany<{ id: string }>();
    // Một đơn lỗi không chặn các đơn khác, và đơn chờ cọc lỗi không chặn lượt kiểm nhận bên dưới.
    await sweepEach(
      [
        ...expired.map(
          ({ id }) =>
            () =>
              this.expireDeposit(id, now),
        ),
        () => this.sweepInspections(now),
      ],
      (task) => task(),
    );
  }

  private expireDeposit(id: string, now: Date) {
    return this.payments.withOrder(id, async (manager, order, request) => {
      if (order.status !== 'awaiting_deposit' || order.depositDueAt! > now) return;
      // Đọc lại dưới khóa: khách có thể vừa nộp biên lai.
      const query = manager.getRepository(Order).createQueryBuilder('o');
      const held = await query
        .where('o.id = :id', { id })
        .andWhere(orderReceiptWaiting(query, 'o'))
        .getExists();
      if (!held)
        await this.cancelUnfunded(
          manager,
          order,
          request,
          'Quá 24 giờ chưa nhận được tiền đặt cọc.',
        );
    });
  }

  private async sweepInspections(now: Date) {
    const inspections = await this.database
      .getRepository(Allocation)
      .createQueryBuilder('a')
      .select('a.id', 'id')
      .addSelect('a.orderId', 'orderId')
      .where("a.status = 'delivered'")
      .andWhere('a.inspectionEndsAt <= :now', { now })
      .andWhere((outer) => {
        const frozen = outer
          .subQuery()
          .select('1')
          .from(Dispute, 'd')
          .where('d.allocationId = a.id')
          .andWhere('d.status IN (:...frozen)')
          .getQuery();
        return `NOT EXISTS ${frozen}`;
      })
      .setParameter('frozen', [...FREEZING_DISPUTE_STATUSES])
      .orderBy('a.inspectionEndsAt', 'ASC')
      .addOrderBy('a.id', 'ASC')
      .limit(100)
      .getRawMany<{ id: string; orderId: string }>();
    await sweepEach(inspections, ({ id, orderId }) =>
      this.payments.withOrder(orderId, async (manager, order, request) => {
        const part = await manager.findOneByOrFail(Allocation, { id });
        if (part.status === 'delivered' && part.inspectionEndsAt && part.inspectionEndsAt <= now)
          await this.confirmLocked(manager, order, request, part, null);
      }),
    );
  }
}
