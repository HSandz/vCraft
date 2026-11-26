import type { Bid, RequestStatus } from '../quotations/quotation.entities.js';
import { bidIsExpired } from '../quotations/request-rules.js';
import type { AllocationStatus } from './order.entities.js';
import { reallocationDelta } from './valuation.js';

/**
 * Quy tắc thuần của điều phối lại (QT-PB-18, QĐ-18): dùng cả khi BQL lập đề nghị lẫn khi áp dụng, nên điều
 * kiện được kiểm tra lại trên dữ liệu hiện tại ngay trước khi ghi. Không phụ thuộc framework hay ORM (KT-06).
 */

export interface ReallocationSnapshot {
  requestStatus: RequestStatus;
  source: { artisanId: string; status: AllocationStatus; quantity: number };
  receiver: {
    artisanId: string;
    accountActive: boolean;
    profilePublic: boolean;
    bid: Pick<Bid, 'status' | 'quantity' | 'validUntil' | 'deliverableOn'> | null;
    /** Tổng số lượng nhà vườn nhận đang giữ trong đơn, trên mọi phần chưa bị hủy (QT-DT-06). */
    held: number;
  };
}

export type ReallocationProblem =
  | { kind: 'order'; message: string }
  | { kind: 'source'; message: string }
  | { kind: 'receiver'; message: string }
  | { kind: 'quantity'; message: string };

/** Chào giá còn dùng được để nhận thêm: đã từng được nộp hợp lệ (Được chọn hoặc Không được chọn) và chưa quá hạn. */
export function bidUsable(
  bid: ReallocationSnapshot['receiver']['bid'],
  now: Date,
): bid is NonNullable<ReallocationSnapshot['receiver']['bid']> {
  return bid !== null && ['chosen', 'not_chosen'].includes(bid.status) && !bidIsExpired(bid, now);
}

/** Số lượng tối đa có thể chuyển: không quá số lượng phần nguồn và không quá phần chào giá còn lại của nhà vườn nhận. */
export function maxMovable(s: ReallocationSnapshot): number {
  const room = s.receiver.bid ? s.receiver.bid.quantity - s.receiver.held : 0;
  return Math.max(0, Math.min(s.source.quantity, room));
}

/** Trả lỗi đầu tiên của đề nghị chuyển `quantity` theo snapshot, hoặc null khi hợp lệ. */
export function checkReallocation(
  s: ReallocationSnapshot,
  quantity: number,
  now: Date,
): ReallocationProblem | null {
  if (!['accepted', 'in_production'].includes(s.requestStatus)) {
    return {
      kind: 'order',
      message: 'Đơn hàng không còn đang thực hiện nên không điều phối lại được.',
    };
  }
  if (!['pending', 'in_production'].includes(s.source.status)) {
    return {
      kind: 'source',
      message: 'Chỉ điều phối lại được phần đang chờ bắt đầu hoặc đang sản xuất.',
    };
  }
  if (s.receiver.artisanId === s.source.artisanId) {
    return { kind: 'receiver', message: 'Không chuyển sang chính nhà vườn đang giữ phần này.' };
  }
  if (!s.receiver.accountActive || !s.receiver.profilePublic) {
    return {
      kind: 'receiver',
      message: 'Nhà vườn nhận hiện không hoạt động hoặc chưa có hồ sơ công khai.',
    };
  }
  if (!bidUsable(s.receiver.bid, now)) {
    return {
      kind: 'receiver',
      message: 'Chào giá của nhà vườn nhận không còn trong thời hạn hiệu lực.',
    };
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    return { kind: 'quantity', message: 'Số lượng chuyển phải là số nguyên từ 1.' };
  }
  if (quantity > s.source.quantity) {
    return {
      kind: 'quantity',
      message: `Số lượng chuyển vượt số lượng của phần này (${s.source.quantity.toLocaleString('vi-VN')}).`,
    };
  }
  const room = s.receiver.bid.quantity - s.receiver.held;
  if (quantity > room) {
    return {
      kind: 'quantity',
      message:
        room > 0
          ? `Nhà vườn nhận chỉ còn nhận thêm được tối đa ${room.toLocaleString('vi-VN')} (đã chào ${s.receiver.bid.quantity.toLocaleString('vi-VN')}, đang giữ ${s.receiver.held.toLocaleString('vi-VN')} trong đơn này).`
          : 'Nhà vườn nhận đã giữ đủ số lượng đã chào trong đơn này.',
    };
  }
  return null;
}

/** Thay đổi tổng giá trị đơn khi chuyển `quantity` từ giá nguồn sang giá nhận; khách mua chỉ phải xác nhận khi dương. */
export function valueDelta(quantity: number, sourcePrice: number, receiverPrice: number): number {
  return reallocationDelta(quantity, sourcePrice, receiverPrice);
}
export const buyerMustConfirm = (delta: number): boolean => delta > 0;

/** Đã đủ xác nhận để áp dụng: nhà vườn nhận, và khách mua nếu tổng giá trị tăng. */
export function fullyConfirmed(p: {
  buyerRequired: boolean;
  receiverConfirmedAt: Date | null;
  buyerConfirmedAt: Date | null;
}): boolean {
  return p.receiverConfirmedAt !== null && (!p.buyerRequired || p.buyerConfirmedAt !== null);
}
