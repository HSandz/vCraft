import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, invalid, notFound } from '../../common/http.js';
import { assertNotOwnFarm, resolveFarmProfile } from '../artisans/farm-access.js';
import { COORDINATOR_ROLES, FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import type {
  RetailClaimDto,
  RetailClaimResponseDto,
  RetailClaimVerdictDto,
} from './retail-disputes.dto.js';
import { RetailSettlementService, type RetailOrderRow } from './retail-settlement.service.js';
import { RetailService } from './retail.service.js';

const claimOwner = 'retail-dispute-buyer';
const counterOwner = 'retail-dispute-farm';
const RESPONSE_WINDOW = 24 * 60 * 60_000;
interface Claim {
  id: string;
  retailOrderId: string;
  buyerId: string;
  status: string;
  version: number;
  description: string;
  requestedRemedy: 'full_refund' | 'partial_refund';
  requestedRefundVnd: string | null;
  refundVnd: string | null;
  vendorResponseDueAt: Date | null;
}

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
    const [order] = await manager.query<RetailOrderRow[]>(
      'SELECT * FROM retail_orders WHERE id = $1' + (lock ? ' FOR UPDATE' : ''),
      [id],
    );
    if (!order) throw notFound();
    return order;
  }

  private async claim(manager: EntityManager, id: string, lock = false) {
    const [claim] = await manager.query<Claim[]>(
      'SELECT * FROM disputes WHERE id = $1 AND "retailOrderId" IS NOT NULL' +
        (lock ? ' FOR UPDATE' : ''),
      [id],
    );
    if (!claim) throw notFound();
    return claim;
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
    const [buyer, farm, history] = await Promise.all([
      this.media.forOwners(claimOwner, [id]),
      this.media.forOwners(counterOwner, [id]),
      this.history.list(manager, 'dispute', id),
    ]);
    return {
      ...claim,
      code: order.code,
      totalVnd: order.totalVnd,
      buyerPhotos: buyer.get(id) ?? [],
      vendorPhotos: farm.get(id) ?? [],
      history,
    };
  }

  detail(user: AuthUser, id: string) {
    return this.view(user, id);
  }

  async list(user: AuthUser) {
    const manager = this.database.manager;
    // Thành viên có thể vừa là người mua vừa là nhà vườn: gộp hai phía, phía nhà vườn không thấy bản nháp.
    const member = user.role === 'member';
    const farm = member && user.farm ? (await resolveFarmProfile(manager, user)).profile.id : null;
    const predicate = !member
      ? "d.status <> 'draft'"
      : farm
        ? '(d."buyerId" = $1 OR (o."artisanId" = $2 AND d.status <> \'draft\'))'
        : 'd."buyerId" = $1';
    const params = !member ? [] : farm ? [user.id, farm] : [user.id];
    const items = await manager.query(
      `SELECT d.id,d.status,d.description,o.code FROM disputes d JOIN retail_orders o ON o.id = d."retailOrderId"
        WHERE ${predicate} ORDER BY d."createdAt" DESC,d.id LIMIT 100`,
      params,
    );
    return { items };
  }

  async draft(user: AuthUser, id: string, dto: RetailClaimDto) {
    const claimId = await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      if (order.buyerId !== user.id) throw notFound();
      assertNotOwnFarm(user, order.artisanId);
      this.assertWindow(order);
      const [existing] = await manager.query<{ id: string }[]>(
        `SELECT id FROM disputes WHERE "retailOrderId" = $1 AND status <> 'closed'`,
        [id],
      );
      if (existing) return existing.id;
      const amount = this.refund(order, dto.requestedRemedy, dto.requestedRefundVnd);
      const [claim] = await manager.query<{ id: string }[]>(
        `INSERT INTO disputes ("retailOrderId","buyerId",reason,"requestedRemedy","requestedRefundVnd",description,status)
         VALUES ($1,$2,$3,$4,$5,$6,'draft') RETURNING id`,
        [
          id,
          user.id,
          dto.reason,
          dto.requestedRemedy,
          dto.requestedRemedy === 'partial_refund' ? amount.toString() : null,
          dto.description,
        ],
      );
      await this.history.record(manager, {
        entityType: 'dispute',
        entityId: claim!.id,
        from: null,
        to: 'draft',
        actorId: user.id,
      });
      return claim!.id;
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
      await manager.query(
        `UPDATE disputes SET status = 'awaiting_vendor_response', "vendorResponseDueAt" = $2, version = version + 1 WHERE id = $1`,
        [id, new Date(this.clock.now().getTime() + RESPONSE_WINDOW)],
      );
      await this.audit(manager, claim, 'awaiting_vendor_response', user.id);
      const [{ accountId }] = await manager.query(
        'SELECT "accountId" FROM artisan_profiles WHERE id = $1',
        [order.artisanId],
      );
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
        await manager.query(
          `UPDATE disputes SET status = 'closed', "vendorResponse" = $2, verdict = $3, "refundVnd" = $4,
            "verdictById" = $5, version = version + 1 WHERE id = $1`,
          [id, dto.response, claim.requestedRemedy, refund.toString(), user.id],
        );
        await this.retail.complete(manager, order, user.id, refund);
        await this.audit(manager, claim, 'closed', user.id);
      } else {
        if (!(await this.media.countFor(counterOwner, id)))
          throw invalid({ photos: ['Cần ảnh đối chứng.'] });
        await manager.query(
          `UPDATE disputes SET status = 'under_mediation', "vendorResponse" = $2, version = version + 1 WHERE id = $1`,
          [id, dto.response],
        );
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
      await manager.query(
        `UPDATE disputes SET status = 'resolved', verdict = $2, "refundVnd" = $3, "verdictNote" = $4,
          "verdictById" = $5, version = version + 1 WHERE id = $1`,
        [id, dto.verdict, refund.toString(), dto.note, user.id],
      );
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
      await manager.query(
        "UPDATE disputes SET status = 'closed', version = version + 1 WHERE id = $1",
        [id],
      );
      await this.audit(manager, claim, 'closed', user.id);
    });
    return this.view(user, id);
  }

  async sweep() {
    const now = this.clock.now();
    const due = await this.database.query<{ id: string }[]>(
      `SELECT id FROM disputes WHERE "retailOrderId" IS NOT NULL AND status = 'awaiting_vendor_response'
       AND "vendorResponseDueAt" <= $1 ORDER BY "vendorResponseDueAt",id LIMIT 100`,
      [now],
    );
    for (const { id } of due)
      await this.locked(id, async (manager, _order, claim) => {
        if (claim.status !== 'awaiting_vendor_response' || claim.vendorResponseDueAt! > now) return;
        await manager.query(
          "UPDATE disputes SET status = 'under_mediation', version = version + 1 WHERE id = $1",
          [id],
        );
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
      });
  }
}
