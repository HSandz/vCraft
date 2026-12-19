import { apiFetch, apiUpload, json } from '../../lib/api';
import type { Media } from '../../lib/types';

/** GET dùng chung cho các truy vấn khu làm việc (`useWorkspaceQuery`); `path` đã gồm chuỗi lọc. */
export const getWorkspaceData = <T>(path: string, signal?: AbortSignal) =>
  apiFetch<T>(path, { signal });

/** Thao tác một nút của `Command`: gửi `body` JSON tới `endpoint` bằng `method`. */
export const runCommand = (endpoint: string, method: string, body: Record<string, unknown>) =>
  apiFetch(endpoint, json(method, body));

/** Bật/tạm dừng đón khách tại vườn: gửi lại toàn bộ cài đặt với cờ `paused` mới. */
export const setVisitPaused = (visitSettings: Record<string, unknown>, paused: boolean) =>
  apiFetch('/api/artisans/me/visit', json('PUT', { ...visitSettings, paused }));

export interface MediaUploadResult {
  saved: Media[];
  failed: { name: string; reason: string }[];
}

/** Tải một hoặc nhiều ảnh lên `/api/media` (multipart, có tiến trình); backend kiểm tra và tối ưu ảnh. */
export const uploadMedia = (data: FormData, onProgress: (value: number) => void) =>
  apiUpload<MediaUploadResult>('/api/media', data, onProgress);

/**
 * Ảnh minh chứng gắn vào một đối tượng (khiếu nại, giao hàng, trải nghiệm…): bản không có tiến trình, gom
 * tên và lý do từ chối của từng ảnh vào một lỗi để biểu mẫu báo lại.
 */
export async function uploadEvidence(ownerType: string, ownerId: string, files: File[]) {
  if (!files.length) return;
  const form = new FormData();
  form.set('ownerType', ownerType);
  form.set('ownerId', ownerId);
  for (const file of files) form.append('files', file);
  const result = await apiFetch<MediaUploadResult>('/api/media', { method: 'POST', body: form });
  if (result.failed.length)
    throw new Error(result.failed.map((item) => `${item.name}: ${item.reason}`).join(' · '));
}
