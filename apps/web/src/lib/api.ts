import { legacyLabel } from './legacy-copy';

export interface ApiErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string[]>;
  current?: unknown;
}

/** Multipart cần XHR để báo tiến trình byte đã gửi; vẫn dùng cookie và header như fetch. */
export function apiUpload<T>(
  path: string,
  body: FormData,
  onProgress: (value: number) => void,
): Promise<T> {
  if (!path.startsWith('/api/')) return Promise.reject(new Error('Đường dẫn API không hợp lệ.'));
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-vCraft-Request', '1');
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () => reject(new Error('Mất kết nối khi tải ảnh. Hãy thử lại.'));
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
        else reject(new ApiError(xhr.status, data as ApiErrorBody));
      } catch {
        reject(new Error('Không đọc được phản hồi tải ảnh. Hãy thử lại.'));
      }
    };
    xhr.send(body);
  });
}

/** Tùy chọn `fetch` cho thân JSON; `data` bỏ trống thì không gửi thân (ví dụ POST không tham số). */
export const json = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly details: ApiErrorBody,
  ) {
    super(details.message);
  }
}

const retryKeys = new Map<string, { key: string; expiry: number }>();

function criticalWrite(method: string, path: string): boolean {
  return (
    (method === 'POST' && path === '/api/quotation-requests') ||
    (method === 'PUT' && /^\/api\/quotation-requests\/[^/]+$/.test(path)) ||
    (method === 'POST' &&
      /^\/api\/(?:cart\/checkout|retail-orders\/[^/]+\/(?:prepare|dispatch|deliver|confirm|reissue|disputes)|retail-disputes\/[^/]+\/(?:submit|respond|verdict|settle)|my\/retail-cod|tour-slots\/[^/]+\/bookings|tour-bookings\/[^/]+\/(?:cancel|check-in)|auth\/me\/anonymize)$/.test(
        path,
      )) ||
    (method === 'POST' &&
      /^\/api\/inbox(?:\/[^/]+\/(?:read|messages(?:\/[^/]+\/(?:edit|recall))?))?$/.test(path)) ||
    (method === 'POST' &&
      /^\/api\/(?:quotation-requests\/[^/]+\/(?:send|accept-bid|accept-plan|accept-split|bids\/[^/]+\/revision)|my\/invitations\/[^/]+\/bids\/[^/]+\/revision\/respond|reallocations\/[^/]+\/accept|allocations\/[^/]+\/(?:confirm-received|deliver|shipments)|admin\/plans\/[^/]+\/send|reviews|orders\/[^/]+\/(?:payments|cancel|manifests|invoices\/vat-request|allocations\/[^/]+\/(?:confirm|disputes))|shipments\/[^/]+\/(?:deliver|dispatch)|disputes\/[^/]+\/(?:submit|respond|verdict|settle)|my\/wallet\/payouts|admin\/payments\/[^/]+\/verify|admin\/payouts\/[^/]+\/transition)$/.test(
        path,
      )) ||
    (method === 'PUT' && /^\/api\/my\/invitations\/[^/]+\/bid$/.test(path))
  );
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/api/')) throw new Error('Đường dẫn API phải bắt đầu bằng /api/.');
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  const method = (options.method || 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers.set('X-vCraft-Request', '1');
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  let retryId: string | undefined;
  if (criticalWrite(method, path) && !headers.has('Idempotency-Key')) {
    retryId = JSON.stringify([method, path, options.body]);
    const now = Date.now();
    const saved = retryKeys.get(retryId);
    const key = saved && saved.expiry > now ? saved.key : crypto.randomUUID();
    if (retryKeys.size >= 100) {
      const oldest = retryKeys.keys().next().value;
      if (oldest) retryKeys.delete(oldest);
    }
    retryKeys.set(retryId, { key, expiry: now + 24 * 60 * 60_000 });
    headers.set('Idempotency-Key', key);
  }
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  if (retryId && response.status < 500) retryKeys.delete(retryId);
  if (!response.ok) {
    const fallback = { code: 'HTTP_ERROR', message: 'Không thể tải dữ liệu. Vui lòng thử lại.' };
    const details = (await response.json().catch(() => fallback)) as ApiErrorBody;
    throw new ApiError(response.status, details);
  }
  if (response.status === 204) return undefined as T;
  if (method !== 'GET') return response.json() as Promise<T>;
  const text = await response.text();
  const hasLegacyCopy =
    text.includes('Demo mở rộng:') ||
    text.includes(' demo.') ||
    text.includes('(demo)') ||
    text.includes('minh họa');
  return JSON.parse(text, hasLegacyCopy ? legacyLabel : undefined) as T;
}
