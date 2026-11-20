import type { Party, RequestStatus } from '../quotations/api';

export const orderStatuses = {
  accepted: 'Khách đã chấp nhận',
  in_production: 'Đang sản xuất',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
};
export const allocationStatuses: Record<string, string> = {
  pending: 'Chờ bắt đầu',
  assigned: 'Chờ bắt đầu',
  in_production: 'Đang sản xuất',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
};
export interface BatchLink {
  id: string;
  code: string;
  name: string;
  productName: string;
}
export interface Allocation {
  id: string;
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
  cancelReason: string | null;
  receivedAt: string | null;
  notes: { id: string; note: string; at: string }[];
  batches: BatchLink[];
}
export interface OrderSummary {
  id: string;
  requestId: string;
  code: string;
  title: string;
  status: RequestStatus;
  quantity: number;
  unit: string;
  neededOn: string;
  partsTotal: number;
  partsDelivered: number;
  late: boolean;
  totalValue?: number;
}
export interface OrderDetail {
  id: string;
  requestId: string;
  code: string;
  title: string;
  status: RequestStatus;
  specification: string;
  unit: string;
  orderQuantity: number;
  requestQuantity: number;
  neededOn: string;
  receiveMethod: string;
  deliveryAddress: string | null;
  cancelReason: string | null;
  buyer: { name: string; email: string; phone: string; organization: string | null };
  allocations: Allocation[];
  totalValue?: number;
  partsTotal?: number;
  partsDelivered?: number;
  deliveredQty?: number;
  shortfallQty?: number;
}
