import type { ArtisanProfile } from './artisan-profile.entity.js';

export interface ProfileInputs {
  profile: ArtisanProfile;
  hasAvatar: boolean;
  gardenPhotos: number;
}

/**
 * QT-HS-01: hồ sơ chỉ công khai khi đủ trường bắt buộc. Hàm thuần để kiểm thử và để nhà vườn
 * thấy đúng danh sách mục còn thiếu (NT-ART-01-2).
 */
export function missingPublicFields({ profile, hasAvatar, gardenPhotos }: ProfileInputs): string[] {
  const missing: string[] = [];
  if (!profile.name || profile.name.trim().length < 3) missing.push('Tên nhà vườn');
  if (!hasAvatar) missing.push('Ảnh đại diện');
  if (!profile.story || profile.story.trim().length < 100) {
    missing.push('Câu chuyện làm nghề (tối thiểu 100 ký tự)');
  }
  if (!profile.mainCategoryId) missing.push('Loại hoa chính');
  if (gardenPhotos < 1) missing.push('Ít nhất 1 ảnh vườn');
  if (!profile.address) missing.push('Địa chỉ vườn');
  if (profile.lat === null || profile.lng === null) missing.push('Vị trí trên bản đồ');
  return missing;
}

/** Khu vực làng hoa Tây Tựu (ước lượng, QĐ-15): tâm 21,07°B 105,73°Đ, bán kính 4 km. */
export const VILLAGE_CENTER = { lat: 21.07, lng: 105.73, radiusKm: 4 };

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (v: number) => (v * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function isOutsideVillage(lat: number, lng: number): boolean {
  return distanceKm(lat, lng, VILLAGE_CENTER.lat, VILLAGE_CENTER.lng) > VILLAGE_CENTER.radiusKm;
}

/** Chuyển tên thành định danh URL không dấu (QT-URL-02). */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
