import L from 'leaflet';
import { cartoTileUrl, OSM_TILE_URL, usesOsmFallback } from './tile-url';

const KEY = import.meta.env.VITE_CARTO_BASEMAP_KEY as string | undefined;
const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/**
 * Lớp nền dùng chung cho mọi bản đồ (TK-49). `onError(true)` khi còn ô nền chưa tải được; thành công
 * của các ô khác không che lỗi của ô còn thiếu. `keylessOsm`: xem `usesOsmFallback`.
 */
export function addBaseTiles(
  map: L.Map,
  onError: (failed: boolean) => void,
  { keylessOsm = false } = {},
): L.TileLayer {
  const osm = usesOsmFallback(KEY, keylessOsm);
  const tiles = L.tileLayer(osm ? OSM_TILE_URL : cartoTileUrl(KEY), {
    subdomains: 'abcd',
    attribution: osm
      ? OSM_CREDIT
      : `${OSM_CREDIT} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
    maxZoom: osm ? 19 : 20,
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
