import { FulfillmentService } from './fulfillment.service.js';

import { transactionRepository } from '../operations/idempotency.js';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Not, type Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';

import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';

import { NotificationsService } from '../notifications/notifications.service.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';

import { Batch } from '../traceability/traceability.entities.js';
import { Shipment } from '../logistics/logistics.entities.js';

import { RequestLocker } from '../quotations/request-locker.js';

import { sourceTotals } from './delivery-items.js';
import { applyBatchLinks, checkPackingLots, recordBatchDelivery } from './batch-capacity.js';
import { Allocation, AllocationBatch, AllocationNote, Order } from './order.entities.js';

import { ReallocationsService } from './reallocations.service.js';
import type { DeliverDto, LinkBatchesDto } from './orders.dto.js';

import { withAllocation } from './allocation-lock.js';
import { OrderQueryService } from './order-query.service.js';

/**
 * Nhà vườn thực hiện phần việc của mình: bắt đầu, ghi tiến độ, liên kết lô hoa giữ chỗ, giao hàng từng phần, và khách
 * xác nhận đã nhận. Mỗi lệnh chạy dưới khóa yêu cầu gốc rồi đồng bộ trạng thái đơn (QT-PB-11).
 */
@Injectable()
export class AllocationProgressService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Allocation) private readonly allocations: Repository<Allocation>,
    @InjectRepository(ArtisanProfile)
    private readonly profiles: Repository<ArtisanProfile>,
    private readonly locker: RequestLocker,
    private readonly fulfillment: FulfillmentService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly reallocations: ReallocationsService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly clock: Clock,
    private readonly query: OrderQueryService,
  ) {}

  private async ownAllocation(user: AuthUser, allocationId: string) {
    const { profile } = await resolveFarmProfile(
      transactionRepository(this.profiles).manager,
      user,
    );
    const allocation = await transactionRepository(this.allocations).findOneBy({
      id: allocationId,
    });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    if (allocation.artisanId !== profile.id) throw forbidden();
    const order = await transactionRepository(this.orders).findOneByOrFail({
      id: allocation.orderId,
    });
    return { profile, allocation, requestId: order.requestId };
  }

  async startAllocation(user: AuthUser, allocationId: string) {
    const { requestId } = await this.ownAllocation(user, allocationId);
    await withAllocation(
      this.locker,
      requestId,
      allocationId,
      async (manager, request, current) => {
        const order = await manager.findOneByOrFail(Order, { id: current.orderId });
        if (order.status && !['in_production', 'disputed'].includes(order.status))
          throw conflict('Cần thanh toán đặt cọc trước khi bắt đầu.', 'DEPOSIT_REQUIRED');
        if (current.status !== 'pending') {
          throw conflict('Phần việc này đã được bắt đầu hoặc không còn chờ bắt đầu.', 'CONFLICT', {
            status: current.status,
          });
        }
        current.status = 'in_production';
        current.startedOn = vnDate(this.clock.now());
        await manager.getRepository(Allocation).save(current);
        await this.history.record(manager, {
          entityType: 'allocation',
          entityId: current.id,
          from: 'pending',
          to: 'in_production',
          actorId: user.id,
        });
        await this.locker.resyncOrder(manager, request);
        await this.notifications.notify(manager, [request.buyerId], {
          type: 'allocation.started',
          title: `Một nhà vườn đã bắt đầu thực hiện đơn "${request.title}"`,
          link: `/don-hang/${current.orderId}`,
        });
      },
    );
    return this.query.allocationForArtisan(user, allocationId);
  }

  async addProgress(user: AuthUser, allocationId: string, note: string) {
    const { requestId } = await this.ownAllocation(user, allocationId);
    await withAllocation(
      this.locker,
      requestId,
      allocationId,
      async (manager, _request, current) => {
        if (!['pending', 'in_production'].includes(current.status)) {
          throw conflict('Phần việc đã kết thúc nên không thêm ghi chú được.', 'CONFLICT', {
            status: current.status,
          });
        }
        await manager.getRepository(AllocationNote).insert({ allocationId, note });
      },
    );
    return this.query.allocationForArtisan(user, allocationId);
  }

  async linkBatches(user: AuthUser, allocationId: string, dto: LinkBatchesDto) {
    const { profile, requestId } = await this.ownAllocation(user, allocationId);
    if ([dto.lineSources, dto.items, dto.batchIds].filter(Boolean).length > 1)
      throw invalid({ items: ['Chỉ gửi một danh sách nguồn hàng cho phần việc.'] });
    if (!dto.items && !dto.batchIds && !dto.lineSources) {
      throw invalid({ batchIds: ['Vui lòng chọn lô hoa hoặc nhập số lượng giữ chỗ.'] });
    }
    if (dto.items) {
      const seen = new Set<string>();
      for (const item of dto.items) {
        if (seen.has(item.batchId)) {
          throw invalid({ items: ['Không chọn trùng một lô hoa nhiều lần.'] });
        }
        seen.add(item.batchId);
      }
    }
    await withAllocation(
      this.locker,
      requestId,
      allocationId,
      async (manager, _request, current) => {
        const packed = current.status === 'packed';
        if (
          !['pending', 'in_production', 'packed'].includes(current.status) ||
          (packed &&
            (current.deliveredQty ||
              (await manager.existsBy(Shipment, { allocationId, status: Not('cancelled') }))))
        ) {
          throw conflict(
            'Không thể đổi lô khi đang có chuyến, đã giao hoặc đã kết thúc. Hãy kiểm tra lịch giao.',
            'CONFLICT',
            {
              status: current.status,
            },
          );
        }
        const previous = packed ? await manager.findBy(AllocationBatch, { allocationId }) : [];
        const previousSources = current.lineSources;
        let items = dto.items;
        if (dto.lineSources) {
          const lines = current.contractSnapshot?.lines;
          const sources = dto.lineSources;
          if (
            !lines ||
            new Set(sources.map((s) => s.rfqLineItemId)).size !== sources.length ||
            sources.some(
              (s) => !lines.some((l) => l.rfqLineItemId === s.rfqLineItemId && !l.batchId),
            )
          )
            throw conflict(
              'Chỉ chọn nguồn cho từng dòng chưa cam kết lô.',
              'CONTRACT_BATCH_MISMATCH',
            );
          current.lineSources = sources.map(({ rfqLineItemId, batchId }) => ({
            rfqLineItemId,
            batchId,
          }));
          items = [...sourceTotals(current)].map(([batchId, allocatedQty]) => ({
            batchId,
            allocatedQty,
          }));
        }
        if (!items) {
          const unique = [...new Set(dto.batchIds ?? [])];
          if (unique.length === 1) {
            const single = await manager.getRepository(Batch).findOneBy({ id: unique[0] });
            const tracked = single && (single.harvestedQty !== null || single.expectedQty !== null);
            items = [{ batchId: unique[0]!, allocatedQty: tracked ? current.quantity : 0 }];
          } else {
            items = unique.map((batchId) => ({ batchId, allocatedQty: 0 }));
          }
        }
        if (
          packed &&
          previous.some((link) => link.allocatedQty > 0) &&
          items.reduce((n, item) => n + item.allocatedQty, 0) <
            previous.reduce((n, item) => n + item.allocatedQty, 0)
        )
          throw conflict(
            'Hàng đã đóng gói. Cần giữ đủ lượng đã chốt khi thay lô.',
            'INSUFFICIENT_BATCH_CAPACITY',
          );
        await applyBatchLinks(manager, current, profile.id, items, vnDate(this.clock.now()));
        if (dto.lineSources)
          await manager.update(Allocation, current.id, { lineSources: current.lineSources });
        if (packed) {
          await checkPackingLots(manager, current);
          await this.history.record(manager, {
            entityType: 'allocation',
            entityId: current.id,
            actorId: user.id,
            from: 'packed',
            to: 'packed',
            reason: 'Cập nhật nguồn hàng trước khi lập chuyến.',
            metadata: { previous, previousSources, items, lineSources: current.lineSources },
          });
        }
      },
    );
    return this.query.allocationForArtisan(user, allocationId);
  }

  async deliver(user: AuthUser, allocationId: string, dto: DeliverDto) {
    const { requestId } = await this.ownAllocation(user, allocationId);
    await withAllocation(
      this.locker,
      requestId,
      allocationId,
      async (manager, request, current) => {
        const order = await manager.findOneByOrFail(Order, { id: current.orderId });
        if (order.status !== null)
          throw conflict('Hãy ghi nhận giao hàng qua chuyến giao.', 'SHIPMENT_REQUIRED');
        // Dưới khóa: lần ghi thứ hai thấy phần đã giao và bị từ chối, nên đơn sang Delivered tối đa một lần (TC-10).
        if (current.status !== 'in_production') {
          throw conflict(
            current.status === 'pending'
              ? 'Hãy xác nhận bắt đầu phần việc trước khi ghi nhận đã giao.'
              : 'Phần việc này đã được ghi nhận giao hoặc đã bị hủy.',
            'CONFLICT',
            { status: current.status },
          );
        }
        const today = vnDate(this.clock.now());
        if (dto.deliveredOn > today)
          throw invalid({ deliveredOn: ['Ngày giao thực tế không được ở tương lai.'] });
        if (current.startedOn && dto.deliveredOn < current.startedOn) {
          throw invalid({
            deliveredOn: ['Ngày giao thực tế không được trước ngày bắt đầu phần việc.'],
          });
        }
        if (dto.deliveredQty > current.quantity) {
          throw invalid({
            deliveredQty: [
              `Số lượng thực giao không được vượt số lượng phân bổ (${current.quantity.toLocaleString('vi-VN')}).`,
            ],
          });
        }
        if (
          dto.deliveredQty < current.quantity &&
          !(dto.shortfallReason && dto.shortfallReason.trim().length >= 3)
        ) {
          throw invalid({ shortfallReason: ['Giao ít hơn số lượng phân bổ thì cần ghi lý do.'] });
        }
        current.status = 'delivered';
        current.deliveredOn = dto.deliveredOn;
        current.deliveredQty = dto.deliveredQty;
        current.shortfallReason =
          dto.deliveredQty < current.quantity ? (dto.shortfallReason ?? null) : null;
        await manager.getRepository(Allocation).save(current);
        await recordBatchDelivery(
          manager,
          current,
          dto.deliveredQty,
          request.referenceProductId ?? null,
        );
        await this.farmMetrics.recalculateOperations(manager, current.artisanId);
        await this.history.record(manager, {
          entityType: 'allocation',
          entityId: current.id,
          from: 'in_production',
          to: 'delivered',
          actorId: user.id,
        });
        // QT-PB-18: đề nghị điều phối lại đang chờ của phần đã giao hết hiệu lực ngay trong khóa này.
        await this.reallocations.expireForAllocation(
          manager,
          current.id,
          'Phần nguồn đã được giao.',
        );
        await this.locker.resyncOrder(manager, request);
        await this.notifications.notify(manager, [request.buyerId], {
          type: 'allocation.delivered',
          title: `Một phần đơn "${request.title}" đã được giao`,
          link: `/don-hang/${current.orderId}`,
        });
      },
    );
    return this.query.allocationForArtisan(user, allocationId);
  }

  /** QT-PB-17: khách xác nhận đã nhận hàng; không chặn trạng thái Delivered. */
  async confirmReceived(buyer: AuthUser, allocationId: string) {
    const allocation = await transactionRepository(this.allocations).findOneBy({
      id: allocationId,
    });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    const order = await transactionRepository(this.orders).findOneByOrFail({
      id: allocation.orderId,
    });
    if (order.status !== null) return this.fulfillment.confirm(buyer, order.id, allocationId);
    await this.locker.run(order.requestId, async (manager, request) => {
      if (request.buyerId !== buyer.id) throw forbidden();
      const current = await manager.findOneByOrFail(Allocation, { id: allocationId });
      if (!['delivered', 'confirmed'].includes(current.status)) {
        throw conflict('Phần việc này chưa được nhà vườn ghi nhận đã giao.', 'CONFLICT', {
          status: current.status,
        });
      }
      if (!current.receivedAt) {
        await manager.update(Allocation, allocationId, {
          receivedAt: this.clock.now(),
          status: 'confirmed',
        });
        await this.history.record(manager, {
          entityType: 'allocation',
          entityId: allocationId,
          from: 'delivered',
          to: 'confirmed',
          actorId: buyer.id,
        });
        await this.farmMetrics.recalculateOperations(manager, current.artisanId);
      }
    });
    return this.query.orderDetail(buyer, order.id);
  }
}
