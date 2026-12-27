import type { MoneySource } from './api';

export function sourceKindLabel(row: MoneySource): string | null {
  if (row.retailOrderId) return 'Đơn bán lẻ';
  if (row.tourBookingId) return 'Tham quan vườn';
  if (row.orderId) return 'Đơn sỉ';
  return null;
}

export function sourceKey(row: MoneySource): string | null {
  if (row.retailOrderId) return `retail:${row.retailOrderId}`;
  if (row.tourBookingId) return `tour:${row.tourBookingId}`;
  if (row.orderId) return `order:${row.orderId}`;
  return null;
}

/**
 * Đường dẫn đích cho một dòng tiền của ví nhà vườn (FARM-12).
 * Chỉ gắn bộ lọc tìm theo mã vé khi máy chủ có mã thật, không tự tạo chuỗi giả từ UUID.
 * Trang `/quan-ly/tham-quan` đọc ô tìm kiếm ở tham số `tim`; `buoi=all` bỏ lọc buổi mặc định
 * (buổi sắp tới) để vé của buổi đã qua vẫn hiện trong kết quả.
 */
export function sourcePath(row: MoneySource, code?: string | null): string | undefined {
  if (row.retailOrderId) return `/quan-ly/don-ban-le/${row.retailOrderId}`;
  if (row.tourBookingId) {
    return code
      ? `/quan-ly/tham-quan?buoi=all&tim=${encodeURIComponent(code)}`
      : '/quan-ly/tham-quan?buoi=all';
  }
  return row.orderId ? `/quan-ly/phan-viec/${row.orderId}` : undefined;
}

/**
 * Nhãn liên kết an toàn cho cột nguồn đối chiếu:
 * - Có mã thật từ API (`BL-...`, `YC-...`, `TTV-...`): hiển thị đúng mã đó.
 * - Không có mã thật: hiển thị hành động mở hồ sơ tương ứng, tuyệt đối không cắt UUID hay chế mã giả.
 */
export function sourceLinkLabel(row: MoneySource, code?: string | null): string | null {
  const cleanCode = code?.trim();
  if (cleanCode) return cleanCode;
  if (row.retailOrderId) return 'Xem đơn bán lẻ';
  if (row.tourBookingId) return 'Xem lịch đón khách';
  if (row.orderId) return 'Xem phần việc';
  return null;
}
