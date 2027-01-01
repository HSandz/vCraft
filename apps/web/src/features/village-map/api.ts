import { apiFetch, json } from '../../lib/api';
import type { Media, Visit } from '../../lib/types';

export interface PinExperience {
  id: string;
  slug: string;
  title: string;
  type: string;
  pricePerGuestVnd: string;
  durationMinutes: number;
  nextSlot: {
    visitDate: string;
    startTime: string;
    endTime: string;
    spotsLeft: number;
  } | null;
}

export interface Pin {
  slug: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  avatar: Media | null;
  cover?: Media | null;
  phone?: string | null;
  mainCategory: string | null;
  activities: string[];
  notes: string | null;
  visit: Visit;
  experiences?: PinExperience[];
}

export interface MapData {
  center: { lat: number; lng: number };
  items: Pin[];
}

export function getPins(category: string, signal: AbortSignal, month?: string) {
  const query = new URLSearchParams();
  if (category) query.set('category', category);
  if (month) query.set('month', month);
  return apiFetch<MapData>(`/api/map/artisans${query.size ? '?' + query : ''}`, { signal });
}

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

/** Liên kết "Chỉ đường" chuẩn cho danh sách/popup điểm chung (QT-BD-09). */
export const directionsUrl = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/directions?to=${lat}%2C${lng}`;

/** Liên kết "Chỉ đường" mở Google Maps theo tọa độ (§5.5) cho ngăn chi tiết nhà vườn. */
export const googleMapsDirectionsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;

/** Ban quản lý thêm (không có `id`) hoặc sửa điểm chung trên bản đồ. */
export const saveLandmark = (id: string | undefined, body: Record<string, unknown>) =>
  apiFetch(
    id ? `/api/admin/landmarks/${id}` : '/api/admin/landmarks',
    json(id ? 'PUT' : 'POST', body),
  );
