import { allocationSubtotal } from '../payments/money.js';
import { Dispute as DisputeEntity } from './dispute.entities.js';
import { disputeTransitions, type DisputeState } from './dispute-states.js';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  type DataSource,
  type EntityManager,
  In,
  IsNull,
  LessThanOrEqual,
  Not,
  type SelectQueryBuilder,
} from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound, unprocessable } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { assertNotOwnFarm, resolveFarmProfile } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import { COORDINATOR_ROLES, FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { Shipment } from '../logistics/logistics.entities.js';
import { ShipmentsService } from '../logistics/shipments.service.js';
import { MediaFile } from '../media/media.entity.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import { FulfillmentService } from '../orders/fulfillment.service.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { PaymentsService } from '../payments/payments.service.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { deliveryRefund } from '../orders/short-delivery.js';
import { sweepEach } from '../../common/sweep.js';

export const BUYER_EVIDENCE = 'dispute-buyer';
export const VENDOR_EVIDENCE = 'dispute-vendor';
export const REASONS = [
  'damaged_in_transit',
  'wilted_or_poor_quality',
  'wrong_variety_or_spec',
  'short_quantity',
  'never_arrived',
] as const;
export const REMEDIES = ['partial_refund', 'full_refund', 'replacement_delivery'] as const;
export const VERDICTS = ['full_refund', 'partial_refund', 'replacement', 'rejected'] as const;
const REPLACEMENT_WINDOW_MS = 48 * 60 * 60_000;

type Verdict = (typeof VERDICTS)[number];

export interface ClaimInput {
  reason: (typeof REASONS)[number];
  requestedRemedy: (typeof REMEDIES)[number];
  requestedRefundVnd?: string | null;
  description: string;
}
interface Dispute extends ClaimInput {
  id: string;
  allocationId: string;
  buyerId: string;
  status: DisputeState;
  vendorResponse: string | null;
  vendorResponseDueAt: Date | null;
  verdict: Verdict | null;
  verdictNote: string | null;
  refundVnd: string | null;
  version: number;
  replacementDueAt: Date | null;
  replacementStatus: Shipment['status'] | null;
}
interface View extends Dispute {
  orderId: string;
  orderCode: string;
  buyerName: string;
  farmName: string;
  subtotalVnd: string;
  /** Tiền của số chưa giao (phần chốt giao thiếu), được hoàn dù phán quyết thấp hơn. */
  shortRefundVnd: string | null;
}

/**
 * Khiếu nại kèm đơn hàng, nhà vườn và giá trị phần hàng. Chỉ nối các thực thể (không có SQL riêng của hệ quản trị);
 * `subtotalVnd` tính bằng `allocationSubtotal` thay cho `COALESCE(valuationVnd, quantity * unitPrice)::text`.
 */
async function loadViews(
  manager: EntityManager,
  filter: (query: SelectQueryBuilder<DisputeEntity>) => void,
  limit?: number,
): Promise<View[]> {
  const query = manager
    .createQueryBuilder(DisputeEntity, 'd')
    .innerJoin(Allocation, 'a', 'a.id = d.allocationId')
    .innerJoin(Order, 'o', 'o.id = a.orderId')
    .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
    .innerJoin(ArtisanProfile, 'p', 'p.id = a.artisanId')
    .innerJoin(Account, 'buyer', 'buyer.id = d.buyerId')
    .leftJoin(Shipment, 'replacement', 'replacement.replacementDisputeId = d.id')
    .addSelect('replacement.status', 'replacementStatus')
    .addSelect('buyer.fullName', 'buyerName')
    .addSelect('a.orderId', 'orderId')
    .addSelect('q.code', 'orderCode')
    .addSelect('p.name', 'farmName')
    .addSelect('a.valuationVnd', 'valuationVnd')
    .addSelect('a.quantity', 'quantity')
    .addSelect('a.unitPrice', 'unitPrice')
    .addSelect('a.contractSnapshot', 'contractSnapshot')
    .addSelect('a.deliveredItems', 'deliveredItems')
    .addSelect('a.deliveredQty', 'deliveredQty');
  filter(query);
  if (limit) query.orderBy('d.createdAt', 'DESC').limit(limit);
  const { entities, raw } = await query.getRawAndEntities();
  const extras = new Map(raw.map((row: Record<string, unknown>) => [row.d_id as string, row]));
  return entities.map((entity) => {
    const row = extras.get(entity.id)!;
    const subtotal = allocationSubtotal({
      quantity: Number(row.quantity),
      unitPrice: Number(row.unitPrice),
      valuationVnd: (row.valuationVnd as string | null) ?? null,
    });
    const deliveredQty = row.deliveredQty == null ? null : Number(row.deliveredQty);
    return {
      ...entity,
      orderId: row.orderId as string,
      orderCode: row.orderCode as string,
      buyerName: row.buyerName as string,
      replacementStatus: row.replacementStatus as Shipment['status'] | null,
      farmName: row.farmName as string,
      subtotalVnd: subtotal.toString(),
      shortRefundVnd:
        deliveryRefund(subtotal, {
          quantity: Number(row.quantity),
          deliveredQty,
          contractSnapshot: row.contractSnapshot as Allocation['contractSnapshot'],
          deliveredItems: row.deliveredItems as Allocation['deliveredItems'],
        })?.toString() ?? null,
    } as unknown as View;
  });
}

@Injectable()
export class DisputesService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly media: MediaService,
    private readonly notifications: NotificationsService,
    private readonly locker: RequestLocker,
    private readonly payments: PaymentsService,
    private readonly fulfillment: FulfillmentService,
    private readonly shipments: ShipmentsService,
    private readonly factor: TwoFactorService,
  ) {
    for (const ownerType of [BUYER_EVIDENCE, VENDOR_EVIDENCE]) {
      this.media.register({
        type: ownerType,
        maxImages: 6,
        visibility: 'private',
        assertManage: (user, id) => this.assertMedia(this.database.manager, user, id, ownerType),
        lock: (manager, user, id) => this.assertMedia(manager, user, id, ownerType, true),
        assertView: async (user, id) => {
          if (!user || user.status !== 'active') throw forbidden();
          const claim = await this.viewOne(this.database.manager, id);
          await this.assertRead(this.database.manager, user, claim, true);
        },
      });
    }
  }

  private async viewOne(manager: EntityManager, id: string) {
    const [row] = await loadViews(manager, (query) => query.where('d.id = :id', { id }));
    if (!row) throw notFound('Không tìm thấy khiếu nại.');
    return row;
  }

  private async withClaim<T>(
    id: string,
    fn: (
      manager: EntityManager,
      order: Order,
      request: QuotationRequest,
      claim: View,
      part: Allocation,
    ) => Promise<T>,
  ) {
    const claim = await this.viewOne(writeManager() ?? this.database.manager, id);
    return this.payments.withOrder(claim.orderId, async (manager, order, request) =>
      fn(
        manager,
        order,
        request,
        await this.viewOne(manager, id),
        await manager.findOneByOrFail(Allocation, { id: claim.allocationId }),
      ),
    );
  }

  private async assertRead(manager: EntityManager, user: AuthUser, claim: View, media = false) {
    if (user.role === 'member' && user.id === claim.buyerId) return;
    if (claim.status === 'draft') throw forbidden();
    if (hasRole(user.role, COORDINATOR_ROLES) || (!media && hasRole(user.role, FINANCE_ROLES)))
      return;
    if (user.role === 'member' && user.farm?.isOwner && user.farm.status === 'active') {
      if (await manager.existsBy(Allocation, { id: claim.allocationId, artisanId: user.farm.id }))
        return;
    }
    if (media && user.role === 'shipper') {
      if (
        await manager.existsBy(Shipment, { allocationId: claim.allocationId, shipperId: user.id })
      )
        return;
    }
    throw forbidden();
  }

  private assertInspection(part: Allocation) {
    if (
      part.status !== 'delivered' ||
      !part.inspectionEndsAt ||
      part.inspectionEndsAt <= this.clock.now()
    ) {
      throw conflict(
        'Phần hàng đã hết hạn kiểm nhận hoặc chưa được bàn giao.',
        'INSPECTION_NOT_OPEN',
      );
    }
  }

  private assertVersion(claim: View, version: number) {
    if (claim.version !== version)
      throw conflict('Khiếu nại vừa thay đổi.', 'VERSION_CONFLICT', claim);
  }

  private async assertMedia(
    manager: EntityManager,
    user: AuthUser,
    id: string,
    type: string,
    lock = false,
  ) {
    if (user.status !== 'active') throw forbidden();
    let claim = await this.viewOne(manager, id);
    if (lock) {
      const order = await manager.findOneByOrFail(Order, { id: claim.orderId });
      await manager.findOneOrFail(QuotationRequest, {
        where: { id: order.requestId },
        lock: { mode: 'pessimistic_write' },
      });
      claim = await this.viewOne(manager, id);
    }
    const part = await manager.findOneByOrFail(Allocation, { id: claim.allocationId });
    if (type === BUYER_EVIDENCE) {
      if (user.role !== 'member' || user.id !== claim.buyerId) throw forbidden();
      if (claim.status !== 'draft') throw conflict('Minh chứng đã được gửi cùng khiếu nại.');
      this.assertInspection(part);
      return;
    }
    await this.assertVendor(manager, user, claim, part);
  }

  private async assertVendor(
    manager: EntityManager,
    user: AuthUser,
    claim: View,
    part: Allocation,
  ) {
    if (user.role !== 'member' || !user.farm?.isOwner || user.farm.status !== 'active')
      throw forbidden();
    if ((await resolveFarmProfile(manager, user)).profile.id !== part.artisanId) throw forbidden();
    if (
      claim.status !== 'awaiting_vendor_response' ||
      claim.vendorResponseDueAt! <= this.clock.now()
    ) {
      throw conflict('Khiếu nại đã qua giai đoạn nhà vườn phản hồi.');
    }
  }

  async draft(user: AuthUser, orderId: string, allocationId: string, input: ClaimInput) {
    return this.payments.withOrder(orderId, async (manager, _order, request) => {
      if (request.buyerId !== user.id) throw forbidden();
      const part = await manager.findOneBy(Allocation, { id: allocationId, orderId });
      if (!part) throw notFound('Không tìm thấy phần hàng.');
      assertNotOwnFarm(user, part.artisanId, 'Bạn không thể khiếu nại nhà vườn của chính mình.');
      this.assertInspection(part);
      const existing = await manager.findOne(DisputeEntity, {
        where: { allocationId: part.id, status: Not('closed') },
        select: { id: true, status: true },
      });
      if (existing) throw conflict('Phần hàng đã có khiếu nại.', 'DISPUTE_EXISTS', existing);
      const max = allocationSubtotal(part);
      const amount = input.requestedRefundVnd && BigInt(input.requestedRefundVnd);
      if (input.requestedRemedy === 'partial_refund' && (!amount || amount > max))
        throw unprocessable(
          'Tiền yêu cầu hoàn phải lớn hơn 0 và không vượt giá trị phần hàng.',
          'INVALID_REFUND_AMOUNT',
        );
      const { identifiers } = await manager.insert(DisputeEntity, {
        allocationId: part.id,
        buyerId: user.id,
        reason: input.reason,
        requestedRemedy: input.requestedRemedy,
        requestedRefundVnd:
          input.requestedRemedy === 'partial_refund' ? (input.requestedRefundVnd ?? null) : null,
        description: input.description,
        status: 'draft',
      });
      const draft = await manager.findOneByOrFail(DisputeEntity, {
        id: identifiers[0]!.id as string,
      });
      return draft;
    });
  }

  private async evidence(manager: EntityManager, ownerType: string, id: string) {
    const count = await manager.countBy(MediaFile, {
      ownerType,
      ownerId: id,
      visibility: 'private',
    });
    if (count < 1 || count > 6)
      throw unprocessable('Cần từ 1 đến 6 ảnh minh chứng.', 'DISPUTE_EVIDENCE_REQUIRED');
  }

  private async audit(
    manager: EntityManager,
    claim: Dispute,
    status: DisputeState,
    user?: AuthUser,
    reason?: string,
  ) {
    if (!disputeTransitions[claim.status]?.includes(status))
      throw conflict('Không thể chuyển trạng thái khiếu nại.');
    await this.history.record(manager, {
      entityType: 'dispute',
      entityId: claim.id,
      from: claim.status,
      to: status,
      actorId: user?.id,
      actorRole: user?.role,
      reason,
    });
  }

  private async notifyCoordinators(manager: EntityManager, claim: Dispute, title: string) {
    const coordinators = await manager.findBy(Account, {
      role: In([...COORDINATOR_ROLES]),
      status: 'active',
    });
    await this.notifications.notify(
      manager,
      coordinators.map((a) => a.id),
      {
        type: 'dispute.mediation',
        title,
        link: `/quan-tri/phan-anh/${claim.id}`,
      },
    );
  }

  async submit(user: AuthUser, id: string, version: number) {
    return this.withClaim(id, async (manager, order, request, claim, part) => {
      if (claim.buyerId !== user.id) throw forbidden();
      this.assertVersion(claim, version);
      if (claim.status !== 'draft') throw conflict('Khiếu nại đã được gửi.');
      this.assertInspection(part);
      await this.evidence(manager, BUYER_EVIDENCE, id);
      const due = new Date(this.clock.now().getTime() + 24 * 60 * 60_000);
      await manager.update(
        DisputeEntity,
        { id },
        {
          status: 'awaiting_vendor_response',
          vendorResponseDueAt: due,
          version: () => 'version + 1',
        },
      );
      await this.audit(manager, claim, 'awaiting_vendor_response', user);
      await this.payments.escrow.freeze(manager, part, id, user.id);
      await this.shipments.allocationStatus(manager, part, 'disputed', user.id);
      await this.shipments.refreshOrder(manager, order, request, user.id);
      await this.notifyCoordinators(manager, claim, 'Có khiếu nại mới cần theo dõi');
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, [part.artisanId]),
        {
          type: 'dispute.opened',
          title: 'Khách mua vừa gửi khiếu nại, hãy phản hồi trong 24 giờ',
          link: `/quan-ly/khieu-nai/${id}`,
        },
      );
      return this.viewOne(manager, id);
    });
  }

  async respond(
    user: AuthUser,
    id: string,
    version: number,
    action: 'accept' | 'contest',
    response: string,
  ) {
    return this.withClaim(id, async (manager, order, request, claim, part) => {
      await this.assertVendor(manager, user, claim, part);
      this.assertVersion(claim, version);
      if (action === 'contest') {
        await this.evidence(manager, VENDOR_EVIDENCE, id);
        await manager.update(
          DisputeEntity,
          { id },
          { status: 'under_mediation', vendorResponse: response, version: () => 'version + 1' },
        );
        await this.audit(manager, claim, 'under_mediation', user);
        await this.notifyCoordinators(manager, claim, 'Nhà vườn gửi phản hồi và ảnh đối chứng');
      } else {
        await this.factor.requireStepUp(user, manager);
        await manager.update(DisputeEntity, { id }, { vendorResponse: response });
        const verdict =
          claim.requestedRemedy === 'replacement_delivery' ? 'replacement' : claim.requestedRemedy;
        await this.verdict(
          manager,
          claim,
          user,
          verdict,
          claim.requestedRefundVnd ?? undefined,
          response,
        );
        await this.executeLocked(
          manager,
          order,
          request,
          await this.viewOne(manager, id),
          part,
          user,
        );
      }
      return this.viewOne(manager, id);
    });
  }

  /** Thiếu chi tiết của lần giao cũ thì không suy ra tiền hay số hàng để ra quyết định. */
  private assertReconciled(claim: View) {
    if (claim.shortRefundVnd === null)
      throw conflict(
        'Cần đối chiếu chứng từ từng dòng của phần giao thiếu trước khi xử lý quyết định.',
        'DELIVERY_ITEMS_REQUIRED',
      );
  }

  private async verdict(
    manager: EntityManager,
    claim: View,
    user: AuthUser,
    verdict: Verdict,
    amount: string | undefined,
    note: string,
  ) {
    this.assertReconciled(claim);
    if (verdict === 'replacement' && claim.replacementDueAt)
      throw conflict(
        'Lần giao bù trước đã quá hạn. Chỉ còn hoàn tiền hoặc bác khiếu nại.',
        'REPLACEMENT_NOT_ALLOWED',
      );
    const gross = BigInt(claim.subtotalVnd);
    const refund =
      verdict === 'full_refund' ? gross : verdict === 'partial_refund' ? BigInt(amount ?? 0) : 0n;
    if (verdict === 'partial_refund' && (refund <= 0n || refund > gross))
      throw unprocessable(
        'Số tiền hoàn phải lớn hơn 0 và không vượt giá trị phần hàng.',
        'INVALID_REFUND_AMOUNT',
      );
    await manager.update(
      DisputeEntity,
      { id: claim.id },
      {
        status: 'resolved',
        verdict,
        refundVnd: refund.toString(),
        verdictNote: note,
        verdictById: user.id,
        version: () => 'version + 1',
      },
    );
    await this.audit(manager, claim, 'resolved', user, note);
  }

  async mediate(
    user: AuthUser,
    id: string,
    version: number,
    verdict: Verdict,
    amount: string | undefined,
    note: string,
  ) {
    return this.withClaim(id, async (manager, _order, _request, claim) => {
      this.assertVersion(claim, version);
      if (claim.status !== 'under_mediation')
        throw conflict('Khiếu nại chưa ở giai đoạn hòa giải.');
      await this.verdict(manager, claim, user, verdict, amount, note);
      const finance = await manager.findBy(Account, {
        role: In([...FINANCE_ROLES]),
        status: 'active',
      });
      await this.notifications.notify(
        manager,
        finance.map((a) => a.id),
        {
          type: 'dispute.verdict',
          title: 'Có quyết định khiếu nại cần quyết toán',
          link: `/quan-tri/phan-anh/${id}`,
        },
      );
      return this.viewOne(manager, id);
    });
  }

  private async executeLocked(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    claim: View,
    part: Allocation,
    user: AuthUser,
  ) {
    if (claim.status !== 'resolved' || part.status !== 'disputed')
      throw conflict('Khiếu nại chưa có quyết định đủ điều kiện xử lý.');
    this.assertReconciled(claim);
    const round = claim.replacementDueAt ? 2 : 1;
    await this.payments.escrow.unfreeze(manager, part, claim.id, user.id, round);
    let replacementDueAt: Date | undefined;
    if (claim.verdict === 'replacement') {
      await this.shipments.replacement(manager, part, claim.id, user.id);
      replacementDueAt = new Date(this.clock.now().getTime() + REPLACEMENT_WINDOW_MS);
    } else {
      await this.fulfillment.settle(
        manager,
        order,
        request,
        part,
        BigInt(claim.refundVnd!),
        user.id,
      );
    }
    await manager.update(
      DisputeEntity,
      { id: claim.id },
      { status: 'closed', replacementDueAt, version: () => 'version + 1' },
    );
    await this.audit(manager, claim, 'closed', user);
    await this.notifications.notifyParties(
      manager,
      request.buyerId,
      await this.locker.accountIdsOf(manager, [part.artisanId]),
      {
        type: 'dispute.closed',
        title: replacementDueAt
          ? 'Khiếu nại được giao bù trong 48 giờ'
          : 'Khiếu nại đã có kết quả xử lý',
      },
      { buyer: `/khieu-nai/${claim.id}`, farm: `/quan-ly/khieu-nai/${claim.id}` },
    );
  }

  async execute(user: AuthUser, id: string, version: number) {
    return this.withClaim(id, async (manager, order, request, claim, part) => {
      await this.factor.requireStepUp(user, manager, true);
      this.assertVersion(claim, version);
      await this.executeLocked(manager, order, request, claim, part, user);
      return this.viewOne(manager, id);
    });
  }

  async list(user: AuthUser, side?: string) {
    if (side !== undefined && side !== 'buyer' && side !== 'farm')
      throw invalid({ as: ['Chọn bên mua hoặc nhà vườn.'] });
    const manager = this.database.manager;
    let farmId: string | null = null;
    const isMember = user.role === 'member';
    if (isMember) {
      // Thành viên thấy khiếu nại mình lập (bên mua) và khiếu nại gửi tới nhà vườn do mình làm chủ (bên bán).
      farmId = user.farm?.isOwner && user.farm.status === 'active' ? user.farm.id : null;
    } else if (!hasRole(user.role, COORDINATOR_ROLES) && !hasRole(user.role, FINANCE_ROLES))
      throw forbidden();
    return loadViews(
      manager,
      (query) => {
        if (isMember) {
          query.where("(d.buyerId = :buyerId OR (d.status <> 'draft' AND a.artisanId = :farmId))", {
            buyerId: user.id,
            farmId,
          });
          // Chỉ thu hẹp tập đã kiểm quyền, trước LIMIT để hai kênh không lấn nhau.
          if (side === 'buyer') query.andWhere('d.buyerId = :buyerId');
          if (side === 'farm') query.andWhere("a.artisanId = :farmId AND d.status <> 'draft'");
        } else query.where("d.status <> 'draft'");
      },
      100,
    );
  }

  async detail(user: AuthUser, id: string) {
    const manager = this.database.manager;
    const claim = await this.viewOne(manager, id);
    await this.assertRead(manager, user, claim);
    const canSeeEvidence = user.role === 'member' || hasRole(user.role, COORDINATOR_ROLES);
    const buyerPhotos = canSeeEvidence
      ? ((await this.media.forOwners(BUYER_EVIDENCE, [id])).get(id) ?? [])
      : [];
    const vendorPhotos = canSeeEvidence
      ? ((await this.media.forOwners(VENDOR_EVIDENCE, [id])).get(id) ?? [])
      : [];
    const history = await this.history.list(manager, 'dispute', id);
    return { ...claim, buyerPhotos, vendorPhotos, history };
  }

  async sweep() {
    const now = this.clock.now();
    const due = await this.database.getRepository(DisputeEntity).find({
      where: {
        allocationId: Not(IsNull()),
        status: 'awaiting_vendor_response',
        vendorResponseDueAt: LessThanOrEqual(now),
      },
      select: { id: true },
      order: { vendorResponseDueAt: 'ASC', id: 'ASC' },
      take: 100,
    });
    await sweepEach(
      [
        ...due.map(
          ({ id }) =>
            () =>
              this.escalate(id, now),
        ),
        () => this.sweepReplacements(now),
      ],
      (task) => task(),
    );
  }

  private escalate(id: string, now: Date) {
    return this.withClaim(id, async (manager, _order, _request, claim) => {
      if (claim.status !== 'awaiting_vendor_response' || claim.vendorResponseDueAt! > now) return;
      await manager.update(
        DisputeEntity,
        { id },
        { status: 'under_mediation', version: () => 'version + 1' },
      );
      await this.audit(
        manager,
        claim,
        'under_mediation',
        undefined,
        'Nhà vườn chưa phản hồi sau 24 giờ.',
      );
      await this.notifyCoordinators(manager, claim, 'Khiếu nại quá hạn phản hồi của nhà vườn');
    });
  }

  /** Quá hạn giao bù mà chuyến chưa bàn giao: hủy chuyến, mở lại khiếu nại và đóng băng ký quỹ. */
  private async sweepReplacements(now: Date) {
    const overdue = await this.database
      .getRepository(DisputeEntity)
      .createQueryBuilder('d')
      .innerJoin(Shipment, 's', 's.replacementDisputeId = d.id')
      .select('d.id', 'id')
      .where("d.status = 'closed'")
      .andWhere("d.verdict = 'replacement'")
      .andWhere('d.replacementDueAt <= :now', { now })
      .andWhere("s.status IN ('planned', 'in_transit')")
      .orderBy('d.replacementDueAt', 'ASC')
      .addOrderBy('d.id', 'ASC')
      .limit(100)
      .getRawMany<{ id: string }>();
    await sweepEach(overdue, ({ id }) =>
      this.withClaim(id, async (manager, order, request, claim, part) => {
        if (claim.status !== 'closed' || claim.verdict !== 'replacement') return;
        const shipment = await manager.findOneBy(Shipment, { replacementDisputeId: id });
        if (!shipment || !['planned', 'in_transit'].includes(shipment.status)) return;
        const reason = 'Quá hạn giao bù.';
        await manager.update(
          Shipment,
          { id: shipment.id },
          { status: 'cancelled', deliveryOtpHash: null, deliveryOtpSecret: null },
        );
        await this.history.record(manager, {
          entityType: 'shipment',
          entityId: shipment.id,
          from: shipment.status,
          to: 'cancelled',
          reason,
        });
        await manager.update(
          DisputeEntity,
          { id },
          {
            status: 'under_mediation',
            verdict: null,
            verdictNote: null,
            refundVnd: null,
            verdictById: null,
            version: () => 'version + 1',
          },
        );
        await this.audit(manager, claim, 'under_mediation', undefined, reason);
        await this.payments.escrow.freeze(manager, part, id, null, 2);
        await this.shipments.refreshOrder(manager, order, request);
        const title = `Quá hạn giao bù đơn ${request.code}, khiếu nại được mở lại`;
        await this.notifications.notify(manager, [request.buyerId], {
          type: 'dispute.reopened',
          title,
          link: `/khieu-nai/${id}`,
        });
        await this.notifications.notify(
          manager,
          await this.locker.accountIdsOf(manager, [part.artisanId]),
          { type: 'dispute.reopened', title, link: `/quan-ly/khieu-nai/${id}` },
        );
        await this.notifyCoordinators(manager, claim, title);
      }),
    );
  }
}
