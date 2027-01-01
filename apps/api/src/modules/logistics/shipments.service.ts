import { allocationTransitions } from '../orders/commercial-states.js';
import { createHmac, randomInt } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, notFound, unprocessable } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { MediaFile } from '../media/media.entity.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Shipment, ShipmentManifest } from './logistics.entities.js';
import { COORDINATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { reveal, safeEqual, seal } from '../auth/factor-crypto.js';
import { RateLimiter, MINUTE } from '../auth/rate-limit.js';
import { MediaService, type MediaView } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import {
  checkPackingLots,
  lockBatchesOrdered,
  recordBatchDelivery,
} from '../orders/batch-capacity.js';
import {
  assertHarvest,
  deliveryHold,
  listDeliveryLots,
  replacementHold,
} from '../orders/delivery-readiness.js';
import {
  deliverySources,
  deliveredItems,
  remainingItems,
  selectItems,
  itemTotal,
} from '../orders/delivery-items.js';
import { deliveryRefund } from '../orders/short-delivery.js';
import { orderBalances } from '../payments/order-balances.js';
import { orderReceiptWaiting } from '../payments/bank-receipts.js';
import { allocationSubtotal } from '../payments/money.js';
import { Allocation, AllocationBatch, Order, type DeliveryItem } from '../orders/order.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { RfqLineItem } from '../quotations/quotation-lines.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { PaymentsService } from '../payments/payments.service.js';

export const POD_OWNER = 'shipment-pod';
export const DELIVERY_SLOTS = ['04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'] as const;
export const DELIVERY_MODES = ['pickup', 'farm_delivery', 'cooperative_cold_truck', '3pl'] as const;
export type TimeSlot = (typeof DELIVERY_SLOTS)[number];
export type Mode = (typeof DELIVERY_MODES)[number];

interface Schedule {
  packBeforePlanning?: boolean;
  agreedAddress?: string;
  scheduledOn?: string;
  changeNote?: string;
  items?: DeliveryItem[];
}

interface ShipmentRow {
  scheduledOn: string | null;
  changeNote: string | null;
  items: DeliveryItem[] | null;
  id: string;
  allocationId: string;
  mode: Mode;
  timeSlot: TimeSlot;
  shipperId: string | null;
  manifestCode: string | null;
  plannedQty: number;
  deliveredQty: number;
  recipientName: string | null;
  deliveryOtpHash: string | null;
  deliveryOtpSecret: string | null;
  otpVerifiedAt: Date | null;
  podNotes: string | null;
  deliveredAt: Date | null;
  replacementDisputeId: string | null;
  status: 'planned' | 'in_transit' | 'delivered' | 'cancelled';
}

export interface DeliveryInput {
  otp: string;
  recipientName: string;
  podNotes?: string;
}

@Injectable()
export class ShipmentsService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly media: MediaService,
    private readonly payments: PaymentsService,
    private readonly locker: RequestLocker,
    private readonly notifications: NotificationsService,
    private readonly limiter: RateLimiter,
  ) {
    this.media.register({
      type: POD_OWNER,
      maxImages: 5,
      visibility: 'private',
      assertManage: (user, id) => this.assertMedia(this.database.manager, user, id, true),
      lock: (manager, user, id) => this.assertMedia(manager, user, id, true, true),
      assertView: (user, id) => this.assertMedia(this.database.manager, user, id, false),
    });
  }

  private key(): Buffer {
    const key = this.config.twoFactorKey && Buffer.from(this.config.twoFactorKey, 'base64');
    if (!key || key.length !== 32)
      throw new HttpException(
        { code: 'LOGISTICS_UNAVAILABLE', message: 'Chưa cấu hình khóa bảo vệ mã giao hàng.' },
        503,
      );
    return key;
  }

  private hash(id: string, otp: string) {
    return createHmac('sha256', this.key()).update(`delivery:${id}:${otp}`).digest('hex');
  }

  private async shipment(manager: EntityManager, id: string) {
    const row = await manager.findOneBy(Shipment, { id });
    if (!row) throw notFound('Không tìm thấy chuyến giao.');
    return row;
  }

  private async findAllocation(manager: EntityManager, id: string) {
    const allocation = await manager.findOneBy(Allocation, { id });
    if (!allocation) throw notFound('Không tìm thấy phần hàng.');
    return allocation;
  }

  private async assertFarm(manager: EntityManager, user: AuthUser, allocation: Allocation) {
    if (user.role !== 'member' || user.farm?.status !== 'active') throw forbidden();
    const { profile } = await resolveFarmProfile(manager, user);
    if (profile.id !== allocation.artisanId) throw forbidden();
  }

  private assertCoordinator(user: AuthUser) {
    if (!hasRole(user.role, COORDINATOR_ROLES)) throw forbidden();
  }

  private async assertExecutor(
    manager: EntityManager,
    user: AuthUser,
    row: Shipment,
    allocation: Allocation,
  ) {
    if (user.role === 'shipper' && user.id === row.shipperId) return;
    if (row.mode === 'farm_delivery' || row.mode === 'pickup')
      return this.assertFarm(manager, user, allocation);
    throw forbidden();
  }

  private async assertMedia(
    manager: EntityManager,
    user: AuthUser | undefined,
    id: string,
    editing: boolean,
    lock = false,
  ) {
    if (!user) throw forbidden();
    const row = await this.shipment(manager, id);
    const { orderId } = await this.findAllocation(manager, row.allocationId);
    const order = await manager.findOneByOrFail(Order, { id: orderId });
    const request = await manager.findOneOrFail(QuotationRequest, {
      where: { id: order.requestId },
      ...(lock ? { lock: { mode: 'pessimistic_write' } } : {}),
    });
    const current = lock ? await this.shipment(manager, id) : row;
    if (editing && current.status !== 'in_transit')
      throw conflict('Chỉ cập nhật ảnh bàn giao khi đang giao.');
    if (!editing && (user.id === request.buyerId || hasRole(user.role, COORDINATOR_ROLES))) return;
    const allocation = await this.findAllocation(manager, current.allocationId);
    if (!editing && user.farm) return this.assertFarm(manager, user, allocation);
    return this.assertExecutor(manager, user, current, allocation);
  }

  private view(row: Omit<ShipmentRow, 'deliveryOtpHash'>, buyer: boolean, photos: MediaView[]) {
    const { deliveryOtpSecret, ...view } = row;
    const otp =
      buyer && row.status === 'in_transit' && deliveryOtpSecret
        ? reveal(this.key(), deliveryOtpSecret, `shipment:${row.id}`)
        : undefined;
    return { ...view, ...(otp ? { otp } : {}), photos };
  }

  async list(user: AuthUser, orderId?: string) {
    return (await this.feed(user, orderId)).items;
  }
  async feed(
    user: AuthUser,
    orderId?: string,
    filter: {
      historyPage?: number;
      tripId?: string;
      manifestCode?: string;
      assignedTo?: string;
      status?: string;
      scheduledOn?: string;
    } = {},
  ) {
    const manager = this.database.manager;
    const query = manager
      .createQueryBuilder(Shipment, 's')
      .innerJoin(Allocation, 'a', 'a.id = s.allocationId')
      .innerJoin(Order, 'o', 'o.id = a.orderId')
      .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
      .innerJoin(ArtisanProfile, 'p', 'p.id = a.artisanId')
      .leftJoin(Dispute, 'd', 'd.id = s.replacementDisputeId')
      .select('s.id', 'id');
    const columns: [string, string][] = [
      ['s.allocationId', 'allocationId'],
      ['a.contractSnapshot', 'contractSnapshot'],
      ['a.lineSources', 'lineSources'],
      ['s.mode', 'mode'],
      ['s.timeSlot', 'timeSlot'],
      ['CAST(s.scheduledOn AS VARCHAR)', 'scheduledOn'],
      ['s.changeNote', 'changeNote'],
      ['s.items', 'items'],
      ['s.shipperId', 'shipperId'],
      ['s.manifestCode', 'manifestCode'],
      ['s.plannedQty', 'plannedQty'],
      ['s.deliveredQty', 'deliveredQty'],
      ['s.recipientName', 'recipientName'],
      ['s.otpVerifiedAt', 'otpVerifiedAt'],
      ['s.podNotes', 'podNotes'],
      ['s.deliveredAt', 'deliveredAt'],
      ['s.replacementDisputeId', 'replacementDisputeId'],
      ['s.status', 'status'],
      ['d.replacementDueAt', 'replacementDueAt'],
      ['s.deliveryOtpSecret', 'deliveryOtpSecret'],
      ['o.id', 'orderId'],
      ['p.name', 'farmName'],
      ['p.address', 'farmAddress'],
      ['p.lat', 'farmLat'],
      ['p.lng', 'farmLng'],
      ['q.code', 'orderCode'],
      ['q.id', 'requestId'],
      ['q.unit', 'unit'],
      ['q.buyerId', 'buyerId'],
      ['COALESCE(s.agreedAddress, q.deliveryAddress)', 'deliveryAddress'],
      ['q.contactName', 'contactName'],
      ['q.contactPhone', 'contactPhone'],
    ];
    for (const [expression, alias] of columns) query.addSelect(expression, alias);
    if (orderId) query.andWhere('o.id = :orderId', { orderId });
    if (user.role === 'member') {
      // Thành viên có thể vừa là người mua vừa là nhà vườn: danh sách theo đơn gộp cả hai phía.
      const farmId = user.farm ? (await resolveFarmProfile(manager, user)).profile.id : null;
      if (!orderId && !farmId) throw forbidden();
      if (!orderId) query.andWhere('a.artisanId = :farmId', { farmId });
      else if (farmId)
        query.andWhere('(q.buyerId = :buyerId OR a.artisanId = :farmId)', {
          buyerId: user.id,
          farmId,
        });
      else query.andWhere('q.buyerId = :buyerId', { buyerId: user.id });
    } else if (user.role === 'shipper')
      query.andWhere('s.shipperId = :shipperId', { shipperId: user.id });
    else this.assertCoordinator(user);
    if (filter.tripId) query.andWhere('s.id = :tripId', { tripId: filter.tripId });
    if (filter.manifestCode)
      query.andWhere('s.manifestCode = :manifestCode', { manifestCode: filter.manifestCode });
    if (filter.assignedTo)
      query.andWhere('s.shipperId = :assignedTo', { assignedTo: filter.assignedTo });
    if (filter.status) query.andWhere('s.status = :filterStatus', { filterStatus: filter.status });
    if (filter.scheduledOn)
      query.andWhere('s.scheduledOn = :scheduledOn', { scheduledOn: filter.scheduledOn });
    // Lọc đúng phạm vi trước khi phân trang. Các chuyến mở và chuyến đã giao hôm nay không bị lịch sử đẩy ra.
    query.orderBy('s.createdAt', 'DESC').addOrderBy('s.id', 'DESC');
    type ListRow = Omit<ShipmentRow, 'deliveryOtpHash'> &
      Pick<Allocation, 'contractSnapshot' | 'lineSources'> & {
        orderId: string;
        replacementDueAt: Date | null;
        farmName: string;
        farmAddress: string | null;
        farmLat: number | null;
        farmLng: number | null;
        orderCode: string;
        requestId: string;
        unit: string | null;
        buyerId: string;
        deliveryAddress: string | null;
        contactName: string | null;
        contactPhone: string | null;
      };
    let historyTotal = 0;
    const requestedPage = filter.historyPage ?? 1;
    const pageSize = hasRole(user.role, COORDINATOR_ROLES) ? 20 : 10;
    let page = requestedPage;
    const now = this.clock.now();
    const today = vnDate(now);
    if (!orderId) {
      const midnight = new Date(`${today}T00:00:00+07:00`);
      const archived =
        "(s.status = 'cancelled' OR (s.status = 'delivered' AND s.deliveredAt < :midnight))";
      const allPaged = Boolean(filter.historyPage && hasRole(user.role, COORDINATOR_ROLES));
      const history = query.clone().select('s.id');
      if (!allPaged) history.andWhere(archived, { midnight });
      if (filter.historyPage) historyTotal = await history.getCount();
      page = Math.min(requestedPage, Math.max(1, Math.ceil(historyTotal / pageSize)));
      if (allPaged) {
        query
          .orderBy(
            "CASE WHEN s.status = 'in_transit' THEN 0 WHEN s.status = 'planned' THEN 1 ELSE 2 END",
          )
          .addOrderBy('s.scheduledOn', 'ASC')
          .addOrderBy('s.createdAt', 'DESC')
          .addOrderBy('s.id', 'DESC')
          .offset((page - 1) * pageSize)
          .limit(pageSize);
      } else {
        history
          .orderBy('COALESCE(s.deliveredAt, s.createdAt)', 'DESC')
          .addOrderBy('s.id', 'DESC')
          .offset((page - 1) * pageSize)
          .limit(filter.historyPage ? pageSize : 150);
        // Một truy vấn để chuyến vừa đổi trạng thái không bị trả hai lần hoặc lọt giữa hai nhóm.
        query.andWhere(`(NOT ${archived} OR s.id IN (${history.getQuery()}))`, { midnight });
      }
    }
    const rows = await query.getRawMany<ListRow>();
    const balances = await orderBalances(
      manager,
      rows.filter((r) => r.status === 'planned').map((r) => r.orderId),
    );
    const photos = await this.media.forOwners(
      POD_OWNER,
      rows.map((row) => row.id),
    );
    // Yêu cầu nhiều dòng khác đơn vị thì số lượng gộp không có đơn vị chung.
    const lines = rows.length
      ? await manager.find(RfqLineItem, {
          select: { id: true, title: true, requestId: true, unit: true },
          where: { requestId: In([...new Set(rows.map((row) => row.requestId))]) },
        })
      : [];
    const mixed = new Set(
      lines
        .filter((line) => lines.some((o) => o.requestId === line.requestId && o.unit !== line.unit))
        .map((line) => line.requestId),
    );
    const lookup = new Map<string, { title: string; unit: string }>(
      lines.map((l) => [l.id, { title: l.title, unit: l.unit }]),
    );
    const batchIds = rows.flatMap(
      (r) => r.items?.filter((i) => !lookup.has(i.refId)).map((i) => i.refId) ?? [],
    );
    if (batchIds.length) {
      const batches = await manager.find(Batch, {
        select: { id: true, code: true, name: true, expectedUnit: true },
        where: { id: In(batchIds) },
      });
      for (const b of batches)
        lookup.set(b.id, { title: `${b.name} · ${b.code}`, unit: b.expectedUnit ?? '' });
    }
    const lots = await listDeliveryLots(
      manager,
      rows
        .filter((row) => ['planned', 'in_transit'].includes(row.status))
        .map((row) => row.allocationId),
    );
    const items = rows.map(
      ({
        buyerId,
        requestId,
        unit,
        contactName,
        contactPhone,
        contractSnapshot,
        lineSources,
        ...row
      }) => {
        const linked = lots.get(row.allocationId) ?? [];
        const hold = !['planned', 'in_transit'].includes(row.status)
          ? null
          : row.replacementDisputeId
            ? replacementHold(linked, row.replacementDueAt, now)
            : deliveryHold({ contractSnapshot, lineSources }, linked, row.items, today);
        const blockedReason = hold?.message ?? null;
        return {
          ...this.view(
            row,
            !blockedReason && user.role === 'member' && buyerId === user.id,
            photos.get(row.id) ?? [],
          ),
          blockedReason,
          items: row.items?.map((item) => ({ ...item, ...lookup.get(item.refId) })) ?? null,
          unit: mixed.has(requestId) ? null : unit,
          deliveryAddress: row.mode === 'pickup' ? row.farmAddress : row.deliveryAddress,
          awaitingBalance: row.status === 'planned' && (balances.get(row.orderId) ?? 0n) > 0n,
          farmAddress: row.farmAddress ?? null,
          farmLat: row.farmLat == null ? null : Number(row.farmLat),
          farmLng: row.farmLng == null ? null : Number(row.farmLng),
          ...(user.role === 'shipper' &&
          row.shipperId === user.id &&
          ['planned', 'in_transit'].includes(row.status)
            ? { contactName, contactPhone }
            : {}),
        };
      },
    );
    return { items, historyTotal, page, pageSize, today };
  }

  async pack(user: AuthUser, allocationId: string) {
    const allocation = await this.findAllocation(
      writeManager() ?? this.database.manager,
      allocationId,
    );
    return this.payments.withOrder(allocation.orderId, async (manager, order, request) => {
      const current = await this.findAllocation(manager, allocationId);
      await this.packPart(manager, order, request, current, user);
      return { status: current.status };
    });
  }

  /** Dùng cùng khóa và giao dịch khi vườn đóng gói rồi lập ngay một chuyến. */
  private async packPart(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    current: Allocation,
    user: AuthUser,
  ) {
    await this.assertFarm(manager, user, current);
    if (
      !['in_production', 'disputed'].includes(order.status ?? '') ||
      current.status !== 'in_production'
    )
      throw conflict('Chỉ đóng gói phần hàng đang sản xuất sau khi đặt cọc.');
    await checkPackingLots(manager, current);
    await this.allocationStatus(manager, current, 'packed', user.id);
    if ((await this.payments.outstanding(manager, order)) > 0n) {
      const balanceQuery = manager
        .createQueryBuilder(Order, 'o')
        .where('o.id = :id', { id: order.id });
      const waiting = await balanceQuery
        .andWhere(orderReceiptWaiting(balanceQuery, 'o'))
        .getExists();
      const reminded = await manager
        .createQueryBuilder(Allocation, 'other')
        .where('other.orderId = :id AND other.id <> :current', {
          id: order.id,
          current: current.id,
        })
        .andWhere("other.status IN ('packed','in_transit','delivered','confirmed')")
        .getExists();
      if (!waiting && !reminded)
        await this.notifications.notify(manager, [request.buyerId], {
          type: 'order.balance_due',
          title: `Đơn ${request.code} đã có phần đóng gói. Hãy trả phần còn lại để vườn giao.`,
          link: `/don-hang/${order.id}`,
        });
    }
    await this.locker.resyncOrder(manager, request);
  }

  async allocationStatus(
    manager: EntityManager,
    allocation: Allocation,
    status: Allocation['status'],
    actorId?: string | null,
  ) {
    if (allocation.status === status) return;
    if (!allocationTransitions[allocation.status]?.includes(status))
      throw conflict('Không thể chuyển trạng thái phần phân bổ.');
    await this.history.record(manager, {
      entityType: 'allocation',
      entityId: allocation.id,
      from: allocation.status,
      to: status,
      actorId,
    });
    allocation.status = status;
    await manager.save(Allocation, allocation);
  }

  private async insert(
    manager: EntityManager,
    allocation: Allocation,
    mode: Mode,
    slot: TimeSlot,
    quantity: number,
    actorId: string,
    shipperId?: string,
    manifestCode?: string,
    replacementDisputeId?: string,
    schedule: Schedule = {},
  ) {
    const { identifiers } = await manager.insert(Shipment, {
      allocationId: allocation.id,
      scheduledOn: schedule.scheduledOn ?? null,
      items: schedule.items ?? null,
      changeNote: schedule.changeNote ?? null,
      agreedAddress: mode === 'pickup' ? null : (schedule.agreedAddress ?? null),
      mode,
      timeSlot: slot,
      plannedQty: quantity,
      shipperId: shipperId ?? null,
      manifestCode: manifestCode ?? null,
      replacementDisputeId: replacementDisputeId ?? null,
    });
    const row = await manager.findOneByOrFail(Shipment, { id: identifiers[0]!.id as string });
    await this.history.record(manager, {
      entityType: 'shipment',
      entityId: row.id,
      from: null,
      to: 'planned',
      actorId,
    });
    return row;
  }

  private async planDrop(
    manager: EntityManager,
    allocation: Allocation,
    mode: Mode,
    slot: TimeSlot,
    quantity: number,
    actorId: string,
    shipperId?: string,
    manifestCode?: string,
    schedule: Schedule = {},
  ) {
    if (!['packed', 'in_transit'].includes(allocation.status))
      throw conflict('Hãy đóng gói trước khi lập chuyến giao.');
    const { links, locked } = await checkPackingLots(manager, allocation);
    const trips = await manager.findBy(Shipment, {
      allocationId: allocation.id,
      status: In(['planned', 'in_transit', 'delivered']),
    });
    const active = trips.filter((t) => !t.replacementDisputeId);
    if (active.reduce((total, t) => total + t.plannedQty, 0) + quantity > allocation.quantity)
      throw conflict('Tổng số lượng lên chuyến vượt phần phân bổ.', 'SHIPMENT_QUANTITY_EXCEEDED');
    const sources = deliverySources(allocation, links);
    const items =
      sources.length || schedule.items?.length
        ? selectItems(remainingItems(sources, active), quantity, schedule.items)
        : undefined;
    const today = vnDate(this.clock.now());
    if (schedule.scheduledOn && schedule.scheduledOn < today)
      throw conflict('Ngày hẹn giao đã qua.', 'INVALID_SHIPMENT_DATE');
    const scheduledOn =
      schedule.scheduledOn ?? (allocation.committedOn < today ? today : allocation.committedOn);
    assertHarvest(allocation, locked, items, scheduledOn);
    return this.insert(
      manager,
      allocation,
      mode,
      slot,
      quantity,
      actorId,
      shipperId,
      manifestCode,
      undefined,
      { ...schedule, scheduledOn, items },
    );
  }

  private checkSchedule(request: QuotationRequest, mode: Mode, slot: TimeSlot, schedule: Schedule) {
    const changed =
      (request.receiveMethod === 'delivery' ? mode === 'pickup' : request.receiveMethod !== mode) ||
      (request.deliveryTimeSlot && request.deliveryTimeSlot !== slot);
    const addressChanged =
      mode !== 'pickup' &&
      schedule.agreedAddress &&
      schedule.agreedAddress !== request.deliveryAddress;
    if ((changed || addressChanged) && !schedule.changeNote?.trim())
      throw conflict(
        'Cách nhận hoặc khung giờ khác yêu cầu. Ghi lại thỏa thuận với khách trước khi lập chuyến.',
        'DELIVERY_CHANGE_REQUIRED',
      );
    if (mode !== 'pickup' && !schedule.agreedAddress && !request.deliveryAddress)
      throw conflict('Nhập địa chỉ giao đã thống nhất với khách.', 'DELIVERY_ADDRESS_REQUIRED');
  }

  async plan(
    user: AuthUser,
    allocationId: string,
    mode: Mode,
    slot: TimeSlot,
    quantity: number,
    shipperId?: string,
    schedule: Schedule = {},
  ) {
    const allocation = await this.findAllocation(
      writeManager() ?? this.database.manager,
      allocationId,
    );
    return this.payments.withOrder(allocation.orderId, async (manager, order, request) => {
      const current = await this.findAllocation(manager, allocationId);
      if (!['in_production', 'disputed'].includes(order.status ?? ''))
        throw conflict('Đơn hàng chưa sẵn sàng giao.');
      if (mode === 'cooperative_cold_truck') throw conflict('Hãy lập bảng kê xe lạnh hợp tác xã.');
      if (mode === '3pl') {
        this.assertCoordinator(user);
        if (
          !shipperId ||
          !(await manager.existsBy(Account, { id: shipperId, role: 'shipper', status: 'active' }))
        )
          throw conflict('Cần chọn người giao hàng đang hoạt động.');
      } else {
        await this.assertFarm(manager, user, current);
        if (shipperId) throw conflict('Nhà vườn trực tiếp bàn giao chuyến này.');
      }
      this.checkSchedule(request, mode, slot, schedule);
      if (schedule.packBeforePlanning) {
        if (shipperId || quantity !== current.quantity)
          throw conflict(
            'Chỉ đóng gói kèm lập chuyến khi vườn bàn giao toàn bộ phần hàng một lần.',
            'SINGLE_DROP_REQUIRED',
          );
        await this.packPart(manager, order, request, current, user);
      }
      const row = await this.planDrop(
        manager,
        current,
        mode,
        slot,
        quantity,
        user.id,
        shipperId,
        undefined,
        schedule,
      );
      if (shipperId)
        await this.notifications.notify(manager, [shipperId], {
          type: 'shipment.assigned',
          title: `Có chuyến giao đơn ${request.code} · ${slot}`,
          link: `/giao-hang?chuyen=${row.id}`,
        });
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'shipment.planned',
        title: `Lịch giao đơn ${request.code} · ${row.scheduledOn} · ${slot}`,
        body: schedule.changeNote,
        link: `/don-hang/${order.id}#phan-${current.id}`,
      });
      return { id: row.id, status: row.status };
    });
  }

  async manifest(
    user: AuthUser,
    orderId: string,
    allocationIds: string[],
    slot: TimeSlot,
    shipperId: string,
    schedule: Schedule = {},
  ) {
    this.assertCoordinator(user);
    return this.payments.withOrder(orderId, async (manager, order, request) => {
      this.checkSchedule(request, 'cooperative_cold_truck', slot, schedule);
      if (!['in_production', 'disputed'].includes(order.status ?? ''))
        throw conflict('Đơn hàng chưa sẵn sàng giao.');
      if (!(await manager.existsBy(Account, { id: shipperId, role: 'shipper', status: 'active' })))
        throw conflict('Người giao hàng không hoạt động.');
      const allocations = await manager.findBy(Allocation, { id: In(allocationIds), orderId });
      if (
        allocations.length !== allocationIds.length ||
        new Set(allocations.map((a) => a.artisanId)).size < 2
      ) {
        throw conflict('Cần các phần hàng cùng đơn của ít nhất hai nhà vườn.');
      }
      const { identifiers } = await manager.insert(ShipmentManifest, {
        orderId,
        shipperId,
        createdById: user.id,
      });
      const manifest = { code: identifiers[0]!.code as string };
      const shipmentIds = [];
      for (const allocation of allocations) {
        const row = await this.planDrop(
          manager,
          allocation,
          'cooperative_cold_truck',
          slot,
          allocation.quantity,
          user.id,
          shipperId,
          manifest.code,
          schedule,
        );
        shipmentIds.push(row.id);
      }
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'shipment.planned',
        title: `Xe lạnh giao đơn ${request.code} · ${slot}`,
        body: schedule.changeNote,
        link: `/don-hang/${order.id}#lich-giao`,
      });
      await this.notifications.notify(manager, [shipperId], {
        type: 'manifest.assigned',
        title: `Bảng kê xe lạnh ${manifest.code.slice(0, 8)} · ${slot} · ${shipmentIds.length} điểm`,
        link: `/giao-hang?bang-ke=${manifest.code}`,
      });
      return { manifestCode: manifest.code, shipmentIds };
    });
  }

  async shippers() {
    return this.database.manager.find(Account, {
      where: { role: 'shipper', status: 'active' },
      select: { id: true, fullName: true },
      order: { fullName: 'ASC' },
    });
  }

  private async checkTrip(manager: EntityManager, part: Allocation, trip: Shipment) {
    if (!trip.replacementDisputeId) {
      const checked = await checkPackingLots(manager, part, {
        recordSale: trip.status === 'in_transit',
      });
      assertHarvest(part, checked.locked, trip.items, vnDate(this.clock.now()));
      return checked;
    }
    const links = await manager.findBy(AllocationBatch, { allocationId: part.id });
    const lots = await lockBatchesOrdered(
      manager,
      links.map((l) => l.batchId),
    );
    const dispute = await manager.findOneByOrFail(Dispute, { id: trip.replacementDisputeId });
    const hold = replacementHold([...lots.values()], dispute.replacementDueAt, this.clock.now());
    if (hold) throw conflict(hold.message, hold.code);
    return null;
  }

  async dispatch(user: AuthUser, id: string) {
    const row = await this.shipment(writeManager() ?? this.database.manager, id);
    const allocation = await this.findAllocation(
      writeManager() ?? this.database.manager,
      row.allocationId,
    );
    return this.payments.withOrder(allocation.orderId, async (manager, order, request) => {
      const current = await this.shipment(manager, id);
      const part = await this.findAllocation(manager, current.allocationId);
      await this.assertExecutor(manager, user, current, part);
      if (current.status !== 'planned') throw conflict('Chuyến này không còn chờ bàn giao.');
      if (
        !['packed', 'in_transit'].includes(part.status) &&
        !(current.replacementDisputeId && part.status === 'disputed')
      )
        throw conflict('Phần hàng chưa sẵn sàng giao.');
      if ((await this.payments.outstanding(manager, order)) !== 0n)
        throw conflict('Khách mua cần thanh toán đủ trước khi giao.', 'BALANCE_REQUIRED');
      await this.checkTrip(manager, part, current);
      const otp = randomInt(10_000).toString().padStart(4, '0');
      await manager.update(
        Shipment,
        { id },
        {
          status: 'in_transit',
          deliveryOtpHash: this.hash(id, otp),
          deliveryOtpSecret: seal(this.key(), Buffer.from(otp), `shipment:${id}`),
        },
      );
      if (!current.replacementDisputeId)
        await this.allocationStatus(manager, part, 'in_transit', user.id);
      await this.history.record(manager, {
        entityType: 'shipment',
        entityId: id,
        from: 'planned',
        to: 'in_transit',
        actorId: user.id,
      });
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'shipment.in_transit',
        title:
          current.mode === 'pickup'
            ? 'Hoa đã sẵn sàng tại vườn, mã nhận hàng đã có'
            : 'Chuyến giao đã khởi hành, mã nhận hàng đã có',
        link: `/don-hang/${order.id}#chuyen-${current.id}`,
      });
      return { status: 'in_transit' };
    });
  }

  async deliver(user: AuthUser, id: string, input: DeliveryInput) {
    const manager = writeManager() ?? this.database.manager;
    const row = await this.shipment(manager, id);
    const allocation = await this.findAllocation(manager, row.allocationId);
    await this.assertExecutor(manager, user, row, allocation);
    await this.limiter.consume(
      { by: 'account', scope: 'pod.verify', limit: 8, windowMs: 10 * MINUTE },
      id,
    );
    return this.payments.withOrder(allocation.orderId, async (tx, order, request) => {
      const current = await this.shipment(tx, id);
      const part = await this.findAllocation(tx, current.allocationId);
      await this.assertExecutor(tx, user, current, part);
      if (current.status !== 'in_transit') throw conflict('Chuyến không ở trạng thái đang giao.');
      const checked = await this.checkTrip(tx, part, current);
      const count = await tx.countBy(MediaFile, {
        ownerType: POD_OWNER,
        ownerId: id,
        visibility: 'private',
      });
      if (count < 1 || count > 5)
        throw unprocessable('Cần từ 1 đến 5 ảnh bàn giao.', 'POD_PHOTO_REQUIRED');
      if (!current.deliveryOtpHash || !safeEqual(this.hash(id, input.otp), current.deliveryOtpHash))
        throw forbidden('Mã nhận hàng không chính xác.', 'INVALID_DELIVERY_OTP');
      const now = this.clock.now();
      await tx.update(
        Shipment,
        { id },
        {
          status: 'delivered',
          deliveredQty: current.replacementDisputeId ? 0 : current.plannedQty,
          recipientName: input.recipientName,
          podNotes: input.podNotes ?? null,
          deliveredAt: now,
          otpVerifiedAt: now,
          deliveryOtpHash: null,
          deliveryOtpSecret: null,
        },
      );
      await this.history.record(tx, {
        entityType: 'shipment',
        entityId: id,
        from: 'in_transit',
        to: 'delivered',
        actorId: user.id,
      });
      const total = await tx
        .createQueryBuilder(Shipment, 's')
        .select('COALESCE(SUM(s.deliveredQty), 0)', 'total')
        .where('s.allocationId = :allocationId', { allocationId: part.id })
        .getRawOne<{ total: string }>();
      const delivered = Number(total!.total);
      if (delivered > part.quantity)
        throw conflict('Số lượng giao vượt phần phân bổ.', 'SHIPMENT_QUANTITY_EXCEEDED');
      part.deliveredQty = delivered;
      if (checked) {
        const sources = deliverySources(part, checked.links);
        if (sources.length) {
          const trips = (
            await tx.findBy(Shipment, { allocationId: part.id, status: 'delivered' })
          ).filter((t) => !t.replacementDisputeId);
          part.deliveredItems = deliveredItems(sources, trips);
          if (itemTotal(part.deliveredItems) !== delivered)
            throw conflict(
              'Số đã giao theo dòng không khớp với các chuyến.',
              'DELIVERY_ITEMS_REQUIRED',
            );
        }
      }
      // Chuyến giao bù không cộng số lượng: giao xong là phần hàng chờ kiểm nhận lại, kể cả phần đã chốt thiếu.
      if (!current.replacementDisputeId && delivered < part.quantity) {
        await tx.save(Allocation, part);
        return { status: 'delivered', allocationStatus: part.status };
      }
      if (checked) {
        await recordBatchDelivery(tx, part, delivered, request.referenceProductId, checked);
      }
      await this.openInspection(tx, order, request, part, user.id);
      return { status: 'delivered', allocationStatus: part.status };
    });
  }

  private async openInspection(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    part: Allocation,
    actorId: string,
  ) {
    const now = this.clock.now();
    part.deliveredOn = vnDate(now);
    part.deliveredAt = now;
    part.inspectionEndsAt = new Date(now.getTime() + 48 * 60 * MINUTE);
    await this.allocationStatus(manager, part, 'delivered', actorId);
    await this.refreshOrder(manager, order, request, actorId);
    await this.notifications.notify(manager, [request.buyerId], {
      type: 'allocation.inspection',
      title: `Đã giao phần hàng của đơn ${request.code}, bạn có 48 giờ để kiểm nhận`,
      link: `/don-hang/${order.id}#phan-${part.id}`,
    });
  }

  /** Người thực hiện chuyến hoặc điều phối viên. */
  private async assertExecutorOrCoordinator(
    manager: EntityManager,
    user: AuthUser,
    row: Shipment,
    allocation: Allocation,
  ) {
    if (hasRole(user.role, COORDINATOR_ROLES)) return;
    await this.assertExecutor(manager, user, row, allocation);
  }

  private async notifyShipmentChange(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    part: Allocation,
    tripId: string,
    type: string,
    title: string,
    body: string,
    extra: string[] = [],
  ) {
    const notice = { type, title, body };
    const anchor = '#chuyen-' + tripId;
    await this.notifications.notify(manager, [request.buyerId], {
      ...notice,
      link: `/don-hang/${order.id}${anchor}`,
    });
    await this.notifications.notify(
      manager,
      await this.locker.accountIdsOf(manager, [part.artisanId]),
      { ...notice, link: `/quan-ly/phan-viec/${order.id}${anchor}` },
    );
    await this.notifications.notify(manager, extra, {
      ...notice,
      link: `/giao-hang?chuyen=${tripId}`,
    });
    await this.notifications.notifyAdmins(
      manager,
      { ...notice, link: `/quan-tri/don-hang/${order.id}${anchor}` },
      COORDINATOR_ROLES,
    );
  }

  /** Chạy một lệnh trên chuyến giao dưới khóa của yêu cầu gốc. */
  private async withShipment<T>(
    id: string,
    fn: (
      manager: EntityManager,
      order: Order,
      request: QuotationRequest,
      row: Shipment,
      part: Allocation,
    ) => Promise<T>,
  ) {
    const active = writeManager() ?? this.database.manager;
    const { allocationId } = await this.shipment(active, id);
    const { orderId } = await this.findAllocation(active, allocationId);
    return this.payments.withOrder(orderId, async (manager, order, request) =>
      fn(
        manager,
        order,
        request,
        await this.shipment(manager, id),
        await this.findAllocation(manager, allocationId),
      ),
    );
  }

  /**
   * Chuyến đang giao không tới được: về chờ bàn giao để giao lại. Mã nhận hàng, bộ đếm nhập sai và ảnh bàn
   * giao của lần này bị bỏ. Phần hàng về `packed` nếu không còn chuyến nào đang đi và chưa giao được gì.
   */
  async fail(user: AuthUser, id: string, reason: string) {
    return this.withShipment(id, async (manager, order, request, row, part) => {
      await this.assertExecutorOrCoordinator(manager, user, row, part);
      if (row.status !== 'in_transit') throw conflict('Chuyến không ở trạng thái đang giao.');
      await manager.update(
        Shipment,
        { id },
        { status: 'planned', deliveryOtpHash: null, deliveryOtpSecret: null },
      );
      await this.media.removeAll(manager, POD_OWNER, id);
      await this.limiter.clear(`pod.verify:${id}`, manager);
      await this.history.record(manager, {
        entityType: 'shipment',
        entityId: id,
        from: 'in_transit',
        to: 'planned',
        actorId: user.id,
        reason,
      });
      if (
        !row.replacementDisputeId &&
        part.status === 'in_transit' &&
        !part.deliveredQty &&
        !(await manager.existsBy(Shipment, { allocationId: part.id, status: 'in_transit' }))
      )
        await this.allocationStatus(manager, part, 'packed', user.id);
      await this.notifyShipmentChange(
        manager,
        order,
        request,
        part,
        row.id,
        'shipment.failed',
        `Chuyến giao đơn ${request.code} không thành công`,
        reason,
      );
      return { status: 'planned', allocationStatus: part.status };
    });
  }

  /** Hủy chuyến chưa khởi hành; số lượng của chuyến được lên kế hoạch lại. */
  async cancel(user: AuthUser, id: string, reason: string) {
    return this.withShipment(id, async (manager, order, request, row, part) => {
      if (!hasRole(user.role, COORDINATOR_ROLES)) {
        if (row.mode !== 'farm_delivery' && row.mode !== 'pickup') throw forbidden();
        await this.assertFarm(manager, user, part);
      }
      if (row.status !== 'planned') throw conflict('Chỉ hủy được chuyến đang chờ bàn giao.');
      if (row.replacementDisputeId)
        throw conflict('Không hủy được chuyến giao bù của khiếu nại.', 'REPLACEMENT_SHIPMENT');
      await manager.update(Shipment, { id }, { status: 'cancelled' });
      await this.history.record(manager, {
        entityType: 'shipment',
        entityId: id,
        from: 'planned',
        to: 'cancelled',
        actorId: user.id,
        reason,
      });
      await this.notifyShipmentChange(
        manager,
        order,
        request,
        part,
        row.id,
        'shipment.cancelled',
        `Một chuyến giao của đơn ${request.code} đã bị hủy`,
        reason,
        row.shipperId ? [row.shipperId] : [],
      );
      return { status: 'cancelled' };
    });
  }

  /** Bổ sung đúng một lần cho chuyến cũ chỉ có tổng. Không thay số giao, chứng từ, giữ chỗ hoặc tiền. */
  async reconcileItems(user: AuthUser, id: string, items: DeliveryItem[], reason: string) {
    this.assertCoordinator(user);
    return this.withShipment(id, async (manager, order, request, row, part) => {
      if (
        !['packed', 'in_transit'].includes(part.status) ||
        row.status === 'cancelled' ||
        row.replacementDisputeId ||
        row.items != null ||
        (row.status === 'delivered' && part.deliveredItems != null)
      )
        throw conflict(
          'Chỉ đối chiếu chuyến cũ chưa có chi tiết trên phần hàng còn giao.',
          'SHIPMENT_ITEMS_LOCKED',
        );
      const { links } = await checkPackingLots(manager, part);
      const sources = deliverySources(part, links);
      if (sources.length < 2 || row.plannedQty >= part.quantity)
        throw conflict('Chuyến này không cần đối chiếu nguồn hàng.', 'SHIPMENT_ITEMS_LOCKED');
      const trips = (await manager.findBy(Shipment, { allocationId: part.id })).filter(
        (trip) => trip.status !== 'cancelled' && !trip.replacementDisputeId,
      );
      const known = trips.filter((trip) => trip.items != null);
      const selected = selectItems(remainingItems(sources, known), row.plannedQty, items);
      if (trips.reduce((sum, t) => sum + t.plannedQty, 0) > part.quantity)
        throw conflict('Tổng số lượng lên chuyến vượt phần phân bổ.', 'SHIPMENT_QUANTITY_EXCEEDED');
      await manager.update(Shipment, { id }, { items: selected });
      if (row.status === 'delivered') {
        const done = trips.filter((trip) => trip.status === 'delivered');
        if (done.every((trip) => trip.id === id || trip.items != null)) {
          const actual = deliveredItems(
            sources,
            done.map((trip) => (trip.id === id ? { ...trip, items: selected } : trip)),
          );
          if (itemTotal(actual) !== part.deliveredQty)
            throw conflict('Tổng theo chứng từ không khớp số đã giao.', 'DELIVERY_ITEMS_REQUIRED');
          await manager.update(Allocation, { id: part.id }, { deliveredItems: actual });
        }
      }
      await this.history.record(manager, {
        entityType: 'shipment',
        entityId: id,
        actorId: user.id,
        from: row.status,
        to: row.status,
        reason,
        metadata: { action: 'reconcile_items', items: selected },
      });
      await this.notifyShipmentChange(
        manager,
        order,
        request,
        part,
        row.id,
        'shipment.reconciled',
        `Đã đối chiếu chuyến giao của đơn ${request.code}`,
        'Điều phối đã bổ sung số lượng theo từng mặt hàng hoặc lô. Vui lòng kiểm tra chi tiết chuyến giao.',
      );
      return { id, items: selected };
    });
  }

  /**
   * BQL chốt giao thiếu: phần hàng đã giao một phần và không giao tiếp được coi là đã giao với số thực giao,
   * mở hạn kiểm nhận. Tiền của số chưa giao được hoàn khi quyết toán (`FulfillmentService.settle`).
   */
  async closeShort(user: AuthUser, allocationId: string, reason: string) {
    this.assertCoordinator(user);
    const found = await this.findAllocation(writeManager() ?? this.database.manager, allocationId);
    return this.payments.withOrder(found.orderId, async (manager, order, request) => {
      const part = await this.findAllocation(manager, allocationId);
      const delivered = part.deliveredQty ?? 0;
      if (part.status !== 'in_transit' || delivered <= 0 || delivered >= part.quantity)
        throw conflict('Chỉ chốt giao thiếu cho phần đang giao và đã giao được một phần.');
      if (
        await manager.existsBy(Shipment, {
          allocationId,
          status: In(['planned', 'in_transit']),
        })
      )
        throw conflict(
          'Còn chuyến chờ giao hoặc đang giao. Hãy hủy chuyến hoặc ghi nhận giao không thành công trước.',
          'SHIPMENT_STILL_OPEN',
        );
      if (deliveryRefund(allocationSubtotal(part), part) === null)
        throw conflict(
          'Cần đối chiếu từng dòng đã giao trước khi chốt thiếu.',
          'DELIVERY_ITEMS_REQUIRED',
        );
      // Ghi số thực giao vào lô và nhả chỗ giữ của phần chưa giao.
      await recordBatchDelivery(manager, part, delivered, request.referenceProductId);
      part.shortfallReason = reason;
      await this.history.record(manager, {
        entityType: 'allocation_short',
        entityId: part.id,
        from: 'in_transit',
        to: 'delivered',
        actorId: user.id,
        reason,
      });
      await this.openInspection(manager, order, request, part, user.id);
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, [part.artisanId]),
        {
          type: 'allocation.short',
          title: `BQL đã chốt giao thiếu một phần của đơn ${request.code}`,
          body: reason,
          link: `/quan-ly/phan-viec/${order.id}`,
        },
      );
      return { status: part.status, deliveredQty: delivered };
    });
  }

  async replacement(manager: EntityManager, part: Allocation, disputeId: string, actorId: string) {
    const previous = await manager.findOne(Shipment, {
      where: { allocationId: part.id, status: 'delivered' },
      order: { deliveredAt: 'DESC', id: 'DESC' },
    });
    const slot = DELIVERY_SLOTS.find((value) => value === previous?.timeSlot);
    return this.insert(
      manager,
      part,
      previous?.mode === 'pickup' ? 'pickup' : 'farm_delivery',
      slot ?? '08:00-11:00',
      // Phần đã chốt giao thiếu chỉ giao bù đúng số đã giao; số còn lại đã được hoàn tiền.
      part.deliveredQty || part.quantity,
      actorId,
      undefined,
      undefined,
      disputeId,
      { agreedAddress: previous?.agreedAddress ?? undefined },
    );
  }

  async refreshOrder(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    actorId?: string | null,
  ) {
    const active = await this.payments.activeAllocations(manager, order.id);
    if (active.length && active.every((a) => a.status === 'confirmed'))
      await this.payments.orderStatus(manager, order, 'completed', actorId);
    else if (active.some((a) => a.status === 'disputed'))
      await this.payments.orderStatus(manager, order, 'disputed', actorId);
    else if (active.length && active.every((a) => ['confirmed', 'delivered'].includes(a.status)))
      await this.payments.orderStatus(manager, order, 'delivered', actorId);
    else if (active.length)
      await this.payments.orderStatus(manager, order, 'in_production', actorId);
    await this.locker.resyncOrder(manager, request);
  }
}
