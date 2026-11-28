import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Bid, QuotationRequest } from './quotation.entities.js';
import { biddingPhase } from './request-rules.js';
import { RequestLocker } from './request-locker.js';
import type { BidRevisionDto, BidRevisionResponseDto } from './rfq-lines.dto.js';
import { listBidLines } from './rfq-lines.js';

interface Revision {
  id: string;
  bidId: string;
  bidVersion: number;
  targetDeliverableOn: string | null;
  note: string | null;
  reason: string | null;
  status: 'pending' | 'accepted' | 'declined';
  prices: { rfqLineItemId: string; targetUnitPrice: string }[];
}

export function listRevisions(manager: EntityManager, ids: string[]) {
  return manager.query<Revision[]>(
    `SELECT r.*, COALESCE((SELECT jsonb_agg(jsonb_build_object('rfqLineItemId',p."rfqLineItemId",
      'targetUnitPrice',p."targetUnitPrice"::text)) FROM bid_revision_prices p WHERE p."revisionId" = r.id), '[]') AS prices
      FROM bid_revision_requests r WHERE r."bidId" = ANY($1::uuid[])`,
    [ids],
  );
}

@Injectable()
export class BidRevisionService {
  constructor(
    private readonly locker: RequestLocker,
    private readonly history: HistoryService,
    private readonly clock: Clock,
    private readonly notifications: NotificationsService,
  ) {}

  private async current(
    manager: EntityManager,
    request: QuotationRequest,
    bidId: string,
    version: number,
  ) {
    if (biddingPhase(request, this.clock.now()) !== 'receiving')
      throw conflict('Yêu cầu đã đóng nhận chào giá.', 'BIDDING_CLOSED');
    const bid = await manager.findOneBy(Bid, { id: bidId, requestId: request.id });
    if (!bid) throw notFound();
    if (bid.status !== 'submitted' || bid.version !== version)
      throw conflict('Chào giá đã thay đổi.', 'BID_CHANGED');
    return bid;
  }

  async propose(user: AuthUser, id: string, bidId: string, dto: BidRevisionDto) {
    return this.locker.run(id, async (manager, request) => {
      if (request.buyerId !== user.id) throw notFound();
      if (!user.emailVerifiedAt) throw forbidden('Vui lòng xác minh email.', 'EMAIL_NOT_VERIFIED');
      const bid = await this.current(manager, request, bidId, dto.bidVersion);
      if ((await listRevisions(manager, [bid.id])).length)
        throw conflict(
          'Mỗi chào giá chỉ nhận một đề nghị chỉnh sửa.',
          'REVISION_ALREADY_REQUESTED',
        );
      const prices = dto.prices ?? [];
      if (!prices.length && !dto.targetDeliverableOn)
        throw invalid({ prices: ['Vui lòng đề xuất đơn giá hoặc ngày giao.'] });
      if (dto.targetDeliverableOn && dto.targetDeliverableOn < vnDate(this.clock.now()))
        throw invalid({ targetDeliverableOn: ['Ngày giao không được trước hôm nay.'] });
      const lines = await listBidLines(manager, [bid.id]);
      if (
        new Set(prices.map((price) => price.rfqLineItemId)).size !== prices.length ||
        prices.some((price) => !lines.some((line) => line.rfqLineItemId === price.rfqLineItemId))
      )
        throw invalid({
          prices: ['Đơn giá đề xuất phải thuộc một dòng đã chào và không được lặp.'],
        });
      const [revision] = await manager.query<{ id: string }[]>(
        `INSERT INTO bid_revision_requests ("bidId","bidVersion","targetDeliverableOn",note,"createdAt")
          VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [bid.id, bid.version, dto.targetDeliverableOn ?? null, dto.note ?? null, this.clock.now()],
      );
      for (const price of prices)
        await manager.query('INSERT INTO bid_revision_prices VALUES ($1,$2,$3)', [
          revision!.id,
          price.rfqLineItemId,
          price.targetUnitPrice,
        ]);
      await this.history.record(manager, {
        entityType: 'bid_revision',
        entityId: revision!.id,
        from: null,
        to: 'pending',
        actorId: user.id,
      });
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, [bid.artisanId]),
        {
          type: 'bid.revision_requested',
          title: 'Khách mua đề nghị chỉnh sửa chào giá',
          link: `/quan-ly/yeu-cau-nhan-duoc/${id}`,
        },
      );
      return (await listRevisions(manager, [bid.id]))[0]!;
    });
  }

  async respond(user: AuthUser, id: string, bidId: string, dto: BidRevisionResponseDto) {
    return this.locker.run(id, async (manager, request) => {
      const { profile } = await resolveFarmProfile(manager, user);
      const mine = await manager.existsBy(Bid, { id: bidId, requestId: id, artisanId: profile.id });
      if (!mine) throw notFound();
      const bid = await this.current(manager, request, bidId, dto.bidVersion);
      const [revision] = await listRevisions(manager, [bidId]);
      if (!revision || revision.status !== 'pending' || revision.bidVersion !== bid.version)
        throw conflict('Đề nghị chỉnh sửa không còn hiệu lực.', 'REVISION_CHANGED');
      if (dto.action === 'decline' && !dto.reason)
        throw invalid({ reason: ['Vui lòng nhập lý do từ chối.'] });
      if (dto.action === 'accept') {
        const date = revision.targetDeliverableOn;
        if (date && date < vnDate(this.clock.now()))
          throw conflict('Ngày giao đề xuất đã qua.', 'REVISION_CHANGED');
        const lines = await listBidLines(manager, [bidId]);
        for (const price of revision.prices)
          await manager.query(
            'UPDATE bid_line_items SET "unitPrice" = $3 WHERE "bidId" = $1 AND "rfqLineItemId" = $2',
            [bidId, price.rfqLineItemId, price.targetUnitPrice],
          );
        const first = lines[0];
        const price = revision.prices.find((item) => item.rfqLineItemId === first?.rfqLineItemId);
        if (price) bid.unitPrice = Number(price.targetUnitPrice);
        if (date) bid.deliverableOn = date;
        bid.version += 1;
        await manager.save(Bid, bid);
      }
      const status = dto.action === 'accept' ? 'accepted' : 'declined';
      await manager.query(
        'UPDATE bid_revision_requests SET status = $2, reason = $3, "respondedAt" = $4 WHERE id = $1',
        [revision.id, status, dto.reason ?? null, this.clock.now()],
      );
      await this.history.record(manager, {
        entityType: 'bid_revision',
        entityId: revision.id,
        from: 'pending',
        to: status,
        actorId: user.id,
        reason: dto.reason,
      });
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'bid.revision_' + status,
        title:
          status === 'accepted'
            ? 'Nhà vườn đã chấp nhận chỉnh sửa chào giá'
            : 'Nhà vườn đã từ chối chỉnh sửa chào giá',
        link: `/yeu-cau-bao-gia/${id}`,
      });
      return { status, bidVersion: bid.version };
    });
  }
}
