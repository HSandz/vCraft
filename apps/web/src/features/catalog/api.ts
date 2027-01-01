import { queryOptions } from '@tanstack/react-query';
import { apiFetch, json } from '../../lib/api';
import type { Category, Media, Page, Visit } from '../../lib/types';
import { toProductApiParams } from './filters';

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
  farmCanTransact?: boolean;
  isSample?: boolean;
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
  canTransact?: boolean;
  retailAvailable?: boolean;
  retailOffer?: {
    isSample?: boolean;
    id: string;
    price: number;
    unit: string;
    label: string;
  } | null;
  retailPrice?: number | null;
  isSampleBox?: boolean;
  totalSold?: number;
  variantCount?: number;
  hasBatch?: boolean;
  cover: Media | null;
  hoverCover?: Media | null;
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
export interface HomeExperienceSummary {
  id: string;
  slug: string;
  title: string;
  type: 'photo_pass' | 'self_cut' | 'workshop' | 'group_tour';
  durationMinutes: number;
  pricePerGuestVnd: string;
  farmName: string;
  farmSlug: string;
  cover: Media | null;
  nextSlot: {
    visitDate: string;
    startTime: string;
    endTime: string;
    spotsLeft: number;
  } | null;
}

export interface HomeMomentSummary {
  doneOn: string;
  id: string;
  caption: string;
  stage: string;
  batchCode: string;
  artisanName: string;
  artisanSlug: string;
  media: Media;
}

export interface HomeReviewSummary {
  id: string;
  overallRating: number;
  comment: string;
  buyerName: string;
  artisan: { slug: string; name: string };
  createdAt: string;
}

export interface Home {
  fieldStatus: {
    growing: number;
    harvestSoon: number;
    harvested: number;
    openFarms?: number;
  };
  seasonAsOf?: string;
  seasonCalendar: { slug: string; name: string; months: number[]; openLotMonths?: number[] }[];
  stats: { artisans: number; products: number; batches: number };
  categories: Category[];
  seasonal: { month: number; inSeason: boolean; products: Product[] };
  artisans: {
    slug: string;
    name: string;
    address: string;
    story?: string;
    generations: number | null;
    cover: Media | null;
    mainCategory?: { slug: string; name: string } | null;
    visit?: { status: Visit };
    verified?: boolean;
  }[];
  featuredArtisan?: HomeFeaturedArtisan | null;
  experiences?: HomeExperienceSummary[];
  moments?: HomeMomentSummary[];
  reviews?: HomeReviewSummary[];
  batches: {
    code: string;
    name: string;
    productName: string;
    status: string;
    startDate: string;
    expectedHarvestOn: string | null;
    closedAt: string | null;
    artisan: { slug: string; name: string } | null;
    cover: Media | null;
    /** Mốc nhật ký có ảnh, từ cũ đến mới. */
    milestones: { id: string; stage: string; doneOn: string; cover: Media }[];
  }[];
  news: { slug: string; title: string; category: string; publishedAt: string | null }[];
}
export const getHome = (signal: AbortSignal) => apiFetch<Home>('/api/home', { signal });
export const getCategories = () => apiFetch<Category[]>('/api/categories');
/** URL hiển thị tiếng Việt không dấu; chỉ gửi bộ lọc hợp lệ mà API hỗ trợ. */
export function apiParams(params: URLSearchParams) {
  return toProductApiParams(params);
}
export const getProducts = (params: URLSearchParams, signal: AbortSignal) =>
  apiFetch<Page<CatalogProduct>>(`/api/products?${apiParams(params)}`, { signal });
export const getProduct = (slug: string, signal: AbortSignal) =>
  apiFetch<ProductDetail>(`/api/products/${encodeURIComponent(slug)}`, { signal });
/** Dùng chung cho trang chi tiết và tải trước từ thẻ; còn mới 30 giây nên không gọi API hai lần. */
export const productQuery = (slug: string) =>
  queryOptions({
    queryKey: ['product', slug],
    queryFn: ({ signal }) => getProduct(slug, signal),
    staleTime: 30_000,
  });

export interface VariantPayload {
  sku: string;
  label: string;
  unit: string;
  bundleSize: number | null;
  wholesalePrice: number | null;
  retailPrice: number | null;
  stockQty: number;
  isSample?: boolean;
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

export function initialVariant(p: ProductDetail, selected?: string | null) {
  const variants = p.variants ?? [];
  const isRetail = (v: ProductVariant) => {
    if (!p.retailEnabled && !(p.isSampleBox && v.isSample)) return false;
    const price = v.retailPrice ?? p.retailPrice ?? 0;
    return v.isActive && price > 0;
  };
  return (
    variants.find((v) => v.id === selected) ??
    variants.find((v) => v.id === p.retailOffer?.id) ??
    variants.find((v) => isRetail(v) && v.stockQty > 0) ??
    variants.find(isRetail) ??
    variants[0]
  );
}

/** Nhà vườn tạo (không có `id`) hoặc sửa sản phẩm của mình. */
export const saveProduct = <T>(id: string | undefined, body: Record<string, unknown>) =>
  apiFetch<T>(id ? `/api/my/products/${id}` : '/api/my/products', json(id ? 'PUT' : 'POST', body));

/** Ban quản lý thêm hoặc đổi tên phân loại hoa. */
export const saveCategory = (id: string | undefined, name: FormDataEntryValue | null) =>
  apiFetch(
    id ? `/api/admin/categories/${id}` : '/api/admin/categories',
    json(id ? 'PATCH' : 'POST', { name }),
  );
