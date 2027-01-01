import { apiFetch, json } from '../../lib/api';
import type { Party, RequestStatus } from '../quotations/api';

export type OrderStatus = RequestStatus | 'awaiting_deposit' | 'disputed' | 'completed';
export const orderStatuses: Record<string, string> = {
  awaiting_deposit: 'Chờ đặt cọc',
  disputed: 'Đang xử lý khiếu nại',
  completed: 'Hoàn tất',
  accepted: 'Khách đã chấp nhận',
  in_production: 'Đang sản xuất',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
};
export const allocationStatuses: Record<string, string> = {
  pending: 'Chờ bắt đầu',
  assigned: 'Chờ bắt đầu',
  packed: 'Đã đóng gói',
  in_transit: 'Đang giao',
  confirmed: 'Đã kiểm nhận',
  disputed: 'Đang khiếu nại',
  reallocated: 'Đã điều phối lại',
  in_production: 'Đang sản xuất',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
};
/** Phản ánh của khách mua về một phần phân bổ (QT-PB-17); chỉ khách mua và BQL nhận được. */
export interface Complaint {
  id: string;
  orderId: string;
  allocationId: string;
  content: string;
  status: 'open' | 'closed';
  version: number;
  reply: string | null;
  createdAt: string;
  closedAt: string | null;
}
export interface AdminComplaint extends Complaint {
  orderCode: string;
  orderTitle: string;
  unit: string | null;
  buyerName: string;
  buyerPhone: string;
  artisanName: string;
  allocationQuantity: number;
  allocationStatus: string | null;
}
/** Đề nghị điều phối lại (QT-PB-18): Chờ xác nhận → Đã áp dụng, Bị từ chối, Đã rút hoặc Hết hiệu lực. */
export const reallocationStatuses: Record<string, string> = {
  pending: 'Chờ xác nhận',
  applied: 'Đã áp dụng',
  declined: 'Bị từ chối',
  withdrawn: 'Đã rút',
  expired: 'Hết hiệu lực',
};
/** Dạng khách mua và BQL thấy; nhà vườn nhận dùng {@link ReallocationForReceiver}. */
export interface Reallocation {
  id: string;
  orderId: string;
  status: 'pending' | 'applied' | 'declined' | 'withdrawn' | 'expired';
  version: number;
  quantity: number;
  /** Đơn giá của phần mới, lấy từ chào giá của nhà vườn nhận. */
  unitPrice: number;
  committedOn: string;
  unit: string | null;
  createdAt: string;
  decidedAt: string | null;
  receiverConfirmedAt: string | null;
  buyerConfirmedAt: string | null;
  sourceAllocationId: string;
  source: { slug: string; name: string } | null;
  receiver: { slug: string; name: string } | null;
  reason: string;
  buyerRequired: boolean;
  valueDelta: number;
  declinedBy: 'receiver' | 'buyer' | null;
  declineReason: string | null;
  expiredReason: string | null;
  appliedAllocationId: string | null;
}
/** Nhà vườn nhận chỉ thấy phần của mình: không có nhà vườn nguồn, lý do hay chênh lệch giá trị. */
export interface ReallocationForReceiver {
  id: string;
  orderId: string;
  status: Reallocation['status'];
  version: number;
  quantity: number;
  unitPrice: number;
  committedOn: string;
  unit: string | null;
  requestCode: string;
  requestTitle: string;
  createdAt: string;
}
export interface ReallocationCandidates {
  allocationId: string;
  quantity: number;
  unitPrice: number;
  eligible: boolean;
  reason: string | null;
  items: {
    bidId: string;
    artisan: { slug: string; name: string };
    unitPrice: number;
    deliverableOn: string;
    validUntil: string;
    bidQuantity: number;
    held: number;
    maxQuantity: number;
  }[];
}
export interface BatchLink {
  id: string;
  code: string;
  name: string;
  productName: string;
  allocatedQty?: number;
  unit?: string;
  status?: string;
  tracked?: boolean;
  availableQty?: number | null;
  saleEndsOn?: string | null;
  acceptsNewOrders?: boolean;
}
export interface DeliveryItem {
  refId: string;
  quantity: number;
}
export interface LineSource {
  rfqLineItemId: string;
  batchId: string;
}
export interface Allocation {
  lineSources?: LineSource[] | null;
  lineCategories?: Record<string, string>;
  deliveredItems?: DeliveryItem[] | null;
  shortRefundPreviewVnd?: string | null;
  disputeId?: string | null;
  disputeStatus?:
    'awaiting_vendor_response' | 'under_mediation' | 'resolved' | 'replacement' | 'closed' | null;
  disputeDueAt?: string | null;
  replacementShipmentId?: string | null;
  hasOpenShipment?: boolean;
  id: string;
  artisanId?: string;
  contractSnapshot?: {
    lines?: {
      rfqLineItemId: string;
      title: string;
      unit: string;
      quantity: number;
      unitPriceVnd: string;
      batchId?: string | null;
    }[];
  };
  artisan: Party | null;
  contact: { address: string; phone: string } | null;
  status: string;
  quantity: number;
  unitPrice: number;
  total: number;
  committedOn: string;
  late: boolean;
  startedOn: string | null;
  deliveredOn: string | null;
  deliveredQty: number | null;
  shortfallReason: string | null;
  /** Tiền hoàn cho số chưa giao khi BQL đã chốt giao thiếu; nhà vườn không nhận trường này. */
  shortRefundVnd?: number | null;
  netAfterFeesVnd?: string;
  cancelReason: string | null;
  receivedAt: string | null;
  inspectionEndsAt?: string | null;
  canReview?: boolean;
  review?: { id: string; overallRating: number; createdAt: string } | null;
  /** Không có ở phản hồi cho nhà vườn. */
  complaints?: Complaint[];
  notes: { id: string; note: string; at: string }[];
  batches: BatchLink[];
}
/** Một dòng của `GET /api/admin/retail-orders`. */
export interface AdminRetailOrder {
  id: string;
  code: string;
  farmName: string;
  buyerName: string;
  totalVnd: string | number;
  status: string;
  createdAt: string;
  version: number;
  expectedDeliveryEnd: string;
  overdue: boolean;
  reportedMissingAt: string | null;
  missingAcknowledgedAt: string | null;
  suspended: boolean;
  batchRevoked: boolean;
  canAcknowledge: boolean;
  /** Người xem được hủy đơn này (điều phối, đơn chưa giao xong). */
  canCancel: boolean;
}
export interface OrderSummary {
  units?: string[];
  unitTotals?: { unit: string; quantity: number }[];
  lateParts?: number;
  workStatus?: string;
  committedOn?: string | null;
  id: string;
  requestId: string;
  code: string;
  title: string;
  status: OrderStatus;
  quantity: number;
  unit: string;
  neededOn: string;
  partsTotal: number;
  partsDelivered: number;
  late: boolean;
  totalValue?: number;
  /** Chỉ BQL nhận trường này. */
  buyerName?: string;
  /** Khách mua: có đề nghị điều phối lại đang chờ chính khách xác nhận. */
  awaitingBuyer?: boolean;
}
export interface OrderDetail {
  canViewRequest?: boolean;
  categoryId: string;
  deliveryTimeSlot?: string | null;
  id: string;
  requestId: string;
  code: string;
  title: string;
  status: OrderStatus;
  specification: string;
  unit: string;
  orderQuantity: number;
  requestQuantity: number;
  commercial?: boolean;
  depositDueAt?: string | null;
  neededOn: string;
  receiveMethod: string;
  deliveryAddress: string | null;
  cancelReason: string | null;
  buyer: { name: string; email: string; phone: string; organization: string | null };
  allocations: Allocation[];
  /** Chỉ khách mua và BQL nhận được (QT-PB-18). */
  reallocations?: Reallocation[];
  totalValue?: number;
  partsTotal?: number;
  partsDelivered?: number;
  deliveredQty?: number;
  /** Số lượng thiếu: phần bị hủy cộng phần giao thiếu (QT-PB-12). */
  missingQty?: number;
}

/** Nhà vườn ghi tiến độ (`progress`) hoặc xác nhận đã giao (`deliver`) cho một phần việc; `endpoint` là đường dẫn phần việc. */
export const submitAllocationUpdate = (
  endpoint: string,
  mode: 'progress' | 'deliver',
  body: Record<string, unknown>,
) => apiFetch(`${endpoint}/${mode}`, json('POST', body));

export const linkAllocationLines = (id: string, lineSources: LineSource[]) =>
  apiFetch(`/api/allocations/${id}/batches`, json('PUT', { lineSources }));

/** Liên kết các lô hoa công bố với một phần việc (thay toàn bộ danh sách đang có). */
export const linkAllocationBatches = (
  allocationId: string,
  items: { batchId: string; allocatedQty: number }[],
) => apiFetch(`/api/allocations/${allocationId}/batches`, json('PUT', { items }));
