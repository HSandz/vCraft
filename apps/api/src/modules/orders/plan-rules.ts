import type {
  Bid,
  CompleteQuotationRequest,
  RequestStatus,
} from '../quotations/quotation.entities.js';
import type { Allocation } from './order.entities.js';

/** Quy tắc thuần của phương án cung ứng và đơn hàng (KT-06). Không phụ thuộc framework hay ORM. */

export interface LineInput {
  bidId: string;
  quantity: number;
}

/**
 * QT-PB-05: gợi ý phương án ban đầu. Ưu tiên chào giá giao kịp ngày cần giao, đơn giá thấp trước; cùng
 * giá thì giao sớm hơn, rồi nộp sớm hơn. Chào giá giao trễ chỉ dùng khi chưa đủ số lượng.
 */
export function suggestPlan(
  request: Pick<CompleteQuotationRequest, 'quantity' | 'neededOn'>,
  bids: Pick<Bid, 'id' | 'unitPrice' | 'quantity' | 'deliverableOn' | 'submittedAt' | 'status'>[],
): { lines: (LineInput & { late: boolean })[]; shortfall: number } {
  const live = bids.filter((b) => b.status === 'submitted');
  const order = (a: (typeof live)[number], b: (typeof live)[number]) =>
    a.unitPrice - b.unitPrice ||
    a.deliverableOn.localeCompare(b.deliverableOn) ||
    a.submittedAt.getTime() - b.submittedAt.getTime();
  const onTime = live.filter((b) => b.deliverableOn <= request.neededOn).sort(order);
  const late = live.filter((b) => b.deliverableOn > request.neededOn).sort(order);
  const lines: (LineInput & { late: boolean })[] = [];
  let remaining = request.quantity;
  for (const bid of [...onTime, ...late]) {
    if (remaining <= 0) break;
    const quantity = Math.min(bid.quantity, remaining);
    lines.push({ bidId: bid.id, quantity, late: bid.deliverableOn > request.neededOn });
    remaining -= quantity;
  }
  return { lines, shortfall: Math.max(0, remaining) };
}

export type LineErrors = Record<string, string[]>;

/**
 * QT-PB-02…04: mỗi dòng gắn một chào giá còn hiệu lực của chính yêu cầu, mỗi nhà vườn tối đa một dòng,
 * số lượng từ 1 đến số nhà vườn đã chào, tổng lớn hơn 0 và không vượt số lượng yêu cầu.
 * Trả lỗi theo dòng để giao diện đặt đúng chỗ (NT-ORD-01-3).
 */
export function validateLines(
  lines: LineInput[],
  bids: Pick<Bid, 'id' | 'artisanId' | 'quantity' | 'status' | 'requestId'>[],
  request: Pick<CompleteQuotationRequest, 'id' | 'quantity'>,
): LineErrors {
  const errors: LineErrors = {};
  const add = (key: string, message: string) => (errors[key] ??= []).push(message);
  const seen = new Set<string>();
  let total = 0;
  if (lines.length === 0) add('lines', 'Phương án cần có ít nhất một dòng.');
  lines.forEach((line, i) => {
    const bid = bids.find((b) => b.id === line.bidId && b.requestId === request.id);
    if (!bid || bid.status !== 'submitted') {
      add(`lines.${i}.bidId`, 'Chào giá này không còn hiệu lực hoặc không thuộc yêu cầu.');
      return;
    }
    if (seen.has(bid.artisanId))
      add(`lines.${i}.bidId`, 'Mỗi nhà vườn chỉ có một dòng trong phương án.');
    seen.add(bid.artisanId);
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      add(`lines.${i}.quantity`, 'Số lượng phải là số nguyên từ 1.');
    } else if (line.quantity > bid.quantity) {
      add(
        `lines.${i}.quantity`,
        `Số lượng vượt quá số lượng nhà vườn đã chào (${bid.quantity.toLocaleString('vi-VN')}).`,
      );
    } else {
      total += line.quantity;
    }
  });
  if (Object.keys(errors).length === 0) {
    if (total < 1) add('lines', 'Tổng số lượng phải lớn hơn 0.');
    if (total > request.quantity) {
      add(
        'lines',
        `Tổng số lượng (${total.toLocaleString('vi-VN')}) vượt số lượng yêu cầu (${request.quantity.toLocaleString('vi-VN')}).`,
      );
    }
  }
  return errors;
}

/**
 * QT-PB-11: trạng thái luồng sau khi chấp nhận được tổng hợp từ các phần chưa bị hủy và không bao giờ
 * lùi. Một phần đã bắt đầu rồi bị hủy không đưa đơn về Buyer Accepted.
 */
export function aggregateStatus(
  allocations: Pick<Allocation, 'status'>[],
  current: RequestStatus,
): RequestStatus {
  const active = allocations.filter((a) => a.status !== 'cancelled');
  if (active.length > 0 && active.every((a) => a.status === 'delivered')) return 'delivered';
  const started = active.some((a) => a.status === 'in_production' || a.status === 'delivered');
  if (started || current === 'in_production') return 'in_production';
  return 'accepted';
}

/** QT-PB-14: nhãn Trễ hạn là giá trị tính toán, không phải trạng thái. */
export function isLate(a: Pick<Allocation, 'status' | 'committedOn'>, today: string): boolean {
  return (a.status === 'pending' || a.status === 'in_production') && a.committedOn < today;
}
