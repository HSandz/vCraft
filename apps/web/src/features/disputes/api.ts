import { apiFetch, json } from '../../lib/api';

/** Khách mua lập khiếu nại (bản nháp) cho một phần phân bổ của đơn sỉ. */
export const createDispute = <T>(
  orderId: string,
  allocationId: string,
  body: Record<string, unknown>,
) => apiFetch<T>(`/api/orders/${orderId}/allocations/${allocationId}/disputes`, json('POST', body));

/** Gửi khiếu nại đã có đủ ảnh minh chứng cho nhà vườn (`version` chống ghi đè). */
export const submitDispute = <T = unknown>(id: string, version: number) =>
  apiFetch<T>(`/api/disputes/${id}/submit`, json('POST', { version }));

/** Nhà vườn phản hồi khiếu nại: chấp nhận hoặc phản biện kèm ảnh đối chứng. */
export const respondToDispute = (id: string, body: Record<string, unknown>) =>
  apiFetch(`/api/disputes/${id}/respond`, json('POST', body));

/** Ban quản lý ban hành quyết định hòa giải. */
export const issueDisputeVerdict = (id: string, body: Record<string, unknown>) =>
  apiFetch(`/api/disputes/${id}/verdict`, json('POST', body));
