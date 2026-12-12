import { allocationSubtotal } from '../payments/money.js';
import { disputeTransitions, type DisputeState } from './dispute-states.js';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { type DataSource, type EntityManager, In } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, notFound, unprocessable } from '../../common/http.js';
import { assertNotOwnFarm, resolveFarmProfile } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import { COORDINATOR_ROLES, FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { ShipmentsService } from '../logistics/shipments.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import { FulfillmentService } from '../orders/fulfillment.service.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { PaymentsService } from '../payments/payments.service.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';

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
}
interface View extends Dispute {
  orderId: string;
  orderCode: string;
  farmName: string;
  subtotalVnd: string;
}

const lookup = `SELECT d.*, a."orderId", q.code AS "orderCode", p.name AS "farmName",
     COALESCE(a."valuationVnd", a.quantity::bigint * a."unitPrice")::text AS "subtotalVnd"
     FROM disputes d JOIN allocations a ON a.id = d."allocationId" JOIN orders o ON o.id = a."orderId"
     JOIN quotation_requests q ON q.id = o."requestId" JOIN artisan_profiles p ON p.id = a."artisanId"`;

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
    const [row] = await manager.query<View[]>(`${lookup} WHERE d.id = $1`, [id]);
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
      const [assigned] = await manager.query(
        'SELECT id FROM shipments WHERE "allocationId" = $1 AND "shipperId" = $2 LIMIT 1',
        [claim.allocationId, user.id],
      );
      if (assigned) return;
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
      const [existing] = await manager.query<{ id: string; status: string }[]>(
        'SELECT id,status FROM disputes WHERE "allocationId" = $1 AND status <> \'closed\'',
        [part.id],
      );
      if (existing) throw conflict('Phần hàng đã có khiếu nại.', 'DISPUTE_EXISTS', existing);
      const max = allocationSubtotal(part);
      const amount = input.requestedRefundVnd && BigInt(input.requestedRefundVnd);
      if (input.requestedRemedy === 'partial_refund' && (!amount || amount > max))
        throw unprocessable(
          'Tiền yêu cầu hoàn phải lớn hơn 0 và không vượt giá trị phần hàng.',
          'INVALID_REFUND_AMOUNT',
        );
      const [draft] = await manager.query<Dispute[]>(
        `INSERT INTO disputes ("allocationId","buyerId",reason,"requestedRemedy","requestedRefundVnd",description,status)
         VALUES ($1,$2,$3,$4,$5,$6,'draft') RETURNING *`,
        [
          part.id,
          user.id,
          input.reason,
          input.requestedRemedy,
          input.requestedRemedy === 'partial_refund' ? input.requestedRefundVnd : null,
          input.description,
        ],
      );
      return draft;
    });
  }

  private async evidence(manager: EntityManager, ownerType: string, id: string) {
    const [row] = await manager.query<{ count: string }[]>(
      `SELECT count(*) FROM media_files WHERE "ownerType" = $1 AND "ownerId" = $2 AND visibility = 'private'`,
      [ownerType, id],
    );
    if (Number(row!.count) < 1 || Number(row!.count) > 6)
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
      await manager.query(
        `UPDATE disputes SET status = 'awaiting_vendor_response', "vendorResponseDueAt" = $2, version = version + 1 WHERE id = $1`,
        [id, due],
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
          link: '/quan-ly/khieu-nai',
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
        await manager.query(
          `UPDATE disputes SET status = 'under_mediation', "vendorResponse" = $2, version = version + 1 WHERE id = $1`,
          [id, response],
        );
        await this.audit(manager, claim, 'under_mediation', user);
        await this.notifyCoordinators(manager, claim, 'Nhà vườn gửi phản hồi và ảnh đối chứng');
      } else {
        await this.factor.requireStepUp(user, manager);
        await manager.query('UPDATE disputes SET "vendorResponse" = $2 WHERE id = $1', [
          id,
          response,
        ]);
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

  private async verdict(
    manager: EntityManager,
    claim: View,
    user: AuthUser,
    verdict: Verdict,
    amount: string | undefined,
    note: string,
  ) {
    const gross = BigInt(claim.subtotalVnd);
    const refund =
      verdict === 'full_refund' ? gross : verdict === 'partial_refund' ? BigInt(amount ?? 0) : 0n;
    if (verdict === 'partial_refund' && (refund <= 0n || refund > gross))
      throw unprocessable(
        'Số tiền hoàn phải lớn hơn 0 và không vượt giá trị phần hàng.',
        'INVALID_REFUND_AMOUNT',
      );
    await manager.query(
      `UPDATE disputes SET status = 'resolved', verdict = $2, "refundVnd" = $3, "verdictNote" = $4, "verdictById" = $5, version = version + 1 WHERE id = $1`,
      [claim.id, verdict, refund.toString(), note, user.id],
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
    await this.payments.escrow.unfreeze(manager, part, claim.id, user.id);
    if (claim.verdict === 'replacement') {
      await this.shipments.replacement(manager, part, claim.id, user.id);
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
    await manager.query(
      `UPDATE disputes SET status = 'closed', version = version + 1 WHERE id = $1`,
      [claim.id],
    );
    await this.audit(manager, claim, 'closed', user);
    await this.notifications.notify(
      manager,
      [request.buyerId, ...(await this.locker.accountIdsOf(manager, [part.artisanId]))],
      {
        type: 'dispute.closed',
        title: 'Khiếu nại đã có kết quả xử lý',
        link: '/khieu-nai',
      },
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

  async list(user: AuthUser) {
    const manager = this.database.manager;
    let where = "WHERE d.status <> 'draft'";
    const args: (string | null)[] = [];
    if (user.role === 'member') {
      // Thành viên thấy khiếu nại mình lập (bên mua) và khiếu nại gửi tới nhà vườn do mình làm chủ (bên bán).
      const farmId = user.farm?.isOwner && user.farm.status === 'active' ? user.farm.id : null;
      args.push(user.id, farmId);
      where = `WHERE (d."buyerId" = $1 OR (d.status <> 'draft' AND a."artisanId" = $2::uuid))`;
    } else if (!hasRole(user.role, COORDINATOR_ROLES) && !hasRole(user.role, FINANCE_ROLES))
      throw forbidden();
    return manager.query<View[]>(`${lookup} ${where} ORDER BY d."createdAt" DESC LIMIT 100`, args);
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
    const due = await this.database.query<{ id: string }[]>(
      `SELECT id FROM disputes WHERE "allocationId" IS NOT NULL AND status = 'awaiting_vendor_response' AND "vendorResponseDueAt" <= $1 ORDER BY "vendorResponseDueAt", id LIMIT 100`,
      [now],
    );
    for (const { id } of due) {
      await this.withClaim(id, async (manager, _order, _request, claim) => {
        if (claim.status !== 'awaiting_vendor_response' || claim.vendorResponseDueAt! > now) return;
        await manager.query(
          `UPDATE disputes SET status = 'under_mediation', version = version + 1 WHERE id = $1`,
          [id],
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
  }
}
