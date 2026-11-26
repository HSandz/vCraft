import type { NotificationInput } from '../notifications/notifications.service.js';
import type { RequestStatus } from '../quotations/quotation.entities.js';
import type { Allocation } from './order.entities.js';

/** Quy tắc thuần kết quả giao đơn hàng (QT-PB-11, QT-PB-12, QĐ-21): dùng chung cho chi tiết đơn và thông báo. */

export interface OrderFulfillment {
  status: RequestStatus;
  partsTotal: number;
  partsDelivered: number;
  cancelledParts: number;
  deliveredQty: number;
  cancelledQty: number;
  shortfallQty: number;
  missingQty: number;
  isFullDelivery: boolean;
}

const UNIT_LABEL: Record<string, string> = {
  canh: 'cành',
  bo: 'bó',
  chau: 'chậu',
  lang: 'lẵng',
};

const formatUnit = (unit: string | null): string => (unit ? (UNIT_LABEL[unit] ?? unit) : 'đơn vị');

/**
 * Tổng hợp trạng thái đơn, lượng đã giao và lượng thiếu từ tập phần phân bổ hiện tại.
 * - QĐ-21 & QT-PB-11: Delivered khi có ít nhất một phần chưa bị hủy và mọi phần chưa hủy đều Đã giao.
 *   Trạng thái không lùi từ In Production về Buyer Accepted.
 * - QT-PB-12 & QT-PB-18: lượng thiếu = lượng ở phần bị hủy (phần chuyển hết có quantity = 0 nên
 *   không tính là thiếu) + lượng giao thiếu ở các phần Đã giao.
 */
export function summarizeOrderFulfillment(
  allocations: readonly Pick<Allocation, 'status' | 'quantity' | 'deliveredQty'>[],
  currentStatus: RequestStatus,
): OrderFulfillment {
  const active = allocations.filter((a) => a.status !== 'cancelled');
  const delivered = allocations.filter((a) => a.status === 'delivered');
  const cancelled = allocations.filter((a) => a.status === 'cancelled');

  let status: RequestStatus;
  if (active.length > 0 && active.every((a) => a.status === 'delivered')) {
    status = 'delivered';
  } else if (
    active.some((a) => a.status === 'in_production' || a.status === 'delivered') ||
    currentStatus === 'in_production'
  ) {
    status = 'in_production';
  } else {
    status = 'accepted';
  }

  const deliveredQty = delivered.reduce((sum, a) => sum + (a.deliveredQty ?? 0), 0);
  const cancelledQty = cancelled.reduce((sum, a) => sum + a.quantity, 0);
  const shortfallQty = delivered.reduce(
    (sum, a) => sum + Math.max(0, a.quantity - (a.deliveredQty ?? 0)),
    0,
  );
  const missingQty = cancelledQty + shortfallQty;

  return {
    status,
    partsTotal: active.length,
    partsDelivered: delivered.length,
    cancelledParts: cancelled.length,
    deliveredQty,
    cancelledQty,
    shortfallQty,
    missingQty,
    isFullDelivery: status === 'delivered' && missingQty === 0,
  };
}

/** Tạo thông báo `order.delivered` khớp số lượng đã giao và lượng thiếu trên chi tiết đơn. */
export function buildDeliveredNotification(input: {
  orderId: string;
  title: string;
  unit: string | null;
  orderQuantity: number;
  summary: OrderFulfillment;
}): NotificationInput {
  const unit = formatUnit(input.unit);
  const delivered = input.summary.deliveredQty.toLocaleString('vi-VN');
  const ordered = input.orderQuantity.toLocaleString('vi-VN');
  const link = `/don-hang/${input.orderId}`;

  if (input.summary.missingQty === 0) {
    return {
      type: 'order.delivered',
      title: `Đơn hàng "${input.title}" đã giao đủ`,
      body: `Đã giao ${delivered}/${ordered} ${unit}.`,
      link,
    };
  }

  const missing = input.summary.missingQty.toLocaleString('vi-VN');
  return {
    type: 'order.delivered',
    title: `Đơn hàng "${input.title}" đã giao (thiếu ${missing} ${unit})`,
    body: `Đã giao ${delivered}/${ordered} ${unit}, thiếu ${missing} ${unit}.`,
    link,
  };
}
