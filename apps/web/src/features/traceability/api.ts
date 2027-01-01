import { apiFetch } from '../../lib/api';
import type { Certificate, Media } from '../../lib/types';
export interface Trace {
  id?: string;
  code: string;
  status: 'published' | 'closed';
  name: string;
  variety: string | null;
  area: string | null;
  startDate: string;
  expectedHarvestOn: string | null;
  saleEndsOn: string | null;
  acceptsNewOrders: boolean;
  deliveryOn: string;
  cutoffHint: string;
  expectedQty: number | null;
  harvestedQty: number | null;
  reservedQty: number;
  deliveredQty: number;
  availableQty: number | null;
  expectedUnit: string | null;
  story: string;
  publishedAt: string | null;
  closedAt: string | null;
  updatedAt: string;
  product: { name: string; unit: string; image: Media | null; slug: string | null };
  artisan: {
    name: string;
    address: string;
    slug: string | null;
    suspended: boolean;
    averageRating?: number;
    reviewCount?: number;
  };
  certificates: Certificate[];
  milestones: {
    id: string;
    stage: string;
    doneOn: string;
    description: string | null;
    createdAt: string;
    images: Media[];
  }[];
}
export const getTrace = (code: string, signal: AbortSignal) =>
  apiFetch<Trace>(`/api/trace/${encodeURIComponent(code)}`, { signal });
