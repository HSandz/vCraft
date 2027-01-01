import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import type { Certificate, Media, Page, Visit } from '../../lib/types';
import type { CatalogProduct } from '../catalog/api';
import type { TourExperienceSummary } from '../tourism/api';

export interface FarmMetricsSummary {
  averageRating: number;
  reviewCount: number;
  completedOrdersCount: number;
  totalUnitsSold: number;
  onTimeDeliveryRate: number | null;
  medianResponseMinutes: number | null;
}

export interface Artisan {
  slug: string;
  name: string;
  address: string;
  avatar: Media | null;
  cover: Media | null;
  mainCategory: string | null;
  generations: number | null;
  foundedYear: number | null;
  visit: Visit;
  metrics?: {
    averageRating: number;
    reviewCount: number;
    completedOrdersCount: number;
  };
}
export interface ArtisanDetail {
  id: string;
  slug: string;
  name: string;
  address: string;
  story: string;
  foundedYear: number | null;
  generations: number | null;
  phone: string | null;
  mainCategory: { slug: string; name: string } | null;
  avatar: Media | null;
  gardenPhotos: Media[];
  certificates: Certificate[];
  location: { lat: number | null; lng: number | null };
  visit: {
    enabled: boolean;
    schedule: ({ open: string; close: string } | null)[];
    activities: string[];
    fee: string | null;
    notes: string | null;
    paused: boolean;
    pausedReason: string | null;
    reopenOn: string | null;
    status: Visit;
  };
  metrics?: FarmMetricsSummary;
  badges?: { verified: boolean; onTime: boolean; topRated: boolean };
  featuredProducts?: CatalogProduct[];
  activeBatches?: {
    code: string;
    name: string;
    status: string;
    startDate: string;
    expectedHarvestOn: string | null;
    expectedUnit: string | null;
    expectedQty: number | null;
    harvestedQty: number | null;
    reservedQty: number;
    deliveredQty: number;
    availableQty: number | null;
    productName: string;
    cover: Media | null;
  }[];
  experiences?: TourExperienceSummary[];
}
export function getArtisans(params: URLSearchParams, signal: AbortSignal) {
  const query = new URLSearchParams();
  for (const [url, api] of [
    ['tim', 'q'],
    ['phan-loai', 'category'],
    ['thang', 'month'],
    ['trang', 'page'],
  ]) {
    if (params.get(url!)) query.set(api!, params.get(url!)!);
  }
  return apiFetch<Page<Artisan>>(`/api/artisans?${query}`, { signal });
}
export interface FarmStoreFilters {
  q: string;
  category: string;
  form: string;
  channel: string;
  sort: string;
}
/** Sản phẩm trong gian hàng của một nhà vườn, lọc theo tham số URL của trang hồ sơ. */
export function getFarmProducts(
  artisanSlug: string,
  page: number,
  filters: FarmStoreFilters,
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams({ artisan: artisanSlug, page: String(page) });
  if (filters.q.trim()) qs.set('q', filters.q.trim());
  if (filters.category) qs.set('category', filters.category);
  if (filters.form) qs.set('form', filters.form);
  if (filters.channel) qs.set('channel', filters.channel);
  if (filters.sort && filters.sort !== 'newest') qs.set('sort', filters.sort);
  return apiFetch<Page<CatalogProduct>>(`/api/products?${qs}`, { signal });
}
export const getArtisan = (slug: string, signal: AbortSignal) =>
  apiFetch<ArtisanDetail>(`/api/artisans/${encodeURIComponent(slug)}`, { signal });
/** Dùng chung cho gian hàng và tải trước từ thẻ nhà vườn. */
export const artisanQuery = (slug: string) =>
  queryOptions({
    queryKey: ['artisan', slug],
    queryFn: ({ signal }) => getArtisan(slug, signal),
    staleTime: 30_000,
  });
