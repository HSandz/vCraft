import type { Media } from '../../lib/types';

export const quotePath = '/api/quotation-requests';
export const buyerRequests = '/yeu-cau-bao-gia';
export const requestStages = {
  draft: 'Nháp',
  sent: 'Đã gửi tới nhà vườn',
  bidding: 'Nhà vườn chào giá',
  accepted: 'Khách đã chấp nhận',
  in_production: 'Đang sản xuất',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
  unfulfilled: 'Không thành',
};
export type RequestStatus = keyof typeof requestStages;
export const bidStatus: Record<string, string> = {
  submitted: 'Đang có hiệu lực',
  withdrawn: 'Đã rút',
  accepted: 'Được chọn',
  rejected: 'Không được chọn',
  expired: 'Hết hiệu lực',
  selected: 'Được chọn',
  not_selected: 'Không được chọn',
};

export interface Party {
  name: string;
  slug: string;
}

export interface RequestSummary {
  id: string;
  code: string;
  title: string | null;
  status: RequestStatus;
  phase: 'receiving' | 'closed' | null;
  quantity: number | null;
  unit: string | null;
  category: string;
  neededOn: string | null;
  bidDeadline: string | null;
  coordinationRequestedAt: string | null;
  liveBids: number;
}

export interface Bid {
  id: string;
  artisan: Party | null;
  unitPrice: number;
  quantity: number;
  total: number;
  deliverableOn: string;
  validUntil: string;
  note: string | null;
  status: string;
  version: number;
  lateDelivery: boolean;
  coversRequest: boolean;
}

export interface RequestDetail extends RequestSummary {
  version: number;
  categoryId: string | null;
  categoryName: string;
  referenceProductId: string | null;
  referenceProduct: Party | null;
  scope: string | null;
  target: Party | null;
  specification: string | null;
  receiveMethod: string | null;
  deliveryAddress: string | null;
  desiredUnitPrice: number | null;
  contact: { name: string | null; phone: string | null; email: string | null };
  images: Media[];
  bids: Bid[];
  awaitingPlanId: string | null;
  orderId: string | null;
  nextStep: { actor: string | null; text: string };
  cancelReason: string | null;
}

export interface PlanLine {
  id: string;
  bidId: string;
  artisan: Party | null;
  quantity: number;
  bidQuantity: number;
  total: number;
  unitPrice: number;
  deliverableOn: string;
  late: boolean;
}

export interface Plan {
  id: string;
  version: number;
  status: string;
  partial: boolean;
  shortfall: number;
  totalQuantity: number;
  totalValue: number;
  lines: PlanLine[];
  note: string | null;
  rejectReason: string | null;
  sentAt: string | null;
  unit: string;
}
