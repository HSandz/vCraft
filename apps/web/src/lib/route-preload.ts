import { matchRoutes, type RouteObject } from 'react-router';

/**
 * Tải trước mã của trang sắp mở (khi trỏ chuột, chạm hoặc focus vào liên kết, hay lúc rảnh với các
 * mục thanh bên). Gọi lại `route.lazy` chỉ kéo tệp JS về bộ nhớ module của trình duyệt; khi người
 * dùng bấm, router gọi `lazy` lần nữa và nhận ngay kết quả, nên lần chuyển trang không còn chờ mạng
 * cho phần mã. Không tải trước dữ liệu: dữ liệu vẫn do từng trang truy vấn khi mở.
 */
let routes: RouteObject[] = [];
const started = new Set<string>();

export function registerRoutes(list: RouteObject[]) {
  routes = list;
}

export function preloadPath(pathname: string) {
  for (const match of matchRoutes(routes, pathname) ?? []) {
    const { lazy } = match.route;
    const key = match.route.id ?? match.route.path ?? pathname;
    if (typeof lazy !== 'function' || started.has(key)) continue;
    started.add(key);
    void (lazy as () => Promise<unknown>)().catch(() => started.delete(key));
  }
}

/** Liên kết nội bộ gần nhất với phần tử sự kiện, trả về pathname hoặc `null`. */
export function internalPath(target: EventTarget | null): string | null {
  const anchor = target instanceof Element ? target.closest('a[href]') : null;
  if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank') return null;
  const url = new URL(anchor.href, window.location.href);
  return url.origin === window.location.origin ? url.pathname : null;
}
