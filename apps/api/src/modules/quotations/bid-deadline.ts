import type { Repository } from 'typeorm';
import { PlanLine, SupplyPlan } from '../orders/order.entities.js';
import { Bid, Invitation, QuotationRequest, type RequestStatus } from './quotation.entities.js';

/**
 * Quy tắc thuần về thời hạn nhận chào giá (TC-07, KT-08) và xác định tập yêu cầu thực sự cần
 * chuyển trạng thái theo lượt truy cập. Dùng chung cho danh sách, việc nhà vườn, chi tiết và lệnh ghi.
 */

export const OPEN_STATUSES: RequestStatus[] = ['sent', 'bidding'];
export const SWEEP_BATCH_SIZE = 200;

export type Phase = 'receiving' | 'closed';

export interface SweepScope {
  buyerId?: string;
  artisanId?: string;
}

/** TC-07: nhà vườn vẫn được nộp/sửa chào giá tại đúng thời điểm hạn (`now <= bidDeadline`). */
export function isBeforeOrAtBidDeadline(bidDeadline: Date | null, now: Date): boolean {
  return bidDeadline !== null && now.getTime() <= bidDeadline.getTime();
}

/** Quá hạn nhận chào giá khi thời điểm hiện tại vượt sau `bidDeadline` (`now > bidDeadline`). */
export function isPastBidDeadline(bidDeadline: Date | null, now: Date): boolean {
  return bidDeadline !== null && now.getTime() > bidDeadline.getTime();
}

/** Yêu cầu đang mở và còn nhận chào giá (chưa đóng sớm và chưa quá `bidDeadline`). */
export function isAcceptingBids(
  request: Pick<QuotationRequest, 'status' | 'bidDeadline' | 'bidsClosedAt'>,
  now: Date,
): boolean {
  return (
    OPEN_STATUSES.includes(request.status) &&
    request.bidsClosedAt === null &&
    isBeforeOrAtBidDeadline(request.bidDeadline, now)
  );
}

/** Giai đoạn nhận chào giá: tính từ hạn nhận và thời điểm đóng sớm, không phải trạng thái lưu (SRS 7.5). */
export function biddingPhase(
  request: Pick<QuotationRequest, 'status' | 'bidDeadline' | 'bidsClosedAt'>,
  now: Date,
): Phase | null {
  if (!OPEN_STATUSES.includes(request.status)) return null;
  return isAcceptingBids(request, now) ? 'receiving' : 'closed';
}

/** Điều kiện SQL khớp {@link isAcceptingBids} (không xét status): còn nhận tại đúng `bidDeadline = now`. */
export function acceptingBidsWhere(alias: string, nowParam = 'now'): string {
  return `(${alias}.bidsClosedAt IS NULL AND ${alias}.bidDeadline >= :${nowParam})`;
}

/** Điều kiện SQL khớp {@link isPastBidDeadline}: chỉ quá hạn khi `bidDeadline < now`. */
export function pastBidDeadlineWhere(alias: string, nowParam = 'now'): string {
  return `(${alias}.bidDeadline < :${nowParam})`;
}

/**
 * Tìm tối đa `limit` yêu cầu đang mở thực sự cần `settle` (có chào giá quá hạn, đã đóng nhận nhưng
 * không còn chào giá hợp lệ, phương án dính chào giá đã hết hiệu lực, hoặc mọi nhà vườn đều từ chối).
 * Loại yêu cầu đã đóng nhận nhưng vẫn còn chào giá hợp lệ để không làm nghẽn lượt quét nhiều trang.
 */
export async function findDueRequestIds(
  requests: Repository<QuotationRequest>,
  now: Date,
  today: string,
  scope?: SweepScope,
  limit = SWEEP_BATCH_SIZE,
): Promise<string[]> {
  const qb = requests
    .createQueryBuilder('r')
    .select('r.id', 'id')
    .where('r.status IN (:...open)', { open: OPEN_STATUSES });

  if (scope?.buyerId) {
    qb.andWhere('r.buyerId = :scopeBuyerId', { scopeBuyerId: scope.buyerId });
  }
  if (scope?.artisanId) {
    qb.innerJoin(Invitation, 'inv', 'inv.requestId = r.id AND inv.artisanId = :scopeArtisanId', {
      scopeArtisanId: scope.artisanId,
    });
  }

  qb.andWhere(
    (sub) => {
      const staleBid = sub
        .subQuery()
        .select('1')
        .from(Bid, 'sb')
        .where('sb.requestId = r.id')
        .andWhere("sb.status = 'submitted'")
        .andWhere('(sb.validUntil < :today OR sb.deliverableOn < :today)')
        .getQuery();

      const anyLiveBid = sub
        .subQuery()
        .select('1')
        .from(Bid, 'lb')
        .where('lb.requestId = r.id')
        .andWhere("lb.status = 'submitted'")
        .getQuery();

      const stalePlan = sub
        .subQuery()
        .select('1')
        .from(SupplyPlan, 'sp')
        .innerJoin(PlanLine, 'pl', 'pl.planId = sp.id')
        .leftJoin(Bid, 'pb', 'pb.id = pl.bidId')
        .where('sp.requestId = r.id')
        .andWhere("sp.status IN ('draft', 'awaiting_buyer')")
        .andWhere("(pb.id IS NULL OR pb.status <> 'submitted')")
        .getQuery();

      const anyInvite = sub
        .subQuery()
        .select('1')
        .from(Invitation, 'ai')
        .where('ai.requestId = r.id')
        .getQuery();

      const unDeclinedInvite = sub
        .subQuery()
        .select('1')
        .from(Invitation, 'ui')
        .where('ui.requestId = r.id')
        .andWhere('ui.declinedAt IS NULL')
        .getQuery();

      return `(EXISTS ${staleBid} OR ((r.bidsClosedAt IS NOT NULL OR ${pastBidDeadlineWhere('r', 'now')}) AND NOT EXISTS ${anyLiveBid}) OR EXISTS ${stalePlan} OR (EXISTS ${anyInvite} AND NOT EXISTS ${unDeclinedInvite} AND NOT EXISTS ${anyLiveBid}))`;
    },
    { now, today },
  );

  const rows = await qb
    .orderBy('r.bidDeadline', 'ASC')
    .addOrderBy('r.id', 'ASC')
    .limit(limit)
    .getRawMany<{ id: string }>();

  return rows.map((row) => row.id);
}
