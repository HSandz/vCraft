import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { BiddingService } from './bidding.service.js';
import type { BidDto, DraftRequestDto } from './quotations.dto.js';
import { RequestDraftingService } from './request-drafting.service.js';
import { RequestLifecycleService } from './request-lifecycle.service.js';
import { RequestQueryService } from './request-query.service.js';

export { REQUEST_OWNER, formatDay, formatDeadline, unitName } from './request-format.js';

/**
 * Cửa vào của nghiệp vụ yêu cầu báo giá cho controller và seed. Không chứa logic: mỗi phương thức chuyển cho
 * dịch vụ đúng nhóm use case.
 *
 * - `RequestDraftingService`: soạn, gửi, sao chép yêu cầu (khách mua).
 * - `RequestLifecycleService`: hủy, đóng sớm, nhờ BQL điều phối, gia hạn, ảnh, phản ứng khi khóa tài khoản.
 * - `BiddingService`: nhà vườn chào giá, rút, từ chối.
 * - `RequestQueryService`: danh sách và chi tiết cho khách mua, BQL, nhà vườn.
 */
@Injectable()
export class QuotationsService {
  constructor(
    private readonly drafting: RequestDraftingService,
    private readonly lifecycle: RequestLifecycleService,
    private readonly bidding: BiddingService,
    private readonly queries: RequestQueryService,
  ) {}

  suitableCount(user: AuthUser, categoryId: string) {
    return this.drafting.suitableCount(user, categoryId);
  }

  createDraft(user: AuthUser, dto: DraftRequestDto) {
    return this.drafting.createDraft(user, dto);
  }

  updateDraft(user: AuthUser, id: string, dto: DraftRequestDto) {
    return this.drafting.updateDraft(user, id, dto);
  }

  deleteDraft(user: AuthUser, id: string) {
    return this.drafting.deleteDraft(user, id);
  }

  send(user: AuthUser, id: string) {
    return this.drafting.send(user, id);
  }

  duplicate(user: AuthUser, id: string) {
    return this.drafting.duplicate(user, id);
  }

  cancel(user: AuthUser, id: string, reason: string | null) {
    return this.lifecycle.cancel(user, id, reason);
  }

  closeBidding(user: AuthUser, id: string) {
    return this.lifecycle.closeBidding(user, id);
  }

  requestCoordination(user: AuthUser, id: string) {
    return this.lifecycle.requestCoordination(user, id);
  }

  extendBidding(user: AuthUser, id: string, deadlineIso: string) {
    return this.lifecycle.extendBidding(user, id, deadlineIso);
  }

  submitBid(user: AuthUser, requestId: string, dto: BidDto) {
    return this.bidding.submitBid(user, requestId, dto);
  }

  withdrawBid(user: AuthUser, requestId: string) {
    return this.bidding.withdrawBid(user, requestId);
  }

  decline(user: AuthUser, requestId: string, reason: string | null) {
    return this.bidding.decline(user, requestId, reason);
  }

  listReceived(user: AuthUser, query: { status?: string; page: number }) {
    return this.queries.listReceived(user, query);
  }

  getReceived(user: AuthUser, id: string) {
    return this.queries.getReceived(user, id);
  }

  listOwn(...args: Parameters<RequestQueryService['listOwn']>) {
    return this.queries.listOwn(...args);
  }

  listForAdmin(...args: Parameters<RequestQueryService['listForAdmin']>) {
    return this.queries.listForAdmin(...args);
  }

  detailForOwner(user: AuthUser, id: string) {
    return this.queries.detailForOwner(user, id);
  }

  detailForAdmin(id: string) {
    return this.queries.detailForAdmin(id);
  }
}
