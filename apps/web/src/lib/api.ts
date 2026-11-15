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

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly details: ApiErrorBody,
  ) {
    super(details.message);
  }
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
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  if (!response.ok) {
    const fallback = { code: 'HTTP_ERROR', message: 'Không thể tải dữ liệu. Vui lòng thử lại.' };
    const details = (await response.json().catch(() => fallback)) as ApiErrorBody;
    throw new ApiError(response.status, details);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
