import { apiFetch } from '../../lib/api';
import type { Media, Visit } from '../../lib/types';
import type { TourExperienceSummary } from '../tourism/api';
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
  experiences?: TourExperienceSummary[];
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

/** Điểm chung của làng (QT-BD-10): không phải nhà vườn, không có trạng thái tham quan. */
export type LandmarkKind = 'market' | 'temple' | 'parking' | 'other';
export interface Landmark {
  id: string;
  name: string;
  kind: LandmarkKind;
  kindLabel: string;
  description: string;
  lat: number;
  lng: number;
  hours: string | null;
  image: Media | null;
  /** Dữ liệu minh họa của bộ demo, cần kiểm chứng với thực tế (QĐ-15). */
  demo: boolean;
}
export const getLandmarks = (signal: AbortSignal) =>
  apiFetch<{ items: Landmark[] }>('/api/map/landmarks', { signal });

/** Liên kết "Chỉ đường" mở ứng dụng bản đồ bên ngoài (QT-BD-09), dùng chung cho ghim vườn và điểm chung. */
export const directionsUrl = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/directions?to=${lat}%2C${lng}`;
