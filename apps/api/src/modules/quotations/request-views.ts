import { vnDate } from '../../common/dates.js';
import type { MediaView } from '../media/media.service.js';
import { lineTotal } from '../orders/valuation.js';
import type { Bid, QuotationRequest } from './quotation.entities.js';
import type { Revision } from './bid-revision.service.js';
import type { BidLine, RfqLine } from './rfq-lines.js';

/** Phần thông tin chung của yêu cầu, dùng cho cả màn hình khách mua, BQL và nhà vườn. */
export function baseView(request: QuotationRequest, categoryName: string, images: MediaView[]) {
  return {
    id: request.id,
    code: request.code,
    title: request.title,
    status: request.status,
    version: request.version,
    specification: request.specification,
    quantity: request.quantity,
    unit: request.unit,
    neededOn: request.neededOn,
    bidDeadline: request.bidDeadline?.toISOString() ?? null,
    // Hạn ban đầu nếu yêu cầu từng được gia hạn (QT-BG-20); để hiện "Đã gia hạn từ …" cho cả hai phía.
    originalBidDeadline: request.originalBidDeadline?.toISOString() ?? null,
    bidsClosedAt: request.bidsClosedAt?.toISOString() ?? null,
    coordinationRequestedAt: request.coordinationRequestedAt?.toISOString() ?? null,
    receiveMethod: request.receiveMethod,
    deliveryTimeSlot: request.deliveryTimeSlot,
    deliveryAddress: request.deliveryAddress,
    desiredUnitPrice: request.desiredUnitPrice,
    scope: request.scope,
    categoryId: request.categoryId,
    categoryName,
    referenceProductId: request.referenceProductId,
    cancelReason: request.cancelReason,
    cancelledBy: request.cancelledBy,
    sentAt: request.sentAt?.toISOString() ?? null,
    createdAt: request.createdAt.toISOString(),
    images,
  };
}

/** Hình dạng một chào giá trong API (kèm các dòng chào, dòng yêu cầu và đề nghị chỉnh sửa nếu có). */
export function bidView(
  bid: Bid,
  request: QuotationRequest,
  artisan: { slug: string; name: string; avatar: MediaView | null } | null,
  quoteLines?: BidLine[],
  requestLines?: RfqLine[],
  revision?: Revision,
) {
  return {
    id: bid.id,
    artisan,
    unitPrice: bid.unitPrice,
    quantity: bid.quantity,
    total: quoteLines
      ? quoteLines.reduce(
          (value, line) => value + lineTotal(line.maxQuantity, Number(line.unitPrice)),
          0,
        )
      : lineTotal(bid.quantity, bid.unitPrice),
    lineItems: quoteLines ?? [],
    revision: revision ?? null,
    deliverableOn: bid.deliverableOn,
    validUntil: bid.validUntil,
    note: bid.note,
    status: bid.status,
    version: bid.version,
    // QT-BG-08: chào giá giao sau ngày cần giao mang nhãn riêng.
    lateDelivery: request.neededOn !== null && bid.deliverableOn > request.neededOn,
    // QT-BG-20: sau gia hạn, chào giá còn hiệu lực nhưng ngày hết hiệu lực đã trước ngày của hạn mới.
    expiresBeforeDeadline:
      bid.status === 'submitted' &&
      request.bidDeadline !== null &&
      bid.validUntil < vnDate(request.bidDeadline),
    coversRequest:
      requestLines?.length && quoteLines
        ? requestLines.every((line) =>
            quoteLines.some(
              (quote) => quote.rfqLineItemId === line.id && quote.maxQuantity >= line.quantity,
            ),
          )
        : request.quantity !== null && bid.quantity >= request.quantity,
    submittedAt: bid.submittedAt.toISOString(),
    updatedAt: bid.updatedAt.toISOString(),
  };
}
