import { apiFetch, json } from '../../lib/api';
import type { Media, Page } from '../../lib/types';
export interface News {
  id: string;
  slug: string;
  title: string;
  category: string;
  categoryLabel: string;
  scope: 'public' | 'internal';
  pinned: boolean;
  expired: boolean;
  publishedAt: string | null;
  updatedAt: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  excerpt: string;
  body?: string;
  images: Media[];
}
export const newsCategories = {
  'gia-vat-tu': 'Giá vật tư',
  'lich-cup-dien-nuoc': 'Lịch cúp điện, nước',
  'chinh-sach-ho-tro': 'Chính sách hỗ trợ',
  'thoi-tiet-sau-benh': 'Thời tiết, sâu bệnh',
  'thong-bao-chung': 'Thông báo chung',
};
export const NEWS_PAGE_SIZE = 10;

export interface NewsQuery {
  category?: string;
  page?: number;
  pageSize?: number;
}

/** Danh sách tin theo chuyên mục và trang; `pageSize` tối đa 50 theo API. */
export function listNews({ category, page, pageSize }: NewsQuery, signal?: AbortSignal) {
  const query = new URLSearchParams();
  if (category) query.set('category', category);
  if (page && page > 1) query.set('page', String(page));
  if (pageSize) query.set('pageSize', String(pageSize));
  return apiFetch<Page<News>>(`/api/news?${query}`, { signal });
}

/** Danh sách theo tham số URL của trang tin (`chuyen-muc`, `trang`). */
export function getNews(params: URLSearchParams, signal?: AbortSignal) {
  return listNews(
    {
      category: params.get('chuyen-muc') ?? undefined,
      page: Math.max(1, Number(params.get('trang')) || 1),
      pageSize: NEWS_PAGE_SIZE,
    },
    signal,
  );
}
export const getNewsDetail = (slug: string, signal: AbortSignal) =>
  apiFetch<News>(`/api/news/${encodeURIComponent(slug)}`, { signal });

export interface PriceBoardItem {
  id: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  flowerLabel: string;
  grade: string;
  unit: string;
  minPriceVnd: string;
  maxPriceVnd: string;
  trend: 'up' | 'down' | 'flat';
  effectiveWeek: string;
  note: string | null;
  updatedAt: string;
}

export interface PriceBoardResponse {
  effectiveWeek: string | null;
  weeks: string[];
  items: PriceBoardItem[];
}

/** Bảng giá hoa sỉ công khai; không có tham số thì lấy tuần hiệu lực mới nhất. */
export function getPriceBoard(
  { category, week }: { category?: string; week?: string },
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams();
  if (category) qs.set('category', category);
  if (week) qs.set('week', week);
  const suffix = qs.toString() ? `?${qs}` : '';
  return apiFetch<PriceBoardResponse>(`/api/price-board${suffix}`, { signal });
}

export const getAdminPriceBoard = (signal?: AbortSignal) =>
  apiFetch<PriceBoardResponse>('/api/admin/price-board', { signal });
/** Thêm mục giá mới (không có `id`) hoặc sửa mục đang chọn. */
export const savePriceBoardItem = (id: string | undefined, body: Record<string, unknown>) =>
  apiFetch(
    id ? `/api/admin/price-board/${id}` : '/api/admin/price-board',
    json(id ? 'PUT' : 'POST', body),
  );

export const adminNewsPath = '/api/admin/news';
/** Soạn bản tin mới hoặc sửa tin đã có (Ban quản lý). */
export const saveAdminNews = <T>(id: string | undefined, body: Record<string, unknown>) =>
  apiFetch<T>(id ? `${adminNewsPath}/${id}` : adminNewsPath, json(id ? 'PUT' : 'POST', body));
