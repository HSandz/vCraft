import { ApiError, apiFetch, json } from '../../lib/api';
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
  chosen: 'Được chọn',
  not_chosen: 'Không được chọn',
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
  /** Hạn ban đầu, chỉ có khi yêu cầu từng được gia hạn (QT-BG-20). */
  originalBidDeadline?: string | null;
  coordinationRequestedAt: string | null;
  liveBids: number;
  /** Ai làm tiếp theo; API chỉ trả ở danh sách của khách mua và BQL. */
  nextStep?: { actor: string | null; text: string };
}

/** Sáu bước của một yêu cầu thành công, theo thứ tự (SRS 7.5); Đã hủy và Không thành là điểm dừng, không phải bước. */
export const requestFlow = [
  'draft',
  'sent',
  'bidding',
  'accepted',
  'in_production',
  'delivered',
] as const;

export interface RfqLine {
  id: string;
  categoryId: string;
  productId: string | null;
  variantId: string | null;
  title: string;
  quantity: number;
  unit: string;
  specNote: string | null;
}
export interface Bid {
  lineItems?: {
    rfqLineItemId: string;
    unitPrice: string;
    maxQuantity: number;
    batchId: string | null;
  }[];
  revision?: {
    status: string;
    bidVersion: number;
    note: string | null;
    reason: string | null;
    targetDeliverableOn: string | null;
    prices: { rfqLineItemId: string; targetUnitPrice: string }[];
  } | null;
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
  /** Điểm đánh giá công khai của nhà vườn; chỉ có ở chi tiết cho khách mua và BQL. */
  rating?: { average: number; count: number } | null;
  /** Còn hiệu lực nhưng ngày hết hiệu lực trước ngày của hạn nhận mới sau khi gia hạn (QT-BG-20). */
  expiresBeforeDeadline: boolean;
}

export interface RequestDetail extends RequestSummary {
  version: number;
  categoryId: string | null;
  categoryName: string;
  referenceProductId: string | null;
  referenceProduct: (Party & { bundleSize: number | null; seasonMonths: number[] }) | null;
  scope: string | null;
  target: Party | null;
  targetFarms?: (Party & { id: string })[];
  invitedFarms?: (Party & { id: string })[];
  specification: string | null;
  receiveMethod: string | null;
  deliveryTimeSlot?: string | null;
  lineItems?: RfqLine[];
  deliveryAddress: string | null;
  desiredUnitPrice: number | null;
  contact: { name: string | null; phone: string | null; email: string | null };
  images: Media[];
  bids: Bid[];
  awaitingPlanId: string | null;
  orderId: string | null;
  nextStep: { actor: string | null; text: string };
  cancelReason: string | null;
  /** API trả cho khách mua và BQL; nhà vườn không có. Dùng để biết yêu cầu dừng ở bước nào. */
  history?: { from: string | null; to: string; reason: string | null; at: string }[];
}

export interface PlanLine {
  rfqLineItemId?: string | null;
  title?: string;
  unit?: string;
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

/** Lỗi 403 OWN_FARM (chủ/nhân viên vườn gửi hoặc chào giá cho chính vườn mình) cần câu giải thích rõ. */
export function ownFarmError(error: Error | null): Error | null {
  if (error instanceof ApiError && error.details.code === 'OWN_FARM')
    return new Error(
      'Bạn không thể gửi yêu cầu báo giá cho hoặc chào giá trên yêu cầu của chính nhà vườn mình. Hãy chọn nhà vườn khác.',
    );
  return error;
}

export const invitationsPath = '/api/my/invitations';
export const adminRequests = '/api/admin/quotation-requests';

/** Nhà vườn gửi hoặc sửa chào giá cho một lời mời (`version` chỉ gửi khi sửa chào giá cũ). */
export const saveBid = (invitationId: string, body: Record<string, unknown>) =>
  apiFetch(`${invitationsPath}/${invitationId}/bid`, json('PUT', body));

/** Ban quản lý lập (POST) hoặc sửa (PUT) phương án phân bổ cho một yêu cầu. */
export const savePlan = (
  requestId: string,
  planId: string | undefined,
  body: Record<string, unknown>,
) =>
  apiFetch<Plan>(
    planId ? `/api/admin/plans/${planId}` : `${adminRequests}/${requestId}/plans`,
    json(planId ? 'PUT' : 'POST', body),
  );

/** Khách mua tự chia đơn cho nhiều nhà vườn và tạo đơn. */
export const acceptSplit = (requestId: string, body: Record<string, unknown>) =>
  apiFetch<{ id: string }>(`${quotePath}/${requestId}/accept-split`, json('POST', body));

/** Đường dẫn đề nghị chỉnh sửa chào giá: khách mua gửi, nhà vườn phản hồi (`/respond`). */
export const bidRevisionPath = (requestId: string, bidId: string, farm: boolean) =>
  `${farm ? invitationsPath : quotePath}/${requestId}/bids/${bidId}/revision`;
export const requestBidRevision = (
  requestId: string,
  bidId: string,
  body: Record<string, unknown>,
) => apiFetch(bidRevisionPath(requestId, bidId, false), json('POST', body));

/** Tạo hoặc sửa bản nháp yêu cầu báo giá (`savedId` có nghĩa là đã lưu trước đó). */
export const saveRequestDraft = (savedId: string | undefined, body: Record<string, unknown>) =>
  apiFetch<RequestDetail>(
    savedId ? `${quotePath}/${savedId}` : quotePath,
    json(savedId ? 'PUT' : 'POST', body),
  );

/** Tải ảnh của yêu cầu; ảnh lỗi làm cả thao tác báo lỗi để bản nháp không bị coi là đầy đủ. */
export async function uploadRequestImages(requestId: string, files: File[]) {
  const body = new FormData();
  body.set('ownerType', 'quotation-request');
  body.set('ownerId', requestId);
  for (const file of files) body.append('files', file);
  const results = await apiFetch<{
    failed: { index: number; message: string }[];
    saved: unknown[];
  }>('/api/media', { method: 'POST', body });
  if (results.failed.length)
    throw new Error(results.failed.map((failure) => failure.message).join(' '));
  return results;
}

export const sendRequest = (requestId: string) =>
  apiFetch(`${quotePath}/${requestId}/send`, json('POST'));

const MAIN_LINE_FIELDS: Record<string, string> = {
  categoryId: 'categoryId',
  title: 'title',
  quantity: 'quantity',
  unit: 'unit',
  specNote: 'specification',
};
const EXTRA_LINE_FIELDS: Record<string, string> = {
  categoryId: 'category',
  title: 'title',
  quantity: 'quantity',
  unit: 'unit',
  specNote: 'spec',
};
/**
 * Khóa lỗi của API → tên ô trên form nháp: dòng hoa đầu (`lineItems.0.*`) dùng ô chính, các dòng thêm
 * (`lineItems.N.*`) dùng ô `title-<N-1>`…; danh sách nhà vườn chỉ định dồn về ô `targetArtisanSlug`.
 */
export function draftFieldAlias(key: string): string | undefined {
  if (key.startsWith('targetArtisanSlugs')) return 'targetArtisanSlug';
  const match = /^lineItems\.(\d+)\.(\w+)$/.exec(key);
  if (!match) return undefined;
  const index = Number(match[1]);
  if (index === 0) return MAIN_LINE_FIELDS[match[2]!];
  const base = EXTRA_LINE_FIELDS[match[2]!];
  return base ? `${base}-${index - 1}` : undefined;
}
