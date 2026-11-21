/**
 * Điểm trên bản đồ từ hai ô nhập tọa độ (chữ). Trả null khi một ô trống, không phải số hữu hạn hoặc ngoài
 * khoảng hợp lệ (vĩ độ −90…90, kinh độ −180…180), nên ghim chỉ hiện khi tọa độ gõ tay còn hợp lệ; khoảng này
 * trùng kiểm tra của ô nhập và của API (`PUT /api/artisans/me/location`).
 */
export function parsePoint(lat: string, lng: string): { lat: number; lng: number } | null {
  if (!lat.trim() || !lng.trim()) return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  const valid =
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180;
  return valid ? point : null;
}

/** Tọa độ điền vào ô nhập khi chọn trên bản đồ: tối đa 6 chữ số thập phân (khoảng 0,1 m), bỏ số 0 thừa. */
export const formatCoordinate = (value: number) => String(Number(value.toFixed(6)));
