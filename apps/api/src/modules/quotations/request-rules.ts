import { vnDate, vnEndOfDay } from '../../common/dates.js';
import type { Bid, QuotationRequest, RequestStatus } from './quotation.entities.js';

/**
 * Quy tắc thuần của yêu cầu báo giá (KT-06, KT-08): không phụ thuộc framework hay ORM.
 * Mọi trạng thái suy ra từ đồng hồ đều là hàm của các mốc đã lưu và thời điểm hiện tại.
 */

export const OPEN_STATUSES: RequestStatus[] = ['sent', 'bidding'];
export const FINAL_STATUSES: RequestStatus[] = ['delivered', 'cancelled', 'unfulfilled'];

export type Actor = 'buyer' | 'artisan' | 'admin' | 'system';
export type Command =
  | 'send'
  | 'first_bid'
  | 'accept'
  | 'start_first_allocation'
  | 'deliver_all'
  | 'cancel_before_accept'
  | 'cancel_after_accept'
  | 'unfulfil';

/**
 * Bảng chuyển tiếp CT-01…CT-09: trạng thái nguồn, lệnh, ai thực hiện, trạng thái đích.
 * Không có chuyển tiếp ngược và không bỏ bước (SRS 7.5).
 */
const TRANSITIONS: Record<Command, { from: RequestStatus[]; to: RequestStatus; actors: Actor[] }> =
  {
    send: { from: ['draft'], to: 'sent', actors: ['buyer'] },
    first_bid: { from: ['sent'], to: 'bidding', actors: ['system'] },
    accept: { from: ['bidding'], to: 'accepted', actors: ['buyer'] },
    start_first_allocation: { from: ['accepted'], to: 'in_production', actors: ['system'] },
    deliver_all: { from: ['in_production'], to: 'delivered', actors: ['system'] },
    cancel_before_accept: {
      from: ['draft', 'sent', 'bidding'],
      to: 'cancelled',
      actors: ['buyer', 'admin'],
    },
    cancel_after_accept: {
      from: ['accepted', 'in_production'],
      to: 'cancelled',
      actors: ['admin'],
    },
    unfulfil: { from: ['sent', 'bidding'], to: 'unfulfilled', actors: ['system'] },
  };

export function nextStatus(
  from: RequestStatus,
  command: Command,
  actor: Actor,
): RequestStatus | null {
  const rule = TRANSITIONS[command];
  return rule.from.includes(from) && rule.actors.includes(actor) ? rule.to : null;
}

export type Phase = 'receiving' | 'closed';

/** Giai đoạn nhận chào giá: tính từ hạn nhận và thời điểm đóng sớm, không phải trạng thái lưu (SRS 7.5). */
export function biddingPhase(
  request: Pick<QuotationRequest, 'status' | 'bidDeadline' | 'bidsClosedAt'>,
  now: Date,
): Phase | null {
  if (!OPEN_STATUSES.includes(request.status)) return null;
  if (!request.bidDeadline || request.bidsClosedAt || now.getTime() > request.bidDeadline.getTime())
    return 'closed';
  return 'receiving';
}

/** QT-BG-08: hết hiệu lực khi quá ngày hết hiệu lực hoặc quá ngày giao được. */
export function bidIsExpired(bid: Pick<Bid, 'validUntil' | 'deliverableOn'>, now: Date): boolean {
  const today = vnDate(now);
  return bid.validUntil < today || bid.deliverableOn < today;
}

/** Hạn nhận chào giá mặc định: 23:59 ngày thứ ba sau ngày tạo, không muộn hơn hết ngày cần giao (QĐ-23). */
export function defaultBidDeadline(now: Date, neededOn: string): Date {
  const created = vnDate(now);
  const target = new Date(Date.parse(`${created}T00:00:00Z`) + 3 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const limit = vnEndOfDay(neededOn);
  const candidate = vnEndOfDay(target);
  return candidate.getTime() > limit.getTime() ? limit : candidate;
}

/**
 * Đến lượt khách mua quyết định: nháp chờ gửi, hoặc đang chào giá mà chưa nhờ BQL điều phối, hoặc có
 * phương án đang chờ khách duyệt. Đây là cùng điều kiện `nextStep` trả `actor: 'buyer'`; bản SQL
 * `buyerTurnWhere` (danh sách lọc “Đến lượt bạn”) phải khớp hàm này. Kiểm thử tích hợp so hai kết quả.
 */
export function isBuyerTurn(
  request: Pick<QuotationRequest, 'status' | 'coordinationRequestedAt'>,
  planAwaitingBuyer: boolean,
): boolean {
  if (request.status === 'draft') return true;
  if (request.status !== 'bidding') return false;
  return planAwaitingBuyer || !request.coordinationRequestedAt;
}

/** Điều kiện SQL tương ứng `isBuyerTurn` trên bí danh bảng yêu cầu `alias` và bảng phương án chờ duyệt. */
export function buyerTurnWhere(alias: string): string {
  return `(${alias}.status = 'draft' OR (${alias}.status = 'bidding' AND (${alias}.coordinationRequestedAt IS NULL OR EXISTS (SELECT 1 FROM supply_plans "sp" WHERE "sp"."requestId" = ${alias}.id AND "sp"."status" = 'awaiting_buyer'))))`;
}

/**
 * Quy tắc của hạn nhận chào giá (SRS 8.3), dùng chung cho lúc tạo yêu cầu và lúc gia hạn (QT-BG-20): phải sau
 * thời điểm hiện tại và không muộn hơn hết ngày cần giao. Trả thông báo lỗi, hoặc null khi hợp lệ.
 */
export function bidDeadlineError(deadline: Date, neededOn: string, now: Date): string | null {
  if (deadline.getTime() <= now.getTime()) return 'Hạn nhận chào giá phải sau thời điểm hiện tại.';
  if (deadline.getTime() > vnEndOfDay(neededOn).getTime()) {
    return 'Hạn nhận chào giá không được muộn hơn hết ngày cần giao.';
  }
  return null;
}

export interface NextStep {
  actor: Actor | null;
  text: string;
}

/** "Bước kế tiếp do ai thực hiện" cho màn hình chi tiết (NT-QUO-02-4). */
export function nextStep(
  request: Pick<
    QuotationRequest,
    'status' | 'scope' | 'bidDeadline' | 'bidsClosedAt' | 'coordinationRequestedAt'
  >,
  now: Date,
  planAwaitingBuyer: boolean,
): NextStep {
  switch (request.status) {
    case 'draft':
      return { actor: 'buyer', text: 'Khách mua kiểm tra rồi gửi yêu cầu tới nhà vườn.' };
    case 'sent':
      return { actor: 'artisan', text: 'Các nhà vườn được nhận xem yêu cầu và gửi chào giá.' };
    case 'bidding': {
      if (planAwaitingBuyer) {
        return { actor: 'buyer', text: 'Khách mua xem phương án của BQL, chấp nhận hoặc từ chối.' };
      }
      if (request.coordinationRequestedAt) {
        return { actor: 'admin', text: 'BQL lập phương án cung ứng từ các chào giá.' };
      }
      return biddingPhase(request, now) === 'receiving'
        ? {
            actor: 'buyer',
            text: 'Khách mua chấp nhận một chào giá đủ số lượng, hoặc nhờ BQL điều phối.',
          }
        : {
            actor: 'buyer',
            text: 'Hết thời gian nhận chào giá: khách mua chấp nhận một chào giá hoặc nhờ BQL điều phối.',
          };
    }
    case 'accepted':
      return { actor: 'artisan', text: 'Các nhà vườn xác nhận bắt đầu phần việc của mình.' };
    case 'in_production':
      return { actor: 'artisan', text: 'Các nhà vườn thực hiện và ghi nhận giao từng phần.' };
    default:
      return { actor: null, text: 'Yêu cầu đã kết thúc.' };
  }
}
