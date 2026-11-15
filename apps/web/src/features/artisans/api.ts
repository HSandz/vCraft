import { apiFetch } from '../../lib/api';
import type { Certificate, Media, Page, Visit } from '../../lib/types';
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
}
export function getArtisans(params: URLSearchParams, signal: AbortSignal) {
  const query = new URLSearchParams();
  for (const [url, api] of [
    ['tim', 'q'],
    ['phan-loai', 'category'],
    ['trang', 'page'],
  ]) {
    if (params.get(url!)) query.set(api!, params.get(url!)!);
  }
  return apiFetch<Page<Artisan>>(`/api/artisans?${query}`, { signal });
}
export const getArtisan = (slug: string, signal: AbortSignal) =>
  apiFetch<ArtisanDetail>(`/api/artisans/${encodeURIComponent(slug)}`, { signal });
