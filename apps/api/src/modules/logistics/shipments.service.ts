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
import { open, safeEqual, seal } from '../auth/factor-crypto.js';
import { RateLimiter, MINUTE } from '../auth/rate-limit.js';
import { MediaService, type MediaView } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import { checkPackingLots, recordBatchDelivery } from '../orders/batch-capacity.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { RfqLineItem } from '../quotations/quotation-lines.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { PaymentsService } from '../payments/payments.service.js';

export const POD_OWNER = 'shipment-pod';
export const DELIVERY_SLOTS = ['04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'] as const;
export const DELIVERY_MODES = ['pickup', 'farm_delivery', 'cooperative_cold_truck', '3pl'] as const;
export type TimeSlot = (typeof DELIVERY_SLOTS)[number];
export type Mode = (typeof DELIVERY_MODES)[number];

interface ShipmentRow {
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
        ? open(this.key(), deliveryOtpSecret, `shipment:${row.id}`).toString('ascii')
        : undefined;
    return { ...view, ...(otp ? { otp } : {}), photos };
  }

  async list(user: AuthUser, orderId?: string) {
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
      ['s.mode', 'mode'],
      ['s.timeSlot', 'timeSlot'],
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
      ['q.deliveryAddress', 'deliveryAddress'],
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
    const rows = await query.orderBy('s.createdAt', 'DESC').limit(150).getRawMany<
      Omit<ShipmentRow, 'deliveryOtpHash'> & {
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
      }
    >();
    const photos = await this.media.forOwners(
      POD_OWNER,
      rows.map((row) => row.id),
    );
    // Yêu cầu nhiều dòng khác đơn vị thì số lượng gộp không có đơn vị chung.
    const lines = rows.length
      ? await manager.find(RfqLineItem, {
          select: { requestId: true, unit: true },
          where: { requestId: In([...new Set(rows.map((row) => row.requestId))]) },
        })
      : [];
    const mixed = new Set(
      lines
        .filter((line) => lines.some((o) => o.requestId === line.requestId && o.unit !== line.unit))
        .map((line) => line.requestId),
    );
    return rows.map(({ buyerId, requestId, unit, ...row }) => ({
      ...this.view(row, user.role === 'member' && buyerId === user.id, photos.get(row.id) ?? []),
      unit: mixed.has(requestId) ? null : unit,
      farmAddress: row.farmAddress ?? null,
      farmLat: row.farmLat == null ? null : Number(row.farmLat),
      farmLng: row.farmLng == null ? null : Number(row.farmLng),
      ...(user.role === 'shipper' &&
      row.shipperId === user.id &&
      ['planned', 'in_transit'].includes(row.status)
        ? { contactName: row.contactName, contactPhone: row.contactPhone }
        : {}),
    }));
  }

  async pack(user: AuthUser, allocationId: string) {
    const allocation = await this.findAllocation(
      writeManager() ?? this.database.manager,
      allocationId,
    );
    return this.payments.withOrder(allocation.orderId, async (manager, order, request) => {
      const current = await this.findAllocation(manager, allocationId);
      await this.assertFarm(manager, user, current);
      if (
        !['in_production', 'disputed'].includes(order.status ?? '') ||
        current.status !== 'in_production'
      )
        throw conflict('Chỉ đóng gói phần hàng đang sản xuất sau khi đặt cọc.');
      await checkPackingLots(manager, current);
      await this.allocationStatus(manager, current, 'packed', user.id);
      await this.locker.resyncOrder(manager, request);
      return { status: current.status };
    });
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
  ) {
    const { identifiers } = await manager.insert(Shipment, {
      allocationId: allocation.id,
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
  ) {
    if (!['packed', 'in_transit'].includes(allocation.status))
      throw conflict('Hãy đóng gói trước khi lập chuyến giao.');
    const planned = await manager
      .createQueryBuilder(Shipment, 's')
      .select('COALESCE(SUM(s.plannedQty), 0)', 'total')
      .where('s.allocationId = :allocationId', { allocationId: allocation.id })
      .andWhere("s.status <> 'cancelled'")
      .andWhere('s.replacementDisputeId IS NULL')
      .getRawOne<{ total: string }>();
    if (Number(planned!.total) + quantity > allocation.quantity)
      throw conflict('Tổng số lượng lên chuyến vượt phần phân bổ.', 'SHIPMENT_QUANTITY_EXCEEDED');
    return this.insert(manager, allocation, mode, slot, quantity, actorId, shipperId, manifestCode);
  }

  async plan(
    user: AuthUser,
    allocationId: string,
    mode: Mode,
    slot: TimeSlot,
    quantity: number,
    shipperId?: string,
  ) {
    const allocation = await this.findAllocation(
      writeManager() ?? this.database.manager,
      allocationId,
    );
    return this.payments.withOrder(allocation.orderId, async (manager, order) => {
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
      const row = await this.planDrop(manager, current, mode, slot, quantity, user.id, shipperId);
      return { id: row.id, status: row.status };
    });
  }

  async manifest(
    user: AuthUser,
    orderId: string,
    allocationIds: string[],
    slot: TimeSlot,
    shipperId: string,
  ) {
    this.assertCoordinator(user);
    return this.payments.withOrder(orderId, async (manager, order) => {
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
        );
        shipmentIds.push(row.id);
      }
      await this.notifications.notify(manager, [shipperId], {
        type: 'manifest.assigned',
        title: 'Bạn có bảng kê xe lạnh mới',
        link: '/giao-hang',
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
        title: 'Chuyến giao đã khởi hành, mã nhận hàng đã có',
        link: `/don-hang/${order.id}`,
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
      // Chuyến giao bù không cộng số lượng: giao xong là phần hàng chờ kiểm nhận lại, kể cả phần đã chốt thiếu.
      if (!current.replacementDisputeId && delivered < part.quantity) {
        await tx.save(Allocation, part);
        return { status: 'delivered', allocationStatus: part.status };
      }
      if (!current.replacementDisputeId) {
        await recordBatchDelivery(tx, part.id, delivered, request.referenceProductId, part);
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
      title: 'Đã giao phần hàng, bạn có 48 giờ để kiểm nhận',
      link: `/don-hang/${order.id}`,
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
    type: string,
    title: string,
    body: string,
    extra: string[] = [],
  ) {
    const notice = { type, title, body };
    await this.notifications.notify(manager, [request.buyerId], {
      ...notice,
      link: `/don-hang/${order.id}`,
    });
    await this.notifications.notify(
      manager,
      await this.locker.accountIdsOf(manager, [part.artisanId]),
      { ...notice, link: `/quan-ly/phan-viec/${order.id}` },
    );
    await this.notifications.notify(manager, extra, { ...notice, link: '/giao-hang' });
    await this.notifications.notifyAdmins(
      manager,
      { ...notice, link: `/quan-tri/don-hang/${order.id}` },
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
        'shipment.cancelled',
        `Một chuyến giao của đơn ${request.code} đã bị hủy`,
        reason,
        row.shipperId ? [row.shipperId] : [],
      );
      return { status: 'cancelled' };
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
      // Ghi số thực giao vào lô và nhả chỗ giữ của phần chưa giao.
      await recordBatchDelivery(manager, part.id, delivered, request.referenceProductId, part);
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
    return this.insert(
      manager,
      part,
      'farm_delivery',
      '08:00-11:00',
      // Phần đã chốt giao thiếu chỉ giao bù đúng số đã giao; số còn lại đã được hoàn tiền.
      part.deliveredQty || part.quantity,
      actorId,
      undefined,
      undefined,
      disputeId,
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
