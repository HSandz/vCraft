import { apiFetch } from '../../lib/api';
import type { Category, Media, Page, Visit } from '../../lib/types';

export interface WholesaleTier {
  minQty: number;
  unitPrice: number;
}

export interface ProductVariant {
  id: string;
  sku: string;
  label: string;
  unit: string;
  bundleSize: number | null;
  wholesalePrice: number | null;
  retailPrice: number | null;
  stockQty: number;
  isActive: boolean;
  position: number;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  form: string;
  unit: string;
  referencePrice: number;
  priceUpdatedAt: string;
  featured?: boolean;
  wholesaleEnabled?: boolean;
  retailEnabled?: boolean;
  retailPrice?: number | null;
  isSampleBox?: boolean;
  totalSold?: number;
  variantCount?: number;
  cover: Media | null;
  artisan: {
    slug: string;
    name: string;
    address?: string;
    visit?: Visit;
    averageRating?: number;
    reviewCount?: number;
    metrics?: {
      averageRating: number;
      reviewCount: number;
      completedOrdersCount: number;
      totalUnitsSold: number;
      onTimeDeliveryRate: number | null;
      medianResponseMinutes: number | null;
    };
  };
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
  wholesaleTiers?: WholesaleTier[];
  variants?: ProductVariant[];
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
  kenh: 'channel',
  'danh-gia': 'minRating',
  'con-hang': 'inStockOnly',
  thang: 'month',
  'thu-hoach': 'harvest',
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

export interface VariantPayload {
  sku: string;
  label: string;
  unit: string;
  bundleSize: number | null;
  wholesalePrice: number | null;
  retailPrice: number | null;
  stockQty: number;
  isActive: boolean;
  position: number;
}

export const createProductVariant = (productId: string, body: VariantPayload) =>
  apiFetch<ProductVariant>(`/api/my/products/${productId}/variants`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const updateProductVariant = (productId: string, variantId: string, body: VariantPayload) =>
  apiFetch<ProductVariant>(`/api/my/products/${productId}/variants/${variantId}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });

export const deleteProductVariant = (productId: string, variantId: string) =>
  apiFetch<void>(`/api/my/products/${productId}/variants/${variantId}`, { method: 'DELETE' });
