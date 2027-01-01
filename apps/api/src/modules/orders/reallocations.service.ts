import { readQueries } from '../../common/queries.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { EscrowService } from '../payments/escrow.service.js';
import { commitSideEffect, transactionRepository } from '../operations/idempotency.js';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, Not } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { sweepEach } from '../../common/sweep.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { assertTradingFarms, resolveFarmProfile } from '../artisans/farm-access.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Bid, QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { unitName } from '../quotations/request-format.js';
import { isRequesterFarm, requesterFarmIds } from './own-farm.js';
import { trimBatchLinksToQuantity } from './batch-capacity.js';
import { Allocation, Order } from './order.entities.js';
import { ReallocationProposal } from './reallocation.entity.js';
import {
  buyerMustConfirm,
  checkReallocation,
  fullyConfirmed,
  maxMovable,
  valueDelta,
} from './reallocation-rules.js';
import type { ReallocationProblem, ReallocationSnapshot } from './reallocation-rules.js';
import { applyReallocationDelta } from './valuation.js';

/** Lý do ghi ở phần nguồn khi toàn bộ số lượng đã chuyển đi (QT-PB-18): phần Đã hủy, số lượng 0, không tính là thiếu. */
export const FULL_MOVE_REASON = 'Đã điều phối sang nhà vườn khác';

type Who = 'receiver' | 'buyer';
export type ReallocationAudience = 'admin' | 'buyer' | 'receiver';
const audienceOf = (who: Who): ReallocationAudience => who;

/**
 * Điều phối lại số lượng giữa các nhà vườn sau khi khách đã chấp nhận (QT-PB-18, QĐ-18).
 *
 * Luồng: BQL lập đề nghị Chờ xác nhận → nhà vườn nhận xác nhận (và khách mua nếu tổng giá trị đơn tăng) → áp
 * dụng trong một giao dịch. Mọi lệnh ghi chạy dưới khóa dòng yêu cầu gốc (cũng là khóa mà bắt đầu, giao, hủy
 * phần dùng), nên một xác nhận tranh với nhà vườn ghi nhận đã giao tuần tự hóa: bên ghi sau đọc lại phần đã
 * đổi. Mọi điều kiện của bước lập được kiểm tra lại trên dữ liệu hiện tại ngay trước khi áp dụng; điều kiện
 * không còn đúng thì đề nghị chuyển sang Hết hiệu lực (ghi lại rồi mới báo lỗi 409, nên không bị hoàn tác).
 * Số lượng đặt của đơn không bao giờ đổi; tổng số lượng các phần (kể cả phần đã hủy) vẫn bằng số lượng đặt.
 */
@Injectable()
export class ReallocationsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ReallocationProposal)
    private readonly proposals: Repository<ReallocationProposal>,
    @InjectRepository(Allocation) private readonly allocations: Repository<Allocation>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(Bid) private readonly bids: Repository<Bid>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    private readonly locker: RequestLocker,
    private readonly notifications: NotificationsService,
    private readonly history: HistoryService,
    private readonly clock: Clock,
    private readonly escrow: EscrowService,
  ) {}

  // ---------- đọc dữ liệu hiện tại để kiểm tra điều kiện ----------

  private async snapshot(
    manager: EntityManager,
    request: QuotationRequest,
    source: Allocation,
    bid: Bid | null,
    receiverArtisanId: string,
  ): Promise<ReallocationSnapshot> {
    const profile = await manager
      .getRepository(ArtisanProfile)
      .findOneBy({ id: receiverArtisanId });
    const account = profile
      ? await manager.getRepository(Account).findOneBy({ id: profile.accountId })
      : null;
    if (await isRequesterFarm(manager, request.buyerId, receiverArtisanId)) {
      throw forbidden('Không thể chuyển phần việc sang nhà vườn của chính khách mua.', 'OWN_FARM');
    }
    const held = (
      await manager.getRepository(Allocation).findBy({
        orderId: source.orderId,
        artisanId: receiverArtisanId,
        status: Not('cancelled'),
      })
    ).reduce((sum, a) => sum + a.quantity, 0);
    return {
      requestStatus: request.status,
      source: { artisanId: source.artisanId, status: source.status, quantity: source.quantity },
      receiver: {
        artisanId: receiverArtisanId,
        accountActive: account?.status === 'active' && profile?.status === 'active',
        profilePublic: profile?.publicReady === true,
        bid: bid ? { ...bid } : null,
        held,
      },
    };
  }

  /** Lỗi theo loại: trạng thái đơn/phần là xung đột 409, còn nhà vườn nhận và số lượng là lỗi trường 422. */
  private reject(problem: ReallocationProblem) {
    if (problem.kind === 'order') {
      return conflict(problem.message, 'ORDER_CLOSED');
    }
    if (problem.kind === 'source') return conflict(problem.message, 'ALLOCATION_NOT_REALLOCATABLE');
    return invalid({ [problem.kind === 'receiver' ? 'bidId' : 'quantity']: [problem.message] });
  }

  // ---------- BQL: ứng viên, lập, rút ----------

  /** Nhà vườn đủ điều kiện nhận một phần số lượng của phần này (bước 1 của QT-PB-18). */
  async candidates(allocationId: string) {
    const source = await transactionRepository(this.allocations).findOneBy({ id: allocationId });
    if (!source) throw notFound('Không tìm thấy phần việc.');
    const order = await transactionRepository(this.orders).findOneByOrFail({ id: source.orderId });
    const request = await transactionRepository(this.requests).findOneByOrFail({
      id: order.requestId,
    });
    const now = this.clock.now();
    const baseProblem = checkReallocation(
      {
        requestStatus: request.status,
        source: { artisanId: source.artisanId, status: source.status, quantity: source.quantity },
        receiver: { artisanId: '', accountActive: true, profilePublic: true, bid: null, held: 0 },
      },
      1,
      now,
    );
    const stateProblem =
      baseProblem && (baseProblem.kind === 'order' || baseProblem.kind === 'source')
        ? baseProblem.message
        : null;
    if (stateProblem) {
      return {
        allocationId,
        quantity: source.quantity,
        unitPrice: source.unitPrice,
        eligible: false,
        reason: stateProblem,
        items: [],
      };
    }
    const bids = await transactionRepository(this.bids).findBy({ requestId: request.id });
    const ownFarms = await requesterFarmIds(this.dataSource.manager, request.buyerId, [
      ...new Set(bids.map((b) => b.artisanId)),
    ]);
    const nonSourceBids = bids.filter(
      (b) => b.artisanId !== source.artisanId && !ownFarms.has(b.artisanId),
    );
    const candidateIds = [...new Set(nonSourceBids.map((b) => b.artisanId))];
    const [profiles, orderAllocations] = await Promise.all([
      candidateIds.length
        ? transactionRepository(this.profiles).findBy({ id: In(candidateIds) })
        : [],
      transactionRepository(this.allocations).findBy({
        orderId: source.orderId,
        status: Not('cancelled'),
      }),
    ]);
    const accountIds = [...new Set(profiles.map((p) => p.accountId))];
    const accounts = accountIds.length
      ? await this.dataSource.getRepository(Account).findBy({ id: In(accountIds) })
      : [];
    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const heldMap = new Map<string, number>();
    for (const allocation of orderAllocations) {
      heldMap.set(
        allocation.artisanId,
        (heldMap.get(allocation.artisanId) ?? 0) + allocation.quantity,
      );
    }
    const items: {
      bidId: string;
      artisan: { slug: string; name: string };
      unitPrice: number;
      deliverableOn: string;
      validUntil: string;
      bidQuantity: number;
      held: number;
      maxQuantity: number;
    }[] = [];
    for (const bid of nonSourceBids) {
      const profile = profileMap.get(bid.artisanId);
      const account = profile ? accountMap.get(profile.accountId) : null;
      const snap: ReallocationSnapshot = {
        requestStatus: request.status,
        source: { artisanId: source.artisanId, status: source.status, quantity: source.quantity },
        receiver: {
          artisanId: bid.artisanId,
          accountActive: account?.status === 'active' && profile?.status === 'active',
          profilePublic: profile?.publicReady === true,
          bid: { ...bid },
          held: heldMap.get(bid.artisanId) ?? 0,
        },
      };
      if (checkReallocation(snap, 1, now) || !profile) continue;
      items.push({
        bidId: bid.id,
        artisan: { slug: profile.slug, name: profile.name },
        unitPrice: bid.unitPrice,
        deliverableOn: bid.deliverableOn,
        validUntil: bid.validUntil,
        bidQuantity: bid.quantity,
        held: snap.receiver.held,
        maxQuantity: maxMovable(snap),
      });
    }
    return {
      allocationId,
      quantity: source.quantity,
      unitPrice: source.unitPrice,
      eligible: true,
      reason: null,
      items,
    };
  }

  async propose(
    admin: AuthUser,
    allocationId: string,
    dto: { bidId: string; quantity: number; reason: string },
  ) {
    const pre = await transactionRepository(this.allocations).findOneBy({ id: allocationId });
    if (!pre) throw notFound('Không tìm thấy phần việc.');
    const order = await transactionRepository(this.orders).findOneByOrFail({ id: pre.orderId });
    const result = await this.locker.run(order.requestId, async (manager, request) => {
      const source = await manager
        .getRepository(Allocation)
        .findOne({ where: { id: allocationId }, lock: { mode: 'pessimistic_write' } });
      if (!source) throw notFound('Không tìm thấy phần việc.');
      if (source.valuationVnd !== null)
        throw conflict('Phần việc này cần điều phối theo từng dòng hoa.', 'MULTI_LINE_REQUIRED');
      await this.settlePendingInTransaction(manager, request);
      // Trả lỗi nghiệp vụ sau khi giao dịch đã ghi nhận các đề nghị hết hiệu lực.
      const bid = await manager
        .getRepository(Bid)
        .findOneBy({ id: dto.bidId, requestId: request.id });
      if (!bid) return invalid({ bidId: ['Chào giá không thuộc yêu cầu của đơn này.'] });
      const snap = await this.snapshot(manager, request, source, bid, bid.artisanId);
      const now = this.clock.now();
      const problem = checkReallocation(snap, dto.quantity, now);
      if (problem && (problem.kind === 'order' || problem.kind === 'source'))
        return this.reject(problem);
      const open = await manager
        .getRepository(ReallocationProposal)
        .findOneBy({ sourceAllocationId: source.id, status: 'pending' });
      if (open) {
        return conflict(
          'Phần này đã có một đề nghị điều phối lại đang chờ xác nhận. Hãy rút đề nghị đó trước khi lập đề nghị mới.',
          'REALLOCATION_OPEN',
          { id: open.id },
        );
      }
      if (problem) return this.reject(problem);
      const delta = valueDelta(dto.quantity, source.unitPrice, bid.unitPrice);
      const created = await manager.getRepository(ReallocationProposal).save(
        manager.getRepository(ReallocationProposal).create({
          orderId: order.id,
          requestId: request.id,
          sourceAllocationId: source.id,
          receiverArtisanId: bid.artisanId,
          receiverBidId: bid.id,
          quantity: dto.quantity,
          unitPrice: bid.unitPrice,
          committedOn: bid.deliverableOn,
          reason: dto.reason,
          status: 'pending',
          buyerRequired: buyerMustConfirm(delta),
          valueDelta: delta,
          createdById: admin.id,
        }),
      );
      await this.history.record(manager, {
        entityType: 'reallocation',
        entityId: created.id,
        from: null,
        to: 'pending',
        actorId: admin.id,
        reason: dto.reason,
      });
      const unit = unitName(request.unit ?? '');
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, [bid.artisanId]),
        {
          type: 'reallocation.proposed',
          title: `BQL đề nghị bạn nhận thêm ${dto.quantity.toLocaleString('vi-VN')} ${unit}`,
          body: `Đơn ${request.code}. Giá và ngày giao theo chào giá của bạn. Hãy xác nhận hoặc từ chối.`,
          link: '/quan-ly/phan-viec',
        },
      );
      if (created.buyerRequired) {
        await this.notifications.notify(manager, [request.buyerId], {
          type: 'reallocation.needs_buyer',
          title: `BQL đề nghị điều phối lại đơn "${request.title}", cần bạn xác nhận`,
          body: 'Tổng giá trị đơn sẽ tăng nên cần khách mua đồng ý.',
          link: `/don-hang/${order.id}`,
        });
      }
      return created.id;
    });
    if (typeof result !== 'string') throw result;
    return this.viewOne(result, 'admin');
  }

  async withdraw(admin: AuthUser, id: string, version: number) {
    const pre = await this.loadOr404(id);
    const lapse = await this.locker.run(pre.requestId, async (manager, request) => {
      const proposal = await this.lockProposal(manager, id);
      if (proposal.status === 'pending') {
        const evaluation = await this.evaluateOrExpire(manager, request, proposal, true);
        if (!evaluation.ok) return evaluation.reason;
      }
      await this.assertPending(proposal, version, 'admin');
      proposal.status = 'withdrawn';
      proposal.decidedAt = this.clock.now();
      proposal.version += 1;
      await manager.getRepository(ReallocationProposal).save(proposal);
      await this.history.record(manager, {
        entityType: 'reallocation',
        entityId: proposal.id,
        from: 'pending',
        to: 'withdrawn',
        actorId: admin.id,
      });
      const receiver = await this.locker.accountIdsOf(manager, [proposal.receiverArtisanId]);
      await this.notifications.notify(manager, receiver, {
        type: 'reallocation.withdrawn',
        title: `BQL đã rút đề nghị điều phối lại của đơn ${request.code}`,
        link: '/quan-ly/phan-viec',
      });
      if (proposal.buyerRequired) {
        await this.notifications.notify(manager, [request.buyerId], {
          type: 'reallocation.withdrawn',
          title: `BQL đã rút đề nghị điều phối lại của đơn ${request.code}`,
          link: `/don-hang/${proposal.orderId}`,
        });
      }
      return null;
    });
    if (lapse !== null) {
      throw commitSideEffect(
        conflict(lapse, 'REALLOCATION_LAPSED', await this.viewOne(id, 'admin')),
      );
    }
    return this.viewOne(id, 'admin');
  }

  // ---------- nhà vườn nhận và khách mua: xác nhận, từ chối ----------

  /** Người gọi là nhà vườn nhận hay khách mua của đơn; người khác bị từ chối (kiểm tra chủ sở hữu ở backend). */
  private async who(user: AuthUser, proposal: ReallocationProposal): Promise<Who> {
    if (user.role !== 'member') throw forbidden();
    if (user.farm?.status === 'active' && user.farm.id === proposal.receiverArtisanId) {
      return 'receiver';
    }
    const request = await transactionRepository(this.requests).findOneByOrFail({
      id: proposal.requestId,
    });
    if (request.buyerId !== user.id) throw forbidden();
    return 'buyer';
  }

  async accept(user: AuthUser, id: string, version: number) {
    const pre = await this.loadOr404(id);
    const who = await this.who(user, pre);
    let lapse: string | null = null;
    await this.locker.run(pre.requestId, async (manager, request) => {
      const proposal = await this.lockProposal(manager, id);
      await this.assertPending(proposal, version, audienceOf(who));
      if (who === 'buyer' && !proposal.buyerRequired) {
        throw conflict(
          'Đề nghị này không làm tăng tổng giá trị đơn nên không cần khách mua xác nhận.',
          'BUYER_NOT_REQUIRED',
          await this.viewOne(id, 'buyer'),
        );
      }
      const evaluation = await this.evaluateOrExpire(manager, request, proposal, true);
      if (!evaluation.ok) {
        lapse = evaluation.reason;
        return;
      }
      const { source, bid } = evaluation;
      const now = this.clock.now();
      if (who === 'receiver') proposal.receiverConfirmedAt = now;
      else proposal.buyerConfirmedAt = now;
      proposal.version += 1;
      await this.history.record(manager, {
        entityType: 'reallocation',
        entityId: proposal.id,
        from: 'pending',
        to: 'pending',
        actorId: user.id,
        reason: who === 'receiver' ? 'Nhà vườn nhận đã xác nhận' : 'Khách mua đã xác nhận',
      });
      if (fullyConfirmed(proposal)) {
        await this.apply(manager, request, proposal, source, bid);
      }
      await manager.getRepository(ReallocationProposal).save(proposal);
    });
    if (lapse) {
      throw commitSideEffect(
        conflict(lapse, 'REALLOCATION_LAPSED', await this.viewOne(id, audienceOf(who))),
      );
    }
    return this.viewOne(id, who === 'receiver' ? 'receiver' : 'buyer');
  }

  async decline(user: AuthUser, id: string, version: number, reason: string | null) {
    const pre = await this.loadOr404(id);
    const who = await this.who(user, pre);
    let lapse: string | null = null;
    await this.locker.run(pre.requestId, async (manager, request) => {
      const proposal = await this.lockProposal(manager, id);
      await this.assertPending(proposal, version, audienceOf(who));
      if (who === 'buyer' && !proposal.buyerRequired) {
        throw conflict(
          'Đề nghị này không làm tăng tổng giá trị đơn nên khách mua không cần xác nhận hay từ chối.',
          'BUYER_NOT_REQUIRED',
        );
      }
      const evaluation = await this.evaluateOrExpire(manager, request, proposal, true);
      if (!evaluation.ok) {
        lapse = evaluation.reason;
        return;
      }
      proposal.status = 'declined';
      proposal.declinedBy = who;
      proposal.declineReason = reason;
      proposal.decidedAt = this.clock.now();
      proposal.version += 1;
      await manager.getRepository(ReallocationProposal).save(proposal);
      await this.history.record(manager, {
        entityType: 'reallocation',
        entityId: proposal.id,
        from: 'pending',
        to: 'declined',
        actorId: user.id,
        reason,
      });
      await this.notifications.notifyAdmins(
        manager,
        {
          type: 'reallocation.declined',
          title: `${who === 'receiver' ? 'Nhà vườn nhận' : 'Khách mua'} từ chối đề nghị điều phối lại đơn ${request.code}`,
          body: reason ?? undefined,
          link: `/quan-tri/don-hang/${proposal.orderId}`,
        },
        COORDINATOR_ROLES,
      );
    });
    if (lapse) {
      throw commitSideEffect(
        conflict(lapse, 'REALLOCATION_LAPSED', await this.viewOne(id, audienceOf(who))),
      );
    }
    return this.viewOne(id, who === 'receiver' ? 'receiver' : 'buyer');
  }

  // ---------- áp dụng ----------

  /**
   * Áp dụng một đề nghị đã đủ xác nhận: giảm phần nguồn (về 0 thì Đã hủy), tạo phần mới Chờ bắt đầu cho nhà vườn
   * nhận theo giá và ngày giao của chào giá, cập nhật tổng giá trị đơn và trạng thái luồng. Phải gọi dưới khóa của
   * yêu cầu, sau khi đã kiểm tra lại mọi điều kiện, cùng giao dịch với việc ghi trạng thái đề nghị.
   */
  private async apply(
    manager: EntityManager,
    request: QuotationRequest,
    proposal: ReallocationProposal,
    source: Allocation,
    bid: Bid,
  ): Promise<void> {
    const order = await manager.getRepository(Order).findOneByOrFail({ id: proposal.orderId });
    const now = this.clock.now();
    const allocationRepo = manager.getRepository(Allocation);
    await assertTradingFarms(manager, [proposal.receiverArtisanId]);
    const quantity = proposal.quantity;
    const delta = valueDelta(quantity, source.unitPrice, bid.unitPrice);
    const originalQty = source.quantity;
    source.quantity -= quantity;
    const emptied = source.quantity === 0;
    const sourceFrom = source.status;
    if (emptied) {
      source.status = order.status ? 'reallocated' : 'cancelled';
      source.cancelReason = FULL_MOVE_REASON;
    }
    await allocationRepo.save(source);
    await trimBatchLinksToQuantity(manager, source.id, source.quantity);
    if (emptied) {
      await this.history.record(manager, {
        entityType: 'allocation',
        entityId: source.id,
        from: sourceFrom,
        to: source.status,
        actorId: proposal.createdById,
        reason: FULL_MOVE_REASON,
      });
    }
    const receiver = await manager.findOneByOrFail(ArtisanProfile, {
      id: proposal.receiverArtisanId,
    });
    const created = await allocationRepo.save(
      allocationRepo.create({
        orderId: proposal.orderId,
        artisanId: proposal.receiverArtisanId,
        bidId: bid.id,
        quantity,
        unitPrice: bid.unitPrice,
        committedOn: bid.deliverableOn,
        status: 'pending',
        contractSnapshot: source.contractSnapshot
          ? { ...source.contractSnapshot, farmName: receiver.name }
          : null,
      }),
    );
    await this.history.record(manager, {
      entityType: 'allocation',
      entityId: created.id,
      from: null,
      to: 'pending',
      actorId: proposal.createdById,
      reason: 'Điều phối lại từ phần khác của đơn',
    });
    // Chào giá của nhà vườn nhận nay có phần phân bổ: thành Được chọn (đây là chuyển tiếp được QT-PB-18 cho phép).
    if (bid.status === 'not_chosen') {
      bid.status = 'chosen';
      bid.version += 1;
      await manager.getRepository(Bid).save(bid);
    }
    if (order.status) {
      await this.escrow.reallocate(
        manager,
        source,
        created,
        quantity,
        originalQty,
        proposal.createdById,
      );
    }
    order.totalValue = applyReallocationDelta(order.totalValue, delta);
    await manager.getRepository(Order).save(order);
    proposal.status = 'applied';
    proposal.appliedAllocationId = created.id;
    proposal.valueDelta = delta;
    proposal.decidedAt = now;
    await this.history.record(manager, {
      entityType: 'reallocation',
      entityId: proposal.id,
      from: 'pending',
      to: 'applied',
      actorId: null,
      reason: proposal.reason,
    });
    // Số lượng đặt (order.quantity) không đổi: chỉ chuyển giữa các phần. Trạng thái luồng tổng hợp lại (QT-PB-11).
    await this.locker.resyncOrder(manager, request);
    const [sourceProfile, receiverProfile] = await readQueries(
      manager,
      () => manager.getRepository(ArtisanProfile).findOneByOrFail({ id: source.artisanId }),
      () =>
        manager.getRepository(ArtisanProfile).findOneByOrFail({ id: proposal.receiverArtisanId }),
    );
    const unit = unitName(request.unit ?? '');
    const amount = `${quantity.toLocaleString('vi-VN')} ${unit}`;
    const detail = `Đơn ${request.code}: chuyển ${amount} từ ${sourceProfile.name} sang ${receiverProfile.name}.`;
    await this.notifications.notify(manager, [request.buyerId], {
      type: 'reallocation.applied',
      title: `BQL đã điều phối lại ${amount} của đơn "${request.title}"`,
      body: `${detail} Lý do: ${proposal.reason}`,
      link: `/don-hang/${proposal.orderId}`,
    });
    await this.notifications.notify(
      manager,
      await this.locker.accountIdsOf(manager, [source.artisanId]),
      {
        type: 'reallocation.source',
        title: emptied
          ? `Phần việc của bạn trong đơn ${request.code} đã được điều phối sang nhà vườn khác`
          : `Phần việc của bạn trong đơn ${request.code} giảm ${amount}`,
        body: emptied
          ? 'Toàn bộ số lượng phần này đã chuyển đi, phần việc kết thúc ở trạng thái Đã hủy.'
          : `Số lượng còn lại của phần: ${source.quantity.toLocaleString('vi-VN')} ${unit}.`,
        link: `/quan-ly/phan-viec/${proposal.orderId}`,
      },
    );
    await this.notifications.notify(
      manager,
      await this.locker.accountIdsOf(manager, [proposal.receiverArtisanId]),
      {
        type: 'reallocation.receiver',
        title: `Bạn có thêm phần việc ${amount} trong đơn ${request.code}`,
        link: `/quan-ly/phan-viec/${proposal.orderId}`,
      },
    );
  }

  // ---------- hết hiệu lực ----------

  private async expire(
    manager: EntityManager,
    proposal: ReallocationProposal,
    reason: string,
  ): Promise<void> {
    if (proposal.status !== 'pending') return;
    proposal.status = 'expired';
    proposal.expiredReason = reason.slice(0, 300);
    proposal.decidedAt = this.clock.now();
    proposal.version += 1;
    await manager.getRepository(ReallocationProposal).save(proposal);
    await this.history.record(manager, {
      entityType: 'reallocation',
      entityId: proposal.id,
      from: 'pending',
      to: 'expired',
      reason,
    });
    await this.notifications.notifyAdmins(
      manager,
      {
        type: 'reallocation.expired',
        title: 'Một đề nghị điều phối lại đã hết hiệu lực',
        body: reason,
        link: `/quan-tri/don-hang/${proposal.orderId}`,
      },
      COORDINATOR_ROLES,
    );
  }

  /**
   * Đánh giá điều kiện hiệu lực của đề nghị dưới khóa YCBG gốc (dùng chung cho danh sách, chi tiết,
   * việc cần làm và lệnh xác nhận/từ chối). Nếu không còn hợp lệ, chuyển sang Hết hiệu lực tại một nơi.
   */
  private async evaluateOrExpire(
    manager: EntityManager,
    request: QuotationRequest,
    proposal: ReallocationProposal,
    lockSource = false,
  ): Promise<
    { ok: true; source: Allocation; bid: Bid } | { ok: false; expiredNow: boolean; reason: string }
  > {
    if (proposal.status !== 'pending') {
      return {
        ok: false,
        expiredNow: false,
        reason: proposal.expiredReason ?? 'Đề nghị điều phối lại này đã kết thúc.',
      };
    }
    const source = await manager.getRepository(Allocation).findOne({
      where: { id: proposal.sourceAllocationId },
      ...(lockSource ? { lock: { mode: 'pessimistic_write' } } : {}),
    });
    const bid = await manager.getRepository(Bid).findOneBy({ id: proposal.receiverBidId });
    if (!source) {
      const reason = 'Không tìm thấy phần nguồn để điều phối lại.';
      await this.expire(manager, proposal, reason);
      return { ok: false, expiredNow: true, reason };
    }
    const snap = await this.snapshot(manager, request, source, bid, proposal.receiverArtisanId);
    const problem = checkReallocation(snap, proposal.quantity, this.clock.now());
    if (problem) {
      await this.expire(manager, proposal, problem.message);
      return { ok: false, expiredNow: true, reason: problem.message };
    }
    return { ok: true, source, bid: bid! };
  }

  private async settlePendingInTransaction(
    manager: EntityManager,
    request: QuotationRequest,
  ): Promise<void> {
    const pending = await manager.getRepository(ReallocationProposal).find({
      where: { requestId: request.id, status: 'pending' },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    for (const proposal of pending) {
      await this.evaluateOrExpire(manager, request, proposal, true);
    }
  }

  /**
   * Worker đưa các đề nghị đang chờ không còn hợp lệ về Hết hiệu lực.
   * Khóa yêu cầu gốc (KT-07) bảo đảm chỉ chuyển trạng thái và thông báo một lần.
   */
  async sweep(): Promise<void> {
    const pending = await this.proposals
      .createQueryBuilder('r')
      .select('DISTINCT r.requestId', 'requestId')
      .where("r.status = 'pending'")
      .getRawMany<{ requestId: string }>();
    await this.settleRequests(pending.map(({ requestId }) => requestId));
  }

  private async settleRequests(requestIds: Iterable<string>): Promise<void> {
    const uniqueSorted = [...new Set(requestIds)].sort();
    await sweepEach(uniqueSorted, async (requestId) => {
      if (!(await transactionRepository(this.proposals).existsBy({ requestId, status: 'pending' })))
        return;
      await this.locker.run(requestId, (manager, request) =>
        this.settlePendingInTransaction(manager, request),
      );
    });
  }

  /** Gọi trong khóa của yêu cầu khi phần nguồn đã giao hoặc bị hủy: đề nghị đang chờ của phần đó hết hiệu lực. */
  async expireForAllocation(
    manager: EntityManager,
    allocationId: string,
    reason: string,
  ): Promise<void> {
    const pending = await manager
      .getRepository(ReallocationProposal)
      .findBy({ sourceAllocationId: allocationId, status: 'pending' });
    for (const proposal of pending) await this.expire(manager, proposal, reason);
  }

  /** CT-09: cập nhật đề nghị và báo cho các bên trong cùng giao dịch hủy đơn. */
  async expireForOrder(manager: EntityManager, orderId: string, buyerId: string): Promise<void> {
    const pending = await manager
      .getRepository(ReallocationProposal)
      .findBy({ orderId, status: 'pending' });
    const reason = 'Đơn hàng đã bị hủy.';
    for (const proposal of pending) {
      await this.expire(manager, proposal, reason);
      const notice = {
        type: 'reallocation.expired',
        title: 'Đề nghị điều phối lại đã hết hiệu lực vì đơn hàng bị hủy',
        body: reason,
      };
      await this.notifications.notify(manager, [buyerId], {
        ...notice,
        link: `/don-hang/${orderId}`,
      });
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, [proposal.receiverArtisanId]),
        { ...notice, link: '/quan-ly/phan-viec' },
      );
    }
  }

  // ---------- đọc ----------

  private async loadOr404(id: string): Promise<ReallocationProposal> {
    const proposal = await transactionRepository(this.proposals).findOneBy({ id });
    if (!proposal) throw notFound('Không tìm thấy đề nghị điều phối lại.');
    return proposal;
  }

  private async lockProposal(manager: EntityManager, id: string): Promise<ReallocationProposal> {
    const proposal = await manager
      .getRepository(ReallocationProposal)
      .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!proposal) throw notFound('Không tìm thấy đề nghị điều phối lại.');
    return proposal;
  }

  /** QT-DT-03: thao tác dựa trên phiên bản cũ, hoặc đề nghị đã kết thúc, bị từ chối kèm dữ liệu mới nhất. */
  private async assertPending(
    proposal: ReallocationProposal,
    version: number,
    audience: ReallocationAudience,
  ): Promise<void> {
    if (proposal.status !== 'pending' || proposal.version !== version) {
      throw conflict(
        proposal.status !== 'pending'
          ? 'Đề nghị điều phối lại này đã kết thúc.'
          : 'Đề nghị đã thay đổi. Vui lòng xem lại bản mới nhất.',
        'REALLOCATION_CHANGED',
        await this.viewOne(proposal.id, audience),
      );
    }
  }

  private async cards(artisanIds: string[]) {
    const profiles = await transactionRepository(this.profiles).findBy({ id: In(artisanIds) });
    return new Map(profiles.map((p) => [p.id, { slug: p.slug, name: p.name }]));
  }

  private async views(rows: ReallocationProposal[], audience: ReallocationAudience) {
    if (rows.length === 0) return [];
    const [allocations, orders] = await readQueries(
      transactionRepository(this.allocations).manager,
      () =>
        transactionRepository(this.allocations).findBy({
          id: In(rows.map((r) => r.sourceAllocationId)),
        }),
      () => transactionRepository(this.orders).findBy({ id: In(rows.map((r) => r.orderId)) }),
    );
    const requests = await transactionRepository(this.requests).findBy({
      id: In(orders.map((o) => o.requestId)),
    });
    const cards = await this.cards([
      ...rows.map((r) => r.receiverArtisanId),
      ...allocations.map((a) => a.artisanId),
    ]);
    return rows.map((r) => {
      const source = allocations.find((a) => a.id === r.sourceAllocationId);
      const request = requests.find((q) => q.id === r.requestId);
      const common = {
        id: r.id,
        orderId: r.orderId,
        status: r.status,
        version: r.version,
        quantity: r.quantity,
        // Giá của phần mới (chào giá của nhà vườn nhận); không lộ thêm thông tin chào giá nào khác.
        unitPrice: r.unitPrice,
        committedOn: r.committedOn,
        unit: request?.unit ?? null,
        createdAt: r.createdAt.toISOString(),
        decidedAt: r.decidedAt?.toISOString() ?? null,
        receiverConfirmedAt: r.receiverConfirmedAt?.toISOString() ?? null,
      };
      if (audience === 'receiver') {
        // QT-BG-11, QT-PB-13: nhà vườn nhận không thấy nhà vườn nguồn, giá nguồn, lý do của BQL hay giá trị tăng giảm.
        return {
          ...common,
          requestCode: request?.code ?? '',
          requestTitle: request?.title ?? '',
          buyerConfirmedAt: null,
        };
      }
      return {
        ...common,
        sourceAllocationId: r.sourceAllocationId,
        source: source ? (cards.get(source.artisanId) ?? null) : null,
        receiver: cards.get(r.receiverArtisanId) ?? null,
        reason: r.reason,
        buyerRequired: r.buyerRequired,
        valueDelta: r.valueDelta,
        buyerConfirmedAt: r.buyerConfirmedAt?.toISOString() ?? null,
        declinedBy: r.declinedBy,
        declineReason: r.declineReason,
        expiredReason: r.expiredReason,
        appliedAllocationId: r.appliedAllocationId,
      };
    });
  }

  private async viewOne(id: string, audience: ReallocationAudience) {
    const row = await this.loadOr404(id);
    return (await this.views([row], audience))[0]!;
  }

  /** Đề nghị của một đơn cho khách mua và BQL (lịch sử và việc cần xác nhận), mới nhất trước. */
  async forOrder(orderId: string, audience: 'admin' | 'buyer') {
    const order = await transactionRepository(this.orders).findOneBy({ id: orderId });
    if (!order) return [];
    const rows = await transactionRepository(this.proposals).find({
      where: { orderId },
      order: { createdAt: 'DESC' },
    });
    return this.views(rows, audience);
  }

  /** Đơn nào của khách mua có đề nghị đang chờ chính khách xác nhận (nhãn "Đến lượt bạn" ở danh sách đơn). */
  async awaitingBuyer(orderIds: string[]): Promise<Set<string>> {
    if (orderIds.length === 0) return new Set();
    const rows = await transactionRepository(this.proposals).find({
      where: { orderId: In(orderIds), status: 'pending', buyerRequired: true },
    });
    return new Set(rows.filter((r) => r.buyerConfirmedAt === null).map((r) => r.orderId));
  }

  /** Đề nghị đang chờ nhà vườn đăng nhập xác nhận, cho màn Phần việc và bảng "Việc cần làm". */
  async pendingForArtisan(user: AuthUser, limit?: number) {
    const { profile } = await resolveFarmProfile(
      transactionRepository(this.profiles).manager,
      user,
    );
    const rows = await transactionRepository(this.proposals).find({
      where: { receiverArtisanId: profile.id, status: 'pending' },
      order: { createdAt: 'ASC' },
    });
    // Đã xác nhận rồi mà chưa áp dụng (chờ khách mua) thì không còn là việc của nhà vườn.
    const mine = rows.filter((r) => r.receiverConfirmedAt === null);
    const items = await this.views(limit ? mine.slice(0, limit) : mine, 'receiver');
    return { total: mine.length, items };
  }
}
