import { apiFetch } from '../../lib/api';
import type { Category, Media, Page, Visit } from '../../lib/types';
export interface Product {
  id: string;
  slug: string;
  name: string;
  form: string;
  unit: string;
  referencePrice: number;
  priceUpdatedAt: string;
  cover: Media | null;
  artisan: { slug: string; name: string; address?: string; visit?: Visit };
  category: { slug: string; name: string } | null;
}
export interface CatalogProduct extends Product {
  seasonMonths: number[];
}
export interface ProductDetail extends CatalogProduct {
  description: string;
  bundleSize: number | null;
  specNote: string | null;
  minWholesaleQty: number | null;
  images: Media[];
  batches: { code: string; name: string; status: string; startDate: string }[];
}
export interface HomeFeaturedArtisan {
  slug: string;
  name: string;
  address: string;
  story: string;
  generations: number | null;
  avatar: Media | null;
  mainCategory: { slug: string; name: string } | null;
  visit: { status: Visit };
}
export interface Home {
  fieldStatus: { growing: number; harvestSoon: number; harvested: number };
  seasonCalendar: { slug: string; name: string; months: number[] }[];
  stats: { artisans: number; products: number; batches: number };
  categories: Category[];
  seasonal: { month: number; inSeason: boolean; products: Product[] };
  artisans: {
    slug: string;
    name: string;
    address: string;
    generations: number | null;
    cover: Media | null;
  }[];
  featuredArtisan?: HomeFeaturedArtisan | null;
  batches: {
    code: string;
    name: string;
    productName: string;
    status: string;
    startDate?: string;
    expectedHarvestOn?: string | null;
    closedAt?: string | null;
    artisan?: { slug: string; name: string } | null;
    cover: Media | null;
  }[];
  news: { slug: string; title: string; category: string; publishedAt: string | null }[];
}
export const getHome = (signal: AbortSignal) => apiFetch<Home>('/api/home', { signal });
export const getCategories = () => apiFetch<Category[]>('/api/categories');
const filters = {
  tim: 'q',
  'phan-loai': 'category',
  'nha-vuon': 'artisan',
  dang: 'form',
  'sap-xep': 'sort',
  trang: 'page',
};
/** URL hiển thị tiếng Việt không dấu; chỉ gửi bộ lọc API thực sự hỗ trợ. */
export function apiParams(params: URLSearchParams) {
  const result = new URLSearchParams();
  Object.entries(filters).forEach(([url, api]) => {
    const value = params.get(url) ?? (url === 'phan-loai' ? params.get('loai') : null);
    if (value) result.set(api, value);
  });
  return result;
}
export const getProducts = (params: URLSearchParams, signal: AbortSignal) =>
  apiFetch<Page<CatalogProduct>>(`/api/products?${apiParams(params)}`, { signal });
export const getProduct = (slug: string, signal: AbortSignal) =>
  apiFetch<ProductDetail>(`/api/products/${encodeURIComponent(slug)}`, { signal });
