import { readyForDelivery } from '../traceability/batch-rules.js';
import { addDays, vnDate, vnMinutes } from '../../common/dates.js';

/** Đích danh một lô cần có ngày thu hoặc thực thu. Hỏi giá sỉ cho mùa tới vẫn mở. */
export function readyForRetail(batch: Parameters<typeof readyForDelivery>[0], deliveryOn: string) {
  return (
    (batch.harvestedQty !== null || Boolean(batch.expectedHarvestOn)) &&
    readyForDelivery(batch, deliveryOn)
  );
}

export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const id = key(item);
    const values = groups.get(id);
    if (values) values.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

export const codAllowed = (amount: bigint, farms: boolean[]) =>
  amount <= 2_000_000n && farms.length > 0 && farms.every(Boolean);

const HOUR = 3_600_000;
const VN_OFFSET = 7 * HOUR;
/** Đặt trước giờ này (giờ Việt Nam) thì giao ngay ngày hôm sau, từ giờ này trở đi giao ngày kế tiếp nữa. */
export const ORDER_CUTOFF_HOUR = 16;
/** Trễ mốc hẹn quá 24 giờ thì coi là quá hẹn: khách được tự hủy cả khi vườn đang chuẩn bị. */
export const OVERDUE_GRACE_MS = 24 * HOUR;
/** Trễ mốc hẹn quá 72 giờ mà chưa giao thì hệ thống tự hủy và hoàn tiền. */
export const AUTO_CANCEL_GRACE_MS = 72 * HOUR;

/** Mốc muộn nhất của lần giao đã hẹn: cuối khung giờ, ngày giao tính theo giờ chốt đơn. */
export function promisedDeliveryEnd(createdAt: Date, timeSlot: string): Date {
  const local = new Date(createdAt.getTime() + VN_OFFSET);
  const [hour = 0, minute = 0] = (timeSlot.split('-')[1] ?? '').split(':').map(Number);
  const days = local.getUTCHours() < ORDER_CUTOFF_HOUR ? 1 : 2;
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, hour, minute) -
      VN_OFFSET,
  );
}

/** Ngày giao dùng chung cho giỏ và xác nhận, dựa vào đồng hồ máy chủ. */
export function retailPromise(now: Date) {
  const deliveryOn = vnDate(promisedDeliveryEnd(now, '08:00-11:00'));
  const afterCutoff = vnMinutes(now) >= ORDER_CUTOFF_HOUR * 60;
  const label = deliveryOn.split('-').reverse().join('/');
  return {
    deliveryOn,
    afterCutoff,
    cutoffHint: afterCutoff
      ? `Đã qua giờ chốt 16:00. Dự kiến giao ${label}.`
      : `Chốt trước 16:00 giờ Việt Nam để nhận hoa ngày ${label}.`,
  };
}

/** Ngưỡng tạo đơn (loại trừ), đảo ngược cùng quy tắc giờ chốt để lọc trước khi phân trang. */
export function overdueCreatedBefore(now: Date, slot: string): Date {
  const limit = new Date(now.getTime() - OVERDUE_GRACE_MS);
  const day = vnDate(limit);
  const end = new Date(`${day}T${slot.split('-')[1]}:00+07:00`);
  const cutoffDay = addDays(day, limit > end ? -1 : -2);
  return new Date(`${cutoffDay}T${ORDER_CUTOFF_HOUR}:00:00+07:00`);
}

/** Đơn chưa giao xong và đã trễ mốc hẹn hơn 24 giờ. */
export function deliveryOverdue(
  order: { status: string; createdAt: Date; timeSlot: string },
  now: Date,
): boolean {
  return (
    ['confirmed', 'preparing', 'in_transit'].includes(order.status) &&
    now.getTime() >
      promisedDeliveryEnd(order.createdAt, order.timeSlot).getTime() + OVERDUE_GRACE_MS
  );
}
