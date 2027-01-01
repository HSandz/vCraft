import { apiFetch, apiUpload, json } from '../../lib/api';
import type { Media } from '../../lib/types';
import type { BatchStageKey } from './stage-board';

export const myBatchesPath = '/api/my/batches';
export const myBatchesBoardPath = '/api/my/batches/board';
export const batchStatuses = {
  draft: 'Nháp',
  published: 'Đã công bố',
  closed: 'Đã đóng',
  revoked: 'Bị thu hồi',
};
export interface BatchSummary {
  id: string;
  code: string;
  name: string;
  status: keyof typeof batchStatuses;
  productId: string;
  productName: string;
  startDate: string;
  expectedUnit: string | null;
  expectedQty: number | null;
  harvestedQty: number | null;
  reservedQty: number;
  deliveredQty: number;
  availableQty: number | null;
  milestoneCount: number;
  expectedHarvestOn?: string | null;
  productUnit?: string;
  categoryId?: string;
  saleEndsOn?: string | null;
  acceptsNewOrders?: boolean;
  latestStage?: string | null;
  latestMilestoneOn?: string | null;
  latestPhoto?: Media | null;
  updatedAt?: string;
}
export interface BatchBoardResponse {
  total: number;
  truncated: boolean;
  stageCounts: Record<BatchStageKey, number>;
  items: BatchSummary[];
}

/**
 * Tải tổng hợp toàn bộ lô khớp bộ lọc của đúng nhà vườn từ endpoint `/api/my/batches/board` (FARM-04).
 * Đếm theo toàn vườn (gồm cả lô bị thu hồi tách riêng), không suy diễn từ trang đầu hay fallback phân trang cũ.
 */
export function fetchMyBatchesBoard(
  filter: { status?: string; productId?: string; q?: string; sort?: string } = {},
  signal?: AbortSignal,
): Promise<BatchBoardResponse> {
  const qs = new URLSearchParams();
  if (filter.status) qs.set('status', filter.status);
  if (filter.productId) qs.set('productId', filter.productId);
  if (filter.q) qs.set('q', filter.q);
  if (filter.sort) qs.set('sort', filter.sort);
  const suffix = qs.toString() ? `?${qs}` : '';
  return apiFetch<BatchBoardResponse>(`${myBatchesBoardPath}${suffix}`, { signal });
}
export interface Milestone {
  id: string;
  stage: string;
  doneOn: string;
  description: string | null;
  images: Media[];
}
export interface BatchDetail extends BatchSummary {
  variety: string | null;
  area: string | null;
  expectedHarvestOn: string | null;
  story: string | null;
  revokeReason: string | null;
  traceUrl: string;
  qrUrl: string;
  milestones: Milestone[];
}

/** Tạo (không có `id`) hoặc sửa lô hoa của nhà vườn; nhật ký và QR gắn theo lô này. */
export const saveBatch = (id: string | undefined, body: Record<string, unknown>) =>
  apiFetch<BatchDetail>(
    id ? `${myBatchesPath}/${id}` : myBatchesPath,
    json(id ? 'PUT' : 'POST', body),
  );

/** Sửa một mốc nhật ký đã có (JSON, không đổi ảnh). */
export const updateMilestone = (
  batchId: string,
  milestoneId: string,
  body: Record<string, unknown>,
) => apiFetch(`${myBatchesPath}/${batchId}/milestones/${milestoneId}`, json('PUT', body));

/** Thêm mốc nhật ký mới kèm ảnh (multipart, có tiến trình); `requestKey` trong `data` chống gửi lặp. */
export const createMilestone = (
  batchId: string,
  data: FormData,
  onProgress: (value: number) => void,
) => apiUpload(`${myBatchesPath}/${batchId}/milestones`, data, onProgress);
