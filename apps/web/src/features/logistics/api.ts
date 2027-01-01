import { apiFetch, json } from '../../lib/api';

/** Người giao ghi nhận bàn giao: tên người nhận, mã 4 số và ghi chú (ảnh tải riêng bằng `uploadEvidence`). */
export const deliverShipment = (shipmentId: string, body: Record<string, unknown>) =>
  apiFetch(`/api/shipments/${shipmentId}/deliver`, json('POST', body));

/** Nhà vườn lập chuyến giao cho một phần việc đã đóng gói. */
export const createShipment = (allocationId: string, body: Record<string, unknown>) =>
  apiFetch(`/api/allocations/${allocationId}/shipments`, json('POST', body));

export const reconcileShipment = (
  id: string,
  items: { refId: string; quantity: number }[],
  reason: string,
) => apiFetch(`/api/admin/shipments/${id}/reconcile-items`, json('POST', { items, reason }));

/** Điều phối viên gộp nhiều phần việc của một đơn vào một chuyến xe lạnh. */
export const createManifest = (orderId: string, body: Record<string, unknown>) =>
  apiFetch(`/api/orders/${orderId}/manifests`, json('POST', body));
