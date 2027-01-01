import { readQueries } from '../../common/queries.js';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, Not, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { sweepEach } from '../../common/sweep.js';
import { HistoryService } from '../../common/history.js';
import { conflict, invalid, notFound } from '../../common/http.js';
import { assertNotOwnFarm, resolveFarmProfile } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import { COORDINATOR_ROLES, FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';
import { Dispute, type DisputeReason, type DisputeVerdict } from '../disputes/dispute.entities.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import type {
  RetailClaimDto,
  RetailClaimResponseDto,
  RetailClaimVerdictDto,
} from './retail-disputes.dto.js';
import { RetailOrder } from './retail.entities.js';
import { RetailSettlementService, type RetailOrderRow } from './retail-settlement.service.js';
import { RetailService } from './retail.service.js';

const claimOwner = 'retail-dispute-buyer';
const counterOwner = 'retail-dispute-farm';
const RESPONSE_WINDOW = 24 * 60 * 60_000;
/** Khiếu nại của đơn bán lẻ: dòng `disputes` có `retailOrderId`. */
type Claim = Dispute & { retailOrderId: string };

@Injectable()
export class RetailDisputeService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly factor: TwoFactorService,
    private readonly accounting: RetailSettlementService,
    private readonly retail: RetailService,
  ) {
    for (const type of [claimOwner, counterOwner]) {
      media.register({
        type,
        visibility: 'private',
        maxImages: 5,
        assertView: async (user, id) => {
          if (!user) throw notFound();
          const manager = this.database.manager;
          const claim = await this.claim(manager, id);
          await this.assertView(
            manager,
            user,
            claim,
            await this.order(manager, claim.retailOrderId),
          );
        },
        assertManage: async (user, id) => {
          await this.assertMedia(this.database.manager, user, id, type);
        },
        lock: (manager, user, id) => this.assertMedia(manager, user, id, type, true),
      });
    }
  }

  private manager() {
    return writeManager() ?? this.database.manager;
  }
  private tx<T>(work: (manager: EntityManager) => Promise<T>) {
    const manager = writeManager();
    return manager ? work(manager) : this.database.transaction(work);
  }

  private async order(manager: EntityManager, id: string, lock = false) {
    const order = await manager.findOne(RetailOrder, {
      where: { id },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!order) throw notFound();
    return order;
  }

  private async claim(manager: EntityManager, id: string, lock = false) {
    const claim = await manager.findOne(Dispute, {
      where: { id, retailOrderId: Not(IsNull()) },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!claim) throw notFound();
    return claim as Claim;
  }

  private async locked<T>(
    id: string,
    work: (manager: EntityManager, order: RetailOrderRow, claim: Claim) => Promise<T>,
  ) {
    return this.tx(async (manager) => {
      const initial = await this.claim(manager, id);
      const order = await this.order(manager, initial.retailOrderId, true);
      return work(manager, order, await this.claim(manager, id, true));
    });
  }

  private async assertOwnerFarm(manager: EntityManager, user: AuthUser, order: RetailOrderRow) {
    if (
      user.role !== 'member' ||
      !user.farm ||
      (await resolveFarmProfile(manager, user)).profile.id !== order.artisanId
    )
      throw notFound();
  }

  private async assertView(
    manager: EntityManager,
    user: AuthUser,
    claim: Claim,
    order: RetailOrderRow,
  ) {
    if (user.id === claim.buyerId) return;
    if (claim.status === 'draft') throw notFound();
    if (hasRole(user.role, COORDINATOR_ROLES) || hasRole(user.role, FINANCE_ROLES)) return;
    await this.assertOwnerFarm(manager, user, order);
  }

  private async assertMedia(
    manager: EntityManager,
    user: AuthUser,
    id: string,
    type: string,
    lock = false,
  ) {
    const claim = await this.claim(manager, id, lock);
    if (type === claimOwner) {
      if (user.id !== claim.buyerId || claim.status !== 'draft') throw notFound();
    } else {
      await this.assertOwnerFarm(manager, user, await this.order(manager, claim.retailOrderId));
      if (
        claim.status !== 'awaiting_vendor_response' ||
        claim.vendorResponseDueAt! <= this.clock.now()
      )
        throw notFound();
    }
  }

  private assertState(claim: Claim, version: number, status: string) {
    if (claim.status !== status || claim.version !== version)
      throw conflict('Khiếu nại đã thay đổi.', 'DISPUTE_CHANGED');
  }

  /** Ghi các trường mới của khiếu nại và tăng `version` trong cùng một câu lệnh. */
  private async advance(
    manager: EntityManager,
    id: string,
    changes: QueryDeepPartialEntity<Dispute>,
  ) {
    await manager.update(Dispute, { id }, { ...changes, version: () => 'version + 1' });
  }

  private async audit(manager: EntityManager, claim: Claim, to: string, actorId: string | null) {
    await this.history.record(manager, {
      entityType: 'dispute',
      entityId: claim.id,
      from: claim.status,
      to,
      actorId,
    });
  }

  private async view(user: AuthUser, id: string) {
    const manager = this.manager();
    const claim = await this.claim(manager, id);
    const order = await this.order(manager, claim.retailOrderId);
    await this.assertView(manager, user, claim, order);
    const [buyer, farm, history, customer, garden] = await readQueries(
      manager,
      () => this.media.forOwners(claimOwner, [id]),
      () => this.media.forOwners(counterOwner, [id]),
      () => this.history.list(manager, 'dispute', id),
      () =>
        manager.findOneOrFail(Account, {
          select: { fullName: true },
          where: { id: claim.buyerId },
        }),
      () =>
        manager.findOneOrFail(ArtisanProfile, {
          select: { name: true },
          where: { id: order.artisanId },
        }),
    );
    return {
      ...claim,
      code: order.code,
      buyerName: customer.fullName,
      farmName: garden.name,
      totalVnd: order.totalVnd,
      buyerPhotos: buyer.get(id) ?? [],
      vendorPhotos: farm.get(id) ?? [],
      history,
    };
  }

  detail(user: AuthUser, id: string) {
    return this.view(user, id);
  }

  async list(user: AuthUser, side?: string) {
    if (side !== undefined && side !== 'buyer' && side !== 'farm')
      throw invalid({ as: ['Chọn bên mua hoặc nhà vườn.'] });
    const manager = this.database.manager;
    // Thành viên có thể vừa là người mua vừa là nhà vườn: gộp hai phía, phía nhà vườn không thấy bản nháp.
    const member = user.role === 'member';
    const farm = member && user.farm?.status === 'active' ? user.farm.id : null;
    const query = manager
      .createQueryBuilder(Dispute, 'd')
      .innerJoin(RetailOrder, 'o', 'o.id = d.retailOrderId')
      .innerJoin(Account, 'buyer', 'buyer.id = d.buyerId')
      .innerJoin(ArtisanProfile, 'garden', 'garden.id = o.artisanId')
      .select([
        'd.id AS id',
        'd.status AS status',
        'd.description AS description',
        'o.code AS code',
      ])
      .addSelect('buyer.fullName', 'buyerName')
      .addSelect('garden.name', 'farmName')
      .addSelect('d.vendorResponseDueAt', 'vendorResponseDueAt')
      .addSelect('d.createdAt', 'createdAt')
      .where(
        !member
          ? "d.status <> 'draft'"
          : farm
            ? "(d.buyerId = :userId OR (o.artisanId = :farm AND d.status <> 'draft'))"
            : 'd.buyerId = :userId',
        { userId: user.id, farm },
      );
    if (member && side === 'buyer') query.andWhere('d.buyerId = :userId');
    if (member && side === 'farm') query.andWhere("o.artisanId = :farm AND d.status <> 'draft'");
    const items = await query
      .orderBy('d.createdAt', 'DESC')
      .addOrderBy('d.id', 'ASC')
      .limit(100)
      .getRawMany<{
        id: string;
        status: string;
        description: string;
        code: string;
        buyerName: string;
        farmName: string;
        createdAt: Date;
        vendorResponseDueAt: Date | null;
      }>();
    return { items };
  }

  async draft(user: AuthUser, id: string, dto: RetailClaimDto) {
    const claimId = await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      if (order.buyerId !== user.id) throw notFound();
      assertNotOwnFarm(user, order.artisanId);
      this.assertWindow(order);
      const existing = await manager.findOne(Dispute, {
        select: { id: true },
        where: { retailOrderId: id, status: Not('closed') },
      });
      if (existing) return existing.id;
      const amount = this.refund(order, dto.requestedRemedy, dto.requestedRefundVnd);
      const inserted = await manager.insert(Dispute, {
        retailOrderId: id,
        buyerId: user.id,
        reason: dto.reason as DisputeReason,
        requestedRemedy: dto.requestedRemedy,
        requestedRefundVnd: dto.requestedRemedy === 'partial_refund' ? amount.toString() : null,
        description: dto.description,
        status: 'draft',
      });
      const claimId = (inserted.identifiers[0] as { id: string }).id;
      await this.history.record(manager, {
        entityType: 'dispute',
        entityId: claimId,
        from: null,
        to: 'draft',
        actorId: user.id,
      });
      return claimId;
    });
    return this.view(user, claimId);
  }

  private assertWindow(order: RetailOrderRow) {
    if (
      order.status !== 'delivered' ||
      !order.inspectionEndsAt ||
      order.inspectionEndsAt <= this.clock.now()
    )
      throw conflict('Đơn đã hết hạn khiếu nại hoặc không ở bước kiểm nhận.', 'INSPECTION_CLOSED');
  }

  async submit(user: AuthUser, id: string, version: number) {
    await this.locked(id, async (manager, order, claim) => {
      if (claim.buyerId !== user.id) throw notFound();
      this.assertState(claim, version, 'draft');
      this.assertWindow(order);
      if (!(await this.media.countFor(claimOwner, id)))
        throw invalid({ photos: ['Cần ảnh minh chứng.'] });
      await this.accounting.freeze(manager, order, user.id);
      await this.accounting.transition(manager, order, 'disputed', user.id);
      await this.advance(manager, id, {
        status: 'awaiting_vendor_response',
        vendorResponseDueAt: new Date(this.clock.now().getTime() + RESPONSE_WINDOW),
      });
      await this.audit(manager, claim, 'awaiting_vendor_response', user.id);
      const { accountId } = await manager.findOneOrFail(ArtisanProfile, {
        select: { accountId: true },
        where: { id: order.artisanId },
      });
      await this.notifications.notify(manager, [accountId], {
        type: 'retail_dispute.opened',
        title: 'Có khiếu nại đơn bán lẻ',
        link: '/khieu-nai/ban-le/' + id,
      });
      await this.notifications.notifyAdmins(
        manager,
        {
          type: 'retail_dispute.opened',
          title: 'Có khiếu nại đơn bán lẻ mới cần theo dõi',
          link: '/khieu-nai/ban-le/' + id,
        },
        COORDINATOR_ROLES,
      );
    });
    return this.view(user, id);
  }

  private refund(order: RetailOrderRow, verdict: string, amount?: string | null) {
    const maximum = BigInt(order.totalVnd);
    if (verdict === 'full_refund') return maximum;
    if (verdict === 'rejected') return 0n;
    const partial = BigInt(amount ?? 0);
    if (partial <= 0n || partial >= maximum)
      throw invalid({ refundVnd: ['Nhập số tiền lớn hơn 0 và nhỏ hơn tổng đơn.'] });
    return partial;
  }

  async respond(user: AuthUser, id: string, dto: RetailClaimResponseDto) {
    await this.locked(id, async (manager, order, claim) => {
      await this.assertOwnerFarm(manager, user, order);
      this.assertState(claim, dto.version, 'awaiting_vendor_response');
      if (claim.vendorResponseDueAt! <= this.clock.now()) throw conflict('Đã hết hạn phản hồi.');
      if (dto.action === 'accept') {
        await this.factor.requireStepUp(user, manager);
        const refund = this.refund(order, claim.requestedRemedy, claim.requestedRefundVnd);
        await this.advance(manager, id, {
          status: 'closed',
          vendorResponse: dto.response,
          verdict: claim.requestedRemedy as DisputeVerdict,
          refundVnd: refund.toString(),
          verdictById: user.id,
        });
        await this.retail.complete(manager, order, user.id, refund);
        await this.audit(manager, claim, 'closed', user.id);
      } else {
        if (!(await this.media.countFor(counterOwner, id)))
          throw invalid({ photos: ['Cần ảnh đối chứng.'] });
        await this.advance(manager, id, {
          status: 'under_mediation',
          vendorResponse: dto.response,
        });
        await this.audit(manager, claim, 'under_mediation', user.id);
        await this.notifications.notifyAdmins(
          manager,
          {
            type: 'retail_dispute.contested',
            title: 'Khiếu nại bán lẻ chờ hòa giải',
            link: '/khieu-nai/ban-le/' + id,
          },
          COORDINATOR_ROLES,
        );
      }
    });
    return this.view(user, id);
  }

  async verdict(user: AuthUser, id: string, dto: RetailClaimVerdictDto) {
    await this.locked(id, async (manager, order, claim) => {
      this.assertState(claim, dto.version, 'under_mediation');
      const refund = this.refund(order, dto.verdict, dto.refundVnd);
      await this.advance(manager, id, {
        status: 'resolved',
        verdict: dto.verdict as DisputeVerdict,
        refundVnd: refund.toString(),
        verdictNote: dto.note,
        verdictById: user.id,
      });
      await this.audit(manager, claim, 'resolved', user.id);
      await this.notifications.notifyAdmins(
        manager,
        {
          type: 'retail_dispute.verdict',
          title: 'Có quyết định khiếu nại bán lẻ cần quyết toán',
          link: '/khieu-nai/ban-le/' + id,
        },
        FINANCE_ROLES,
      );
    });
    return this.view(user, id);
  }

  async settle(user: AuthUser, id: string, version: number) {
    await this.locked(id, async (manager, order, claim) => {
      this.assertState(claim, version, 'resolved');
      await this.factor.requireStepUp(user, manager, true);
      await this.retail.complete(manager, order, user.id, BigInt(claim.refundVnd!));
      await this.advance(manager, id, { status: 'closed' });
      await this.audit(manager, claim, 'closed', user.id);
    });
    return this.view(user, id);
  }

  async sweep() {
    const now = this.clock.now();
    const due = await this.database.getRepository(Dispute).find({
      select: { id: true },
      where: {
        retailOrderId: Not(IsNull()),
        status: 'awaiting_vendor_response',
        vendorResponseDueAt: LessThanOrEqual(now),
      },
      order: { vendorResponseDueAt: 'ASC', id: 'ASC' },
      take: 100,
    });
    await sweepEach(due, ({ id }) =>
      this.locked(id, async (manager, _order, claim) => {
        if (claim.status !== 'awaiting_vendor_response' || claim.vendorResponseDueAt! > now) return;
        await this.advance(manager, id, { status: 'under_mediation' });
        await this.audit(manager, claim, 'under_mediation', null);
        await this.notifications.notifyAdmins(
          manager,
          {
            type: 'retail_dispute.expired',
            title: 'Khiếu nại bán lẻ quá hạn phản hồi',
            link: '/khieu-nai/ban-le/' + id,
          },
          COORDINATOR_ROLES,
        );
      }),
    );
  }
}
