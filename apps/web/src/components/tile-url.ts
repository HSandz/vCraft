/**
 * Địa chỉ ô nền CARTO Voyager. Không có khóa, CARTO vẫn trả ảnh HTTP 200 nhưng chỉ in chữ
 * “API KEY REQUIRED”, nên trình theo dõi lỗi tile không phát hiện được: môi trường demo và production
 * phải đặt `VITE_CARTO_BASEMAP_KEY` lúc build.
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export function cartoTileUrl(key: string | undefined): string {
  const url = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
  return key?.trim() ? `${url}?key=${encodeURIComponent(key.trim())}` : url;
}

/**
 * Bản đồ phụ (chọn vị trí vườn, lộ trình giao, bản đồ của BQL) phải đọc được đường phố để làm việc:
 * khi chưa có khóa thì giữ lớp nền OpenStreetMap thay vì ảnh “API KEY REQUIRED”.
 */
export function usesOsmFallback(key: string | undefined, keylessOsm: boolean): boolean {
  return keylessOsm && !key?.trim();
}
