import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { vnDate } from '../../common/dates.js';
import { conflict, forbidden, invalid } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { assertTradingFarms } from '../artisans/farm-access.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { Bid, Invitation, QuotationRequest, assertCompleteRequest } from './quotation.entities.js';
import { formatDay } from './request-format.js';
import { artisanProfileOf, assertAcceptingBids } from './request-guards.js';
import { RequestLocker } from './request-locker.js';
import { RequestQueryService } from './request-query.service.js';
import { bidView } from './request-views.js';
import { nextStatus } from './request-rules.js';
import type { BidDto } from './quotations.dto.js';
import { listRfqLines, saveBidLines, validateBidLines } from './rfq-lines.js';

/**
 * Phía nhà vườn: nộp/sửa chào giá (TC-02, TC-05, TC-06, TC-07), rút chào giá và từ chối tham gia. Mọi thao tác chạy
 * dưới khóa dòng yêu cầu nên tuần tự hóa với việc khách chấp nhận, gia hạn hay hủy (KT-07).
 */
@Injectable()
export class BiddingService {
  constructor(
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    private readonly locker: RequestLocker,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly query: RequestQueryService,
    private readonly clock: Clock,
  ) {}

  /**
   * Nộp hoặc sửa chào giá. Dưới khóa của yêu cầu nên TC-02, TC-05, TC-06, TC-07 tuần tự hóa:
   * mỗi nhà vườn có một dòng duy nhất, nộp lặp là sửa (QT-BG-09), và hạn nhận tính theo lúc máy chủ xử lý.
   */
  async submitBid(user: AuthUser, requestId: string, dto: BidDto) {
    const profile = await artisanProfileOf(this.profiles, user);
    await this.locker.run(requestId, async (manager, request) => {
      if (request.buyerId === user.id) {
        throw forbidden('Bạn không thể chào giá yêu cầu của chính mình.', 'OWN_FARM');
      }
      const invitation = await manager
        .getRepository(Invitation)
        .findOneBy({ requestId, artisanId: profile.id });
      if (!invitation || request.status === 'draft') throw forbidden();
      assertAcceptingBids(request, this.clock.now());
      const lines = await listRfqLines(manager, requestId);
      if (dto.lineItems) {
        await validateBidLines(
          manager,
          lines,
          dto.lineItems,
          profile.id,
          vnDate(this.clock.now()),
          dto.deliverableOn,
        );
        const first =
          dto.lineItems.find((line) => line.rfqLineItemId === lines[0]?.id) ?? dto.lineItems[0]!;
        dto = { ...dto, quantity: first.maxQuantity, unitPrice: first.unitPrice };
      } else if (lines.length > 1) {
        throw invalid({ lineItems: ['Hãy chào giá theo từng dòng của yêu cầu.'] });
      }
      await assertTradingFarms(manager, [profile.id]);
      this.validateBid(dto, request);
      const repo = manager.getRepository(Bid);
      let bid = await repo.findOneBy({ requestId, artisanId: profile.id });
      if (bid) {
        if (dto.version === undefined || dto.version !== bid.version) {
          throw conflict(
            'Chào giá đã thay đổi ở nơi khác. Vui lòng xem lại dữ liệu mới.',
            'BID_CHANGED',
            bidView(bid, request, null),
          );
        }
        if (bid.status === 'chosen' || bid.status === 'not_chosen') {
          throw conflict('Yêu cầu đã được chốt nên không sửa chào giá được.', 'REQUEST_LOCKED');
        }
        Object.assign(bid, this.bidFields(dto), { status: 'submitted', version: bid.version + 1 });
      } else {
        bid = repo.create({
          requestId,
          artisanId: profile.id,
          ...this.bidFields(dto),
          status: 'submitted',
          version: 1,
          submittedAt: this.clock.now(),
        });
      }
      await repo.save(bid);
      if (dto.lineItems) await saveBidLines(manager, bid.id, dto.lineItems);
      await this.farmMetrics.recalculateOperations(manager, profile.id);
      invitation.declinedAt = null;
      invitation.declineReason = null;
      await manager.getRepository(Invitation).save(invitation);
      const next = nextStatus(request.status, 'first_bid', 'system');
      if (next) {
        // CT-03: chào giá hợp lệ đầu tiên đưa yêu cầu sang Artisans Bidding đúng một lần.
        const from = request.status;
        request.status = next;
        await this.history.record(manager, {
          entityType: 'request',
          entityId: request.id,
          from,
          to: next,
          actorId: user.id,
        });
      }
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'bid.submitted',
        title: `${profile.name} đã chào giá cho "${request.title}"`,
        link: `/yeu-cau-bao-gia/${request.id}`,
      });
    });
    return this.query.getReceived(user, requestId);
  }

  private bidFields(dto: BidDto) {
    return {
      unitPrice: dto.unitPrice,
      quantity: dto.quantity,
      deliverableOn: dto.deliverableOn,
      validUntil: dto.validUntil,
      note: dto.note ?? null,
    };
  }

  private validateBid(dto: BidDto, request: QuotationRequest): void {
    assertCompleteRequest(request);
    const now = this.clock.now();
    const today = vnDate(now);
    if (!dto.lineItems && dto.quantity > request.quantity) {
      throw invalid({
        quantity: [
          `Số lượng chào không được vượt quá số lượng yêu cầu (${request.quantity.toLocaleString('vi-VN')}).`,
        ],
      });
    }
    if (dto.deliverableOn < today)
      throw invalid({ deliverableOn: ['Ngày giao được không được trước hôm nay.'] });
    const deadlineDay = vnDate(request.bidDeadline);
    if (dto.validUntil < deadlineDay) {
      throw invalid({
        validUntil: [
          `Ngày hết hiệu lực không được trước hạn nhận chào giá (${formatDay(deadlineDay)}).`,
        ],
      });
    }
  }

  async withdrawBid(user: AuthUser, requestId: string) {
    const profile = await artisanProfileOf(this.profiles, user);
    await this.locker.run(requestId, async (manager, request) => {
      if (
        !(await manager.getRepository(Invitation).existsBy({ requestId, artisanId: profile.id }))
      ) {
        throw forbidden();
      }
      assertAcceptingBids(request, this.clock.now());
      const bid = await manager.getRepository(Bid).findOneBy({ requestId, artisanId: profile.id });
      if (!bid || bid.status !== 'submitted') {
        throw conflict('Không có chào giá còn hiệu lực để rút.', 'CONFLICT');
      }
      bid.status = 'withdrawn';
      bid.version += 1;
      await manager.getRepository(Bid).save(bid);
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'bid.withdrawn',
        title: `${profile.name} đã rút chào giá cho "${request.title}"`,
        link: `/yeu-cau-bao-gia/${request.id}`,
      });
      await this.locker.settle(manager, request);
    });
    return this.query.getReceived(user, requestId);
  }

  async decline(user: AuthUser, requestId: string, reason: string | null) {
    const profile = await artisanProfileOf(this.profiles, user);
    await this.locker.run(requestId, async (manager, request) => {
      const invitation = await manager
        .getRepository(Invitation)
        .findOneBy({ requestId, artisanId: profile.id });
      if (!invitation || request.status === 'draft') throw forbidden();
      assertAcceptingBids(request, this.clock.now());
      const live = await manager
        .getRepository(Bid)
        .countBy({ requestId, artisanId: profile.id, status: 'submitted' });
      if (live > 0) throw conflict('Hãy rút chào giá trước khi từ chối tham gia.', 'HAS_LIVE_BID');
      invitation.declinedAt = this.clock.now();
      invitation.declineReason = reason;
      await manager.getRepository(Invitation).save(invitation);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'bid.declined',
        title: `${profile.name} từ chối tham gia "${request.title}"`,
        body: reason ?? undefined,
        link: `/yeu-cau-bao-gia/${request.id}`,
      });
      // QT-BG-14: nhà vườn cuối cùng từ chối thì yêu cầu sang Không thành ngay, không chờ hết hạn.
      await this.locker.settle(manager, request);
    });
    return this.query.getReceived(user, requestId);
  }
}
