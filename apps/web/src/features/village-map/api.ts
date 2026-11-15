import { apiFetch } from '../../lib/api';
import type { Media, Visit } from '../../lib/types';
export interface Pin {
  slug: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  avatar: Media | null;
  mainCategory: string | null;
  activities: string[];
  notes: string | null;
  visit: Visit;
}
export interface MapData {
  center: { lat: number; lng: number };
  items: Pin[];
}
export const getPins = (category: string, signal: AbortSignal) =>
  apiFetch<MapData>(
    `/api/map/artisans${category ? `?category=${encodeURIComponent(category)}` : ''}`,
    { signal },
  );

export const activityNames: Record<string, string> = {
  'tham-quan-vuon': 'Tham quan vườn',
  'chup-anh': 'Chụp ảnh',
  'tu-tay-cat-hoa': 'Tự tay cắt hoa',
  'hoc-bo-cam-hoa': 'Học bó và cắm hoa',
  'mua-hoa-tai-vuon': 'Mua hoa tại vườn',
};
