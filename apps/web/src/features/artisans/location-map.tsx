import { useEffect, useId, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from '../../components/ui';
import { parsePoint } from './location-point';
import styles from './location-map.module.css';

const PIN = `<svg class="${styles.pin}" viewBox="0 0 36 44" aria-hidden="true"><path d="M18 42C14 35 2 29 2 18a16 16 0 0 1 32 0c0 11-12 17-16 24Z"/><circle cx="18" cy="18" r="5"/></svg>`;

/**
 * Bản đồ chọn vị trí vườn (QT-BD-07): bấm, chạm hoặc kéo ghim để điền vĩ độ/kinh độ; gõ tay ở hai ô thì ghim
 * di chuyển theo. Dùng lại Leaflet và nền OSM của bản đồ công khai (cùng cấu hình tile, Referer, báo lỗi tile).
 * Bàn phím: mũi tên và +/− của Leaflet để di chuyển bản đồ; Enter hoặc nút "Đặt ghim ở giữa bản đồ" để chọn
 * điểm dưới dấu thập ở giữa. Ô tọa độ vẫn là nơi nhập chính, nên bản đồ lỗi không chặn việc lưu vị trí.
 */
export function LocationMap({
  lat,
  lng,
  center,
  onPick,
}: {
  lat: string;
  lng: string;
  center: { lat: number; lng: number };
  onPick: (lat: number, lng: number) => void;
}) {
  // Mỗi bản đồ có id mô tả riêng, để hai ô chọn vị trí trên cùng một trang không trùng id.
  const helpId = useId();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tilesRef = useRef<L.TileLayer | null>(null);
  const [tileError, setTileError] = useState(false);
  const point = parsePoint(lat, lng);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);
  const chooseCenter = useRef<() => void>(() => undefined);
  const initial = useRef({ point, center });

  useEffect(() => {
    if (!container.current) return;
    const start = initial.current.point ?? initial.current.center;
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      fadeAnimation: false,
      zoomAnimation: false,
    }).setView([start.lat, start.lng], initial.current.point ? 16 : 14);
    mapRef.current = map;
    map.zoomControl.setPosition('bottomright');
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    const failedTiles = new Set<HTMLElement>();
    tiles.on('tileerror', (event: L.TileErrorEvent) => {
      failedTiles.add(event.tile);
      setTileError(true);
    });
    const clearFailedTile = (event: L.TileEvent) => {
      if (failedTiles.delete(event.tile)) setTileError(failedTiles.size > 0);
    };
    tiles.on('tileload', clearFailedTile);
    tiles.on('tileunload', clearFailedTile);
    tiles.on('load', () => setTileError(failedTiles.size > 0));
    tilesRef.current = tiles;
    tiles.addTo(map);
    // wrap(): kéo bản đồ quá kinh tuyến 180° vẫn cho kinh độ trong −180…180 như API yêu cầu.
    const choose = (latlng: L.LatLng) => {
      const { lat: nextLat, lng: nextLng } = latlng.wrap();
      pick.current(nextLat, nextLng);
    };
    map.on('click', (event: L.LeafletMouseEvent) => choose(event.latlng));
    const element = map.getContainer();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && event.target === element) {
        event.preventDefault();
        choose(map.getCenter());
      }
    };
    element.addEventListener('keydown', onKey);
    chooseCenter.current = () => choose(map.getCenter());
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(element);
    return () => {
      resize.disconnect();
      element.removeEventListener('keydown', onKey);
      tiles.off();
      map.stop();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Ghim đi theo tọa độ trong hai ô (gõ tay hoặc chọn trên bản đồ); tọa độ không hợp lệ thì bỏ ghim.
  const latValue = point?.lat;
  const lngValue = point?.lng;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (latValue === undefined || lngValue === undefined) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    const position = L.latLng(latValue, lngValue);
    if (!markerRef.current) {
      const marker = L.marker(position, {
        draggable: true,
        keyboard: false,
        alt: 'Vị trí vườn đã chọn',
        icon: L.divIcon({
          className: styles.pinHost,
          html: PIN,
          iconSize: [36, 44],
          iconAnchor: [18, 44],
        }),
      }).addTo(map);
      marker.on('dragend', () => {
        const { lat: nextLat, lng: nextLng } = marker.getLatLng().wrap();
        pick.current(nextLat, nextLng);
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(position);
    }
    if (!map.getBounds().contains(position)) map.panTo(position, { animate: false });
  }, [latValue, lngValue]);

  return (
    <div className={styles.picker}>
      {tileError && (
        <div className={styles.tileError} role="alert">
          <p>
            Chưa tải được nền bản đồ. Bạn vẫn nhập được vĩ độ và kinh độ ở hai ô phía trên rồi lưu
            vị trí.
          </p>
          <Button
            type="button"
            tone="quiet"
            onClick={() => {
              setTileError(false);
              tilesRef.current?.redraw();
            }}
          >
            Thử tải nền lại
          </Button>
        </div>
      )}
      <div className={styles.frame}>
        <div
          ref={container}
          className={styles.map}
          aria-label="Bản đồ chọn vị trí vườn"
          aria-describedby={helpId}
        />
        <span className={styles.crosshair} aria-hidden="true" />
      </div>
      <div className={styles.row}>
        <Button type="button" tone="secondary" onClick={() => chooseCenter.current()}>
          Đặt ghim ở giữa bản đồ
        </Button>
        <p role="status" className={styles.chosen}>
          {point
            ? `Ghim đang ở vĩ độ ${lat}, kinh độ ${lng}.`
            : 'Chưa có ghim. Bấm vào bản đồ hoặc nhập tọa độ.'}
        </p>
      </div>
      <small id={helpId}>
        Bấm hoặc chạm vào bản đồ để đặt ghim, hoặc kéo ghim đến đúng chỗ. Dùng bàn phím: chọn bản
        đồ, mũi tên để di chuyển, + / − để phóng to thu nhỏ, Enter để đặt ghim tại dấu thập ở giữa.
      </small>
    </div>
  );
}
