import { sweepEach } from '../../common/sweep.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { outerWriteManager, writeManager } from '../operations/idempotency.js';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { notFound } from '../../common/http.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Allocation, Order, PlanLine, SupplyPlan } from '../orders/order.entities.js';
import { ReallocationProposal } from '../orders/reallocation.entity.js';
import { buildDeliveredNotification, summarizeOrderFulfillment } from '../orders/fulfillment.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { assertCompleteRequest, Bid, Invitation, QuotationRequest } from './quotation.entities.js';
import type { RequestStatus } from './quotation.entities.js';
import {
  OPEN_STATUSES,
  SWEEP_BATCH_SIZE,
  findDueRequestIds,
  isPastBidDeadline,
  type SweepScope,
} from './bid-deadline.js';
import { bidIsExpired } from './request-rules.js';

/**
 * Điểm vào duy nhất để ghi vào cụm yêu cầu báo giá (KT-07).
 *
 * Yêu cầu là bản ghi gốc của cụm lời mời, chào giá, phương án, đơn hàng và phần phân bổ. Mọi lệnh ghi
 * trước hết khóa dòng yêu cầu bằng khóa bi quan, rồi mới đọc lại trạng thái và kiểm tra điều kiện
 * (QT-DT-02). Hai lệnh trên cùng yêu cầu chạy lần lượt; yêu cầu khác không bị chặn; vì luôn khóa gốc
 * trước nên không có khóa chéo.
 */
@Injectable()
export class RequestLocker {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Chạy một lệnh ghi dưới khóa của yêu cầu. Các chuyển tiếp đã đến hạn được áp dụng và ghi nhận
   * trước (KT-08) trong giao dịch riêng, để lệnh thất bại không làm mất chúng.
   */
  async run<T>(
    requestId: string,
    command: (manager: EntityManager, request: QuotationRequest) => Promise<T>,
  ): Promise<T> {
    const active = writeManager();
    if (active) {
      const settleManager = outerWriteManager() ?? active;
      const request = await this.lock(settleManager, requestId);
      await this.settle(settleManager, request);
      return active.transaction((manager) => command(manager, request));
    }
    await this.settleOne(requestId);
    return this.dataSource.transaction(async (manager) => {
      const request = await this.lock(manager, requestId);
      await this.settle(manager, request);
      return command(manager, request);
    });
  }

  private async lock(manager: EntityManager, requestId: string): Promise<QuotationRequest> {
    const request = await manager
      .getRepository(QuotationRequest)
      .findOne({ where: { id: requestId }, lock: { mode: 'pessimistic_write' } });
    if (!request) throw notFound('Không tìm thấy yêu cầu báo giá.');
    return request;
  }

  async settleOne(requestId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const request = await manager
        .getRepository(QuotationRequest)
        .findOne({ where: { id: requestId }, lock: { mode: 'pessimistic_write' } });
      if (request) await this.settle(manager, request);
    });
  }

  /**
   * Worker quét các yêu cầu đang mở có chuyển tiếp đã đến hạn (QT-BG-15, KT-08). Rút hết theo lô `SWEEP_BATCH_SIZE` trong phạm vi gọi
   * và bỏ qua yêu cầu đã đóng nhận nhưng vẫn còn chào giá hợp lệ.
   */
  async sweep(scope?: SweepScope): Promise<void> {
    const now = this.clock.now();
    const today = vnDate(now);
    const repo = this.dataSource.getRepository(QuotationRequest);
    const seen = new Set<string>();
    // Yêu cầu lỗi không chặn các yêu cầu còn lại, kể cả ở lô sau; lỗi được ném sau cùng.
    const failures: unknown[] = [];
    while (true) {
      const due = await findDueRequestIds(repo, now, today, scope, SWEEP_BATCH_SIZE);
      const fresh = due.filter((id) => !seen.has(id));
      if (fresh.length === 0) break;
      for (const id of fresh) seen.add(id);
      await sweepEach(fresh, (id) => this.settleOne(id)).catch((error: unknown) =>
        failures.push(error),
      );
      if (due.length < SWEEP_BATCH_SIZE) break;
    }
    if (failures.length > 0)
      throw new AggregateError(failures, 'Lượt quét yêu cầu có bản ghi lỗi.');
  }

  /**
   * Áp dụng các chuyển tiếp do hệ thống thực hiện khi đến hạn: chào giá hết hiệu lực, phương án hết
   * hiệu lực, yêu cầu sang Không thành (CT-08, QT-BG-14). Phải gọi khi đã giữ khóa của yêu cầu.
   */
  async settle(manager: EntityManager, request: QuotationRequest): Promise<void> {
    if (!OPEN_STATUSES.includes(request.status)) return;
    assertCompleteRequest(request);
    const now = this.clock.now();
    const bidRepo = manager.getRepository(Bid);
    const bids = await bidRepo.findBy({ requestId: request.id });
    for (const bid of bids) {
      if (bid.status === 'submitted' && bidIsExpired(bid, now)) {
        bid.status = 'expired';
        bid.version += 1;
        await bidRepo.save(bid);
      }
    }
    await this.expireStalePlans(manager, request, bids);

    const closed = request.bidsClosedAt !== null || isPastBidDeadline(request.bidDeadline, now);
    const live = bids.filter((b) => b.status === 'submitted').length;
    const invitations = await manager.getRepository(Invitation).findBy({ requestId: request.id });
    const allDeclined = invitations.length > 0 && invitations.every((i) => i.declinedAt !== null);
    if (live === 0 && (closed || allDeclined)) {
      await this.end(manager, request, 'unfulfilled', {
        reason:
          allDeclined && !closed
            ? 'Mọi nhà vườn nhận đều từ chối'
            : 'Không còn chào giá nào hợp lệ',
      });
    }
  }

  /** Phương án Chờ khách duyệt hết hiệu lực khi một chào giá trong đó không còn hiệu lực (SRS 7.6). */
  private async expireStalePlans(
    manager: EntityManager,
    request: QuotationRequest,
    bids: Bid[],
  ): Promise<void> {
    const plans = await manager
      .getRepository(SupplyPlan)
      .findBy({ requestId: request.id, status: In(['awaiting_buyer', 'draft']) });
    for (const plan of plans) {
      const lines = await manager.getRepository(PlanLine).findBy({ planId: plan.id });
      const stale = lines.some((l) => {
        const bid = bids.find((b) => b.id === l.bidId);
        return (
          !bid ||
          bid.status !== 'submitted' ||
          (l.bidVersion != null && l.bidVersion !== bid.version)
        );
      });
      if (!stale) continue;
      plan.status = 'expired';
      plan.version += 1;
      await manager.getRepository(SupplyPlan).save(plan);
      if (plan.sentAt) {
        await this.notifications.notifyAdmins(
          manager,
          {
            type: 'plan.expired',
            title: `Phương án của yêu cầu ${request.code} đã hết hiệu lực`,
            body: 'Một chào giá trong phương án không còn hiệu lực. Hãy lập phương án mới.',
            link: `/quan-tri/dieu-phoi/${request.id}`,
          },
          COORDINATOR_ROLES,
        );
      }
    }
  }

  /**
   * Kết thúc yêu cầu ở Đã hủy hoặc Không thành: đóng mọi chào giá và phương án đang mở
   * (CT-07, CT-08) và báo cho các bên liên quan.
   */
  async end(
    manager: EntityManager,
    request: QuotationRequest,
    to: 'cancelled' | 'unfulfilled',
    info: { reason: string; actorId?: string | null; cancelledBy?: 'buyer' | 'admin' },
  ): Promise<void> {
    const from: RequestStatus = request.status;
    request.status = to;
    request.version += 1;
    if (to === 'cancelled') {
      request.cancelReason = info.reason;
      request.cancelledBy = info.cancelledBy ?? null;
    }
    await manager.getRepository(QuotationRequest).save(request);
    await manager
      .getRepository(Bid)
      .update({ requestId: request.id, status: 'submitted' }, { status: 'expired' });
    await manager
      .getRepository(SupplyPlan)
      .update(
        { requestId: request.id, status: In(['draft', 'awaiting_buyer']) },
        { status: 'expired' },
      );
    await this.history.record(manager, {
      entityType: 'request',
      entityId: request.id,
      from,
      to,
      actorId: info.actorId ?? null,
      reason: info.reason,
    });
    // Đơn bị hủy: các đề nghị điều phối lại đang chờ hết hiệu lực (QT-PB-18).
    const proposals = manager.getRepository(ReallocationProposal);
    for (const proposal of await proposals.findBy({ requestId: request.id, status: 'pending' })) {
      proposal.status = 'expired';
      proposal.expiredReason = 'Đơn hàng đã bị hủy.';
      proposal.decidedAt = this.clock.now();
      proposal.version += 1;
      await proposals.save(proposal);
    }
    const invitations = await manager.getRepository(Invitation).findBy({ requestId: request.id });
    const bidders = await manager.getRepository(Bid).findBy({ requestId: request.id });
    const label = to === 'cancelled' ? 'đã bị hủy' : 'không thành';
    // Nhà vườn nhận thông báo qua tài khoản; danh sách tài khoản lấy qua hồ sơ ở NotificationsService.
    const accountIds = await this.accountIdsOf(manager, [
      ...new Set([...invitations.map((i) => i.artisanId), ...bidders.map((b) => b.artisanId)]),
    ]);
    await this.notifications.notify(manager, [request.buyerId], {
      type: `request.${to}`,
      title: `Yêu cầu ${request.code} ${label}`,
      body: info.reason,
      link: `/yeu-cau-bao-gia/${request.id}`,
    });
    await this.notifications.notify(manager, accountIds, {
      type: `request.${to}`,
      title: `Yêu cầu ${request.code} ${label}`,
      body: info.reason,
      link: `/quan-ly/yeu-cau-nhan-duoc/${request.id}`,
    });
  }

  /**
   * Tổng hợp trạng thái luồng của đơn từ các phần chưa bị hủy (QT-PB-11) và ghi lịch sử, báo khách khi Delivered.
   * Gọi khi đã giữ khóa của yêu cầu, sau mỗi thay đổi phần phân bổ (bắt đầu, giao, hủy, điều phối lại).
   */
  async resyncOrder(manager: EntityManager, request: QuotationRequest): Promise<void> {
    const order = await manager.getRepository(Order).findOneByOrFail({ requestId: request.id });
    const all = await manager.getRepository(Allocation).findBy({ orderId: order.id });
    const summary = summarizeOrderFulfillment(all, request.status);
    if (summary.status === request.status) return;
    const from = request.status;
    request.status = summary.status;
    request.version += 1;
    await manager.getRepository(QuotationRequest).save(request);
    await this.history.record(manager, {
      entityType: 'request',
      entityId: request.id,
      from,
      to: summary.status,
    });
    if (summary.status === 'delivered') {
      await this.notifications.notify(
        manager,
        [request.buyerId],
        buildDeliveredNotification({
          orderId: order.id,
          title: request.title ?? request.code,
          unit: request.unit,
          orderQuantity: order.quantity,
          summary,
        }),
      );
    }
  }

  async accountIdsOf(manager: EntityManager, artisanIds: string[]): Promise<string[]> {
    if (artisanIds.length === 0) return [];
    const rows = await manager.getRepository(ArtisanProfile).findBy({ id: In(artisanIds) });
    return rows.map((r) => r.accountId);
  }
}
