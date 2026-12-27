import { useEffect, useId, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { addBaseTiles } from '../../components/base-tiles';
import { Icon } from '../../components/icons';
import { Button } from '../../components/ui';
import styles from './delivery-map-picker.module.css';

const PIN = `<svg class="${styles.pin}" viewBox="0 0 36 44" aria-hidden="true"><path d="M18 42C14 35 2 29 2 18a16 16 0 0 1 32 0c0 11-12 17-16 24Z"/><circle cx="18" cy="18" r="5"/></svg>`;

const roundCoord = (value: number) => Number(value.toFixed(6));

/**
 * Bản đồ tùy chọn cho người mua ghim tọa độ nhận hoa (Leaflet + OpenStreetMap).
 * Tải lười khi người dùng mở mục bản đồ; không bắt buộc phải chọn mới lưu được địa chỉ.
 */
export function DeliveryMapPicker({
  lat,
  lng,
  center,
  onChange,
}: {
  lat: number | null;
  lng: number | null;
  center: { lat: number; lng: number };
  onChange: (coords: { lat: number; lng: number } | null) => void;
}) {
  const helpId = useId();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tilesRef = useRef<L.TileLayer | null>(null);
  const [tileError, setTileError] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  }, [onChange]);
  const chooseCenter = useRef<() => void>(() => undefined);
  const hasPoint = lat !== null && lng !== null;
  const initialRef = useRef({ lat, lng, center });

  useEffect(() => {
    if (!container.current) return;
    const init = initialRef.current;
    const start =
      init.lat !== null && init.lng !== null ? { lat: init.lat, lng: init.lng } : init.center;
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      fadeAnimation: false,
      zoomAnimation: false,
    }).setView([start.lat, start.lng], init.lat !== null ? 16 : 13);
    mapRef.current = map;
    map.zoomControl.setPosition('bottomright');
    const tiles = addBaseTiles(map, setTileError);
    tilesRef.current = tiles;

    const choose = (latlng: L.LatLng) => {
      const { lat: nextLat, lng: nextLng } = latlng.wrap();
      setGeoError(null);
      changeRef.current({ lat: roundCoord(nextLat), lng: roundCoord(nextLng) });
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

  // Đổi tỉnh/thành khi chưa ghim: đưa tâm bản đồ về tỉnh/thành vừa chọn.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || hasPoint) return;
    map.setView([center.lat, center.lng], 12, { animate: false });
  }, [center.lat, center.lng, hasPoint]);

  // Đồng bộ ghim theo tọa độ hiện tại.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lat === null || lng === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    const position = L.latLng(lat, lng);
    if (!markerRef.current) {
      const marker = L.marker(position, {
        draggable: true,
        keyboard: false,
        alt: 'Vị trí giao hàng đã chọn',
        icon: L.divIcon({
          className: styles.pinHost,
          html: PIN,
          iconSize: [36, 44],
          iconAnchor: [18, 44],
        }),
      }).addTo(map);
      marker.on('dragend', () => {
        const { lat: nextLat, lng: nextLng } = marker.getLatLng().wrap();
        changeRef.current({ lat: roundCoord(nextLat), lng: roundCoord(nextLng) });
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(position);
    }
    if (!map.getBounds().contains(position)) {
      map.setView(position, Math.max(map.getZoom(), 15), { animate: false });
    }
  }, [lat, lng]);

  const useCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Trình duyệt không hỗ trợ định vị. Bạn có thể bấm trực tiếp lên bản đồ.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const next = {
          lat: roundCoord(position.coords.latitude),
          lng: roundCoord(position.coords.longitude),
        };
        changeRef.current(next);
        mapRef.current?.setView([next.lat, next.lng], 16, { animate: false });
      },
      () => {
        setLocating(false);
        setGeoError('Không lấy được vị trí hiện tại. Bạn có thể bấm trực tiếp lên bản đồ để ghim.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className={styles.picker}>
      {tileError && (
        <div className={styles.tileError} role="alert">
          <p>Chưa tải được nền bản đồ. Địa chỉ vẫn lưu bình thường mà không cần tọa độ.</p>
          <Button
            type="button"
            tone="quiet"
            onClick={() => {
              setTileError(false);
              tilesRef.current?.redraw();
            }}
          >
            Thử tải lại nền
          </Button>
        </div>
      )}
      <div className={styles.frame}>
        <div
          ref={container}
          className={styles.map}
          aria-label="Bản đồ chọn tọa độ giao hàng"
          aria-describedby={helpId}
        />
        <span className={styles.crosshair} aria-hidden="true" />
      </div>
      <div className={styles.toolbar}>
        <div className={styles.toolbarActions}>
          <Button type="button" tone="secondary" onClick={() => chooseCenter.current()}>
            <Icon name="mapPin" />
            Đặt ghim ở giữa
          </Button>
          <Button type="button" tone="quiet" busy={locating} onClick={useCurrentLocation}>
            <Icon name="navigate" />
            Vị trí hiện tại
          </Button>
          {hasPoint && (
            <Button type="button" tone="dangerQuiet" onClick={() => onChange(null)}>
              Bỏ ghim
            </Button>
          )}
        </div>
        <p role="status" className={styles.status}>
          {hasPoint
            ? `Tọa độ: ${lat.toFixed(6)}, ${lng.toFixed(6)}`
            : 'Chưa ghim tọa độ. Bấm lên bản đồ để đánh dấu vị trí nhận hoa.'}
        </p>
      </div>
      {geoError && (
        <p className={styles.geoError} role="alert">
          {geoError}
        </p>
      )}
      <small id={helpId} className={styles.help}>
        Bấm hoặc chạm lên bản đồ để đặt ghim, kéo ghim để chỉnh vị trí chính xác (phím mũi tên để di
        chuyển, + / − để thu phóng, Enter để đặt ghim ở giữa).
      </small>
    </div>
  );
}
