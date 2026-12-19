import { apiFetch, apiUpload } from '../../lib/api';
import type { Media } from '../../lib/types';

export interface VerifiedReview {
  id: string;
  artisanId: string;
  artisan: { slug: string; name: string } | null;
  buyerName: string;
  allocationId: string | null;
  orderId: string | null;
  overallRating: number;
  freshnessRating: number;
  packagingRating: number;
  timelinessRating: number;
  comment: string | null;
  contextLabel: string | null;
  vendorReply: string | null;
  vendorRepliedAt: string | null;
  status: 'published' | 'hidden';
  moderationReason?: string | null;
  photos: Media[];
  createdAt: string;
}

export interface ArtisanReviewFeed {
  averageRating: number;
  reviewCount: number;
  distribution: Record<'5' | '4' | '3' | '2' | '1', number>;
  total: number;
  page: number;
  pageSize: number;
  items: VerifiedReview[];
}

export interface CreateReviewPayload {
  allocationId?: string;
  retailOrderId?: string;
  tourBookingId?: string;
  overallRating: number;
  freshnessRating: number;
  packagingRating: number;
  timelinessRating: number;
  comment?: string | null;
}

export function getArtisanReviews(
  slug: string,
  params: { rating?: number | null; withPhotos?: boolean; page?: number },
  signal: AbortSignal,
) {
  const qs = new URLSearchParams();
  if (params.rating) qs.set('rating', String(params.rating));
  if (params.withPhotos) qs.set('withPhotos', '1');
  if (params.page && params.page > 1) qs.set('page', String(params.page));
  const suffix = qs.toString() ? `?${qs}` : '';
  return apiFetch<ArtisanReviewFeed>(`/api/artisans/${encodeURIComponent(slug)}/reviews${suffix}`, {
    signal,
  });
}

export const createVerifiedReview = (payload: CreateReviewPayload) =>
  apiFetch<VerifiedReview>('/api/reviews', { method: 'POST', body: JSON.stringify(payload) });

export const replyToReview = (id: string, reply: string) =>
  apiFetch<VerifiedReview>(`/api/my/reviews/${id}/reply`, {
    method: 'POST',
    body: JSON.stringify({ reply }),
  });

export const moderateReview = (id: string, status: 'published' | 'hidden', reason: string) =>
  apiFetch<VerifiedReview>(`/api/admin/reviews/${id}/moderate`, {
    method: 'POST',
    body: JSON.stringify({ status, reason }),
  });

/** Ảnh đính kèm đánh giá (tối đa 5); tách khỏi bước lưu đánh giá để đánh giá vẫn được giữ khi ảnh lỗi. */
export function uploadReviewImages(reviewId: string, files: File[]) {
  const body = new FormData();
  body.set('ownerType', 'review');
  body.set('ownerId', reviewId);
  for (const file of files.slice(0, 5)) body.append('files', file);
  return apiUpload('/api/media', body, () => undefined);
}
