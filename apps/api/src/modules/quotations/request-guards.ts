import type { EntityManager, Repository } from 'typeorm';
import { conflict, forbidden } from '../../common/http.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import type { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { transactionRepository } from '../operations/idempotency.js';
import { Bid, type QuotationRequest } from './quotation.entities.js';
import { OPEN_STATUSES, biddingPhase } from './request-rules.js';

/** Chỉ khách mua sở hữu yêu cầu mới được thao tác (NT-SEC-01-6). */
export function assertOwner(user: AuthUser, request: QuotationRequest): void {
  if (request.buyerId !== user.id) throw forbidden();
}

/** Yêu cầu phải đang ở bước nhà vườn chào giá. */
export function assertBidding(request: QuotationRequest): void {
  if (request.status !== 'bidding') {
    throw conflict(
      request.status === 'sent'
        ? 'Chưa có nhà vườn nào chào giá cho yêu cầu này.'
        : 'Yêu cầu không còn ở bước nhà vườn chào giá.',
      'CONFLICT',
      { status: request.status },
    );
  }
}

/** Phải còn ít nhất một chào giá đang hiệu lực. */
export async function assertLiveBid(
  manager: EntityManager,
  request: QuotationRequest,
): Promise<void> {
  const live = await manager
    .getRepository(Bid)
    .countBy({ requestId: request.id, status: 'submitted' });
  if (live < 1)
    throw conflict('Chưa có chào giá nào còn hiệu lực.', 'NO_LIVE_BID', {
      status: request.status,
    });
}

/** QT-BG-10: chỉ nộp, sửa, rút khi yêu cầu còn ở giai đoạn Đang nhận (tính theo `now`). */
export function assertAcceptingBids(request: QuotationRequest, now: Date): void {
  if (!OPEN_STATUSES.includes(request.status)) {
    throw conflict(
      request.status === 'cancelled'
        ? 'Yêu cầu đã bị hủy nên không nhận chào giá nữa.'
        : 'Yêu cầu không còn nhận chào giá.',
      'REQUEST_CLOSED',
      { status: request.status },
    );
  }
  if (biddingPhase(request, now) !== 'receiving') {
    throw conflict('Yêu cầu đã hết hạn nhận chào giá.', 'BIDDING_CLOSED', {
      status: request.status,
    });
  }
}

/** Hồ sơ nhà vườn `active` của người gọi (chủ hoặc nhân viên). */
export async function artisanProfileOf(
  profiles: Repository<ArtisanProfile>,
  user: AuthUser,
  manager?: EntityManager,
): Promise<ArtisanProfile> {
  const { profile } = await resolveFarmProfile(
    manager ?? transactionRepository(profiles).manager,
    user,
  );
  return profile;
}
