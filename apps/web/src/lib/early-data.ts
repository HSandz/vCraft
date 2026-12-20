import type { QueryClient } from '@tanstack/react-query';
import { getSession, sessionKey } from '../features/auth/api';
import { getCategories, getHome, getProducts } from '../features/catalog/api';
import { getTrace } from '../features/traceability/api';

/** Thời gian dữ liệu vừa tải sớm còn được coi là mới, để trang vừa mở không tải lại ngay. */
const FRESH_MS = 10_000;

/**
 * Bắt đầu tải dữ liệu của trang đang mở ngay khi gói chính chạy, song song với việc tải mã của
 * trang (TK-24). Không có bước này, yêu cầu API chỉ bắt đầu sau khi mã trang tải và vẽ xong, thêm
 * một vòng chờ mạng vào đường tới ảnh LCP. Khóa truy vấn trùng với khóa trong các trang nên
 * React Query dùng lại cùng một yêu cầu; không khớp tuyến nào thì không làm gì.
 */
export function prefetchRouteData(
  client: QueryClient,
  location: Pick<Location, 'pathname' | 'search'>,
) {
  for (const key of ['home', 'products', 'categories', 'trace']) {
    client.setQueryDefaults([key], { staleTime: FRESH_MS });
  }
  // Phiên quyết định header và thanh bên khu làm việc: tải song song với mã trang để thanh bên có ngay
  // ở lần vẽ đầu thay vì hiện sau một vòng chờ mạng.
  void client.prefetchQuery({ queryKey: sessionKey, queryFn: getSession, staleTime: 30_000 });
  const { pathname, search } = location;
  if (pathname === '/') {
    void client.prefetchQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  } else if (pathname === '/hoa') {
    const params = new URLSearchParams(search);
    void client.prefetchQuery({
      queryKey: ['products', params.toString()],
      queryFn: ({ signal }) => getProducts(params, signal),
    });
    void client.prefetchQuery({ queryKey: ['categories'], queryFn: getCategories });
  } else {
    const lot = /^\/lo\/([^/]+)\/?$/.exec(pathname);
    if (lot) {
      const code = decodeURIComponent(lot[1]!);
      void client.prefetchQuery({
        queryKey: ['trace', code],
        queryFn: ({ signal }) => getTrace(code, signal),
      });
    }
  }
}
