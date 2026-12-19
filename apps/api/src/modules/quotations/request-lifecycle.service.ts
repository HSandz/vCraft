import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, invalid, notFound } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import { AccountEvents } from '../auth/account-events.js';
import { COORDINATOR_ROLES, ORDER_ADMIN_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { transactionRepository } from '../operations/idempotency.js';
import {
  Bid,
  Invitation,
  QuotationRequest,
  assertCompleteRequest,
  type RequestStatus,
} from './quotation.entities.js';
import { REQUEST_OWNER, formatDeadline } from './request-format.js';
import {
  assertAcceptingBids,
  assertBidding,
  assertLiveBid,
  assertOwner,
} from './request-guards.js';
import { RequestLocker } from './request-locker.js';
import { RequestQueryService } from './request-query.service.js';
import { OPEN_STATUSES, bidDeadlineError, biddingPhase, nextStatus } from './request-rules.js';

/**
 * Vòng đời của yêu cầu sau khi tạo: hủy (CT-07), khách đóng sớm nhận chào giá và nhờ BQL điều phối (QT-BG-13),
 * gia hạn hạn nhận (QT-BG-20), quyền thêm/xóa ảnh của yêu cầu, và phản ứng khi tài khoản hoặc nhà vườn bị tạm khóa.
 */
@Injectable()
export class RequestLifecycleService {
  constructor(
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Invitation) private readonly invitations: Repository<Invitation>,
    private readonly locker: RequestLocker,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly query: RequestQueryService,
    private readonly clock: Clock,
    events: AccountEvents,
  ) {
    this.media.register({
      type: REQUEST_OWNER,
      maxImages: 10,
      visibility: 'private',
      assertView: async (user, ownerId) => {
        const request = await transactionRepository(this.requests).findOneBy({ id: ownerId });
        if (request && user?.status === 'active') {
          if (hasRole(user.role, COORDINATOR_ROLES) || request.buyerId === user.id) return;
          if (user.role === 'member' && user.farm && request.status !== 'draft') {
            try {
              const { profile } = await resolveFarmProfile(
                transactionRepository(this.profiles).manager,
                user,
              );
              const invited = await transactionRepository(this.invitations).existsBy({
                requestId: ownerId,
                artisanId: profile.id,
              });
              if (invited) return;
            } catch {
              // Không lộ chi tiết hồ sơ hoặc nhân viên vườn bị thu hồi.
            }
          }
        }
        throw notFound('Không tìm thấy ảnh.');
      },
      assertManage: async (user, ownerId) => {
        this.assertCanEditImages(user, await this.requests.findOneBy({ id: ownerId }));
      },
      lock: async (manager, user, ownerId) => {
        this.assertCanEditImages(
          user,
          await manager.findOne(QuotationRequest, {
            where: { id: ownerId },
            lock: { mode: 'pessimistic_write' },
          }),
        );
      },
    });
    events.onSuspended((manager, account) => this.onAccountSuspended(manager, account));
    events.onFarmSuspended((manager, profile) => this.expireFarmBids(manager, profile.id));
  }

  private assertCanEditImages(user: AuthUser, request: QuotationRequest | null): void {
    if (!request) throw notFound('Không tìm thấy yêu cầu báo giá.');
    assertOwner(user, request);
    if (request.status !== 'draft') {
      throw conflict('Yêu cầu đã gửi nên không thêm hoặc xóa ảnh được.', 'REQUEST_LOCKED');
    }
  }

  private async onAccountSuspended(manager: EntityManager, account: Account): Promise<void> {
    if (account.role !== 'member') return;
    const open = await manager.getRepository(QuotationRequest).find({
      where: { buyerId: account.id, status: In(['draft', ...OPEN_STATUSES] as RequestStatus[]) },
      order: { id: 'ASC' },
    });
    for (const { id } of open) {
      const request = await manager
        .getRepository(QuotationRequest)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (request && ['draft', 'sent', 'bidding'].includes(request.status)) {
        await this.locker.end(manager, request, 'cancelled', {
          reason: 'Tài khoản khách mua bị tạm khóa',
          cancelledBy: 'admin',
        });
      }
    }
    const profile = await manager
      .getRepository(ArtisanProfile)
      .findOneBy({ accountId: account.id });
    if (profile) await this.expireFarmBids(manager, profile.id);
  }

  /** Cho hết hiệu lực mọi chào giá đang nộp của nhà vườn (tạm khóa tài khoản chủ hoặc nhà vườn). */
  private async expireFarmBids(manager: EntityManager, artisanId: string): Promise<void> {
    const affected = await manager.getRepository(Bid).find({
      where: { artisanId, status: 'submitted' },
      order: { requestId: 'ASC' },
    });
    for (const bid of affected) {
      const request = await manager
        .getRepository(QuotationRequest)
        .findOne({ where: { id: bid.requestId }, lock: { mode: 'pessimistic_write' } });
      if (!request || !OPEN_STATUSES.includes(request.status)) continue;
      bid.status = 'expired';
      bid.version += 1;
      await manager.getRepository(Bid).save(bid);
      await this.locker.settle(manager, request);
    }
  }

  /** CT-07: hủy trước khi có chấp nhận. Khách mua hủy của mình; BQL hủy kèm lý do. */
  async cancel(user: AuthUser, id: string, reason: string | null) {
    await this.locker.run(id, async (manager, request) => {
      const admin = hasRole(user.role, ORDER_ADMIN_ROLES);
      if (!admin) assertOwner(user, request);
      if (nextStatus(request.status, 'cancel_before_accept', admin ? 'admin' : 'buyer') === null) {
        throw conflict(
          request.status === 'accepted' || request.status === 'in_production'
            ? 'Yêu cầu đã được chấp nhận; chỉ BQL hủy được đơn hàng.'
            : 'Yêu cầu không còn ở trạng thái cho phép hủy.',
          'CONFLICT',
          { status: request.status },
        );
      }
      if (admin && (!reason || reason.trim().length < 3)) {
        throw invalid({ reason: ['BQL cần ghi lý do hủy.'] });
      }
      await this.locker.end(manager, request, 'cancelled', {
        reason: reason?.trim() || 'Khách mua hủy yêu cầu',
        actorId: user.id,
        cancelledBy: admin ? 'admin' : 'buyer',
      });
    });
    return hasRole(user.role, ORDER_ADMIN_ROLES)
      ? this.query.detailForAdmin(id)
      : this.query.detailForOwner(user, id);
  }

  /** QT-BG-13: đóng sớm việc nhận chào giá khi đã có ít nhất một chào giá còn hiệu lực. */
  async closeBidding(user: AuthUser, id: string) {
    await this.locker.run(id, async (manager, request) => {
      assertOwner(user, request);
      assertBidding(request);
      if (biddingPhase(request, this.clock.now()) !== 'receiving') {
        throw conflict('Đã hết thời gian nhận chào giá.', 'CONFLICT', { status: request.status });
      }
      await assertLiveBid(manager, request);
      request.bidsClosedAt = this.clock.now();
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
    });
    return this.query.detailForOwner(user, id);
  }

  /** "Nhờ BQL điều phối": không hoàn tác, đồng thời đóng nhận chào giá (QT-BG-13, QĐ-20). */
  async requestCoordination(user: AuthUser, id: string) {
    await this.locker.run(id, async (manager, request) => {
      assertOwner(user, request);
      if (request.scope !== 'general') {
        throw conflict(
          'Yêu cầu chỉ định gửi một nhà vườn nên không qua điều phối của BQL.',
          'COORDINATION_UNAVAILABLE',
        );
      }
      assertBidding(request);
      if (request.coordinationRequestedAt) {
        throw conflict('Bạn đã nhờ BQL điều phối yêu cầu này.', 'ALREADY_REQUESTED', {
          status: request.status,
        });
      }
      await assertLiveBid(manager, request);
      const now = this.clock.now();
      request.bidsClosedAt ??= now;
      request.coordinationRequestedAt = now;
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.history.record(manager, {
        entityType: 'request',
        entityId: request.id,
        from: request.status,
        to: request.status,
        actorId: user.id,
        reason: 'Nhờ BQL điều phối',
      });
      await this.notifications.notifyAdmins(
        manager,
        {
          type: 'request.coordination',
          title: `Yêu cầu cần điều phối: ${request.title}`,
          link: `/quan-tri/dieu-phoi/${request.id}`,
        },
        COORDINATOR_ROLES,
      );
    });
    return this.query.detailForOwner(user, id);
  }

  /**
   * QT-BG-20: khách mua gia hạn hạn nhận chào giá khi còn "Đang nhận". Chạy dưới khóa dòng yêu cầu (KT-07)
   * nên một chào giá phút chót và lần gia hạn tuần tự hóa: bên nào ghi trước thì thắng, bên sau đọc lại hạn
   * đã chốt. Giai đoạn kiểm tra bằng đúng `assertAcceptingBids` (lỗi 409 sẵn có); hạn mới đi qua cùng hàm
   * kiểm tra `bidDeadlineError` như lúc tạo và phải muộn hơn hạn hiện tại.
   */
  async extendBidding(user: AuthUser, id: string, deadlineIso: string) {
    await this.locker.run(id, async (manager, request) => {
      assertOwner(user, request);
      assertAcceptingBids(request, this.clock.now());
      assertCompleteRequest(request);
      const next = new Date(deadlineIso);
      const problem = Number.isNaN(next.getTime())
        ? 'Hạn nhận chào giá không hợp lệ.'
        : bidDeadlineError(next, request.neededOn, this.clock.now());
      if (problem) throw invalid({ bidDeadline: [problem] });
      if (next.getTime() <= request.bidDeadline.getTime()) {
        throw invalid({
          bidDeadline: [
            `Hạn mới phải muộn hơn hạn hiện tại (${formatDeadline(request.bidDeadline)}).`,
          ],
        });
      }
      const previous = request.bidDeadline;
      request.originalBidDeadline ??= previous;
      request.bidDeadline = next;
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.history.record(manager, {
        entityType: 'request',
        entityId: request.id,
        from: request.status,
        to: request.status,
        actorId: user.id,
        reason: `Gia hạn nhận chào giá từ ${formatDeadline(previous)} đến ${formatDeadline(next)}`,
      });
      // Mọi nhà vườn được mời, kể cả người đã từ chối (QT-BG-12); ai có chào giá hết hiệu lực trước hạn mới
      // nhận thông báo riêng để cập nhật. Chào giá đã nộp giữ nguyên.
      const invitations = await manager.getRepository(Invitation).findBy({ requestId: id });
      const bids = await manager.getRepository(Bid).findBy({ requestId: id, status: 'submitted' });
      const newDay = vnDate(next);
      const stale = new Set(bids.filter((b) => b.validUntil < newDay).map((b) => b.artisanId));
      const link = `/quan-ly/yeu-cau-nhan-duoc/${id}`;
      const all = invitations.map((i) => i.artisanId);
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(
          manager,
          all.filter((a) => !stale.has(a)),
        ),
        {
          type: 'request.bid_extended',
          title: `Gia hạn nhận chào giá: ${request.title}`,
          body: `Hạn mới: ${formatDeadline(next)}.`,
          link,
        },
      );
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, [...stale]),
        {
          type: 'request.bid_extended_stale',
          title: `Gia hạn nhận chào giá: ${request.title}`,
          body: `Hạn mới ${formatDeadline(next)}. Chào giá của bạn hết hiệu lực trước hạn mới; hãy cập nhật nếu còn muốn chào.`,
          link,
        },
      );
    });
    return this.query.detailForOwner(user, id);
  }
}
