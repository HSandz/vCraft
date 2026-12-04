import L from 'leaflet';

/**
 * Lớp nền OpenStreetMap dùng chung cho mọi bản đồ. `onError(true)` khi còn ô nền chưa tải được; thành
 * công của các ô khác không che lỗi của ô còn thiếu.
 */
export function addBaseTiles(map: L.Map, onError: (failed: boolean) => void): L.TileLayer {
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
    // Helmet giữ no-referrer cho trang; riêng OSM cần Referer hợp lệ.
    // Chỉ gửi origin, không gửi đường dẫn hoặc bộ lọc người dùng đang xem.
    referrerPolicy: 'strict-origin-when-cross-origin',
  });
  const failed = new Set<HTMLElement>();
  tiles.on('tileerror', (event: L.TileErrorEvent) => {
    failed.add(event.tile);
    onError(true);
  });
  const clear = (event: L.TileEvent) => {
    if (failed.delete(event.tile)) onError(failed.size > 0);
  };
  tiles.on('tileload', clear);
  tiles.on('tileunload', clear);
  tiles.on('load', () => onError(failed.size > 0));
  tiles.addTo(map);
  return tiles;
}
