import { apiFetch } from '../../lib/api';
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
export function getNews(params: URLSearchParams, signal: AbortSignal) {
  const query = new URLSearchParams();
  if (params.get('chuyen-muc')) query.set('category', params.get('chuyen-muc')!);
  if (params.get('trang')) query.set('page', params.get('trang')!);
  return apiFetch<Page<News>>(`/api/news?${query}`, { signal });
}
export const getNewsDetail = (slug: string, signal: AbortSignal) =>
  apiFetch<News>(`/api/news/${encodeURIComponent(slug)}`, { signal });
