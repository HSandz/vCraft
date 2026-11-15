import { activityNames } from './api';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getPins, type MapData, type Pin } from './api';
import { PageIntro, useFilters } from '../catalog/components';
import { getCategories } from '../catalog/api';
import {
  Button,
  Empty,
  ErrorState,
  Loading,
  Photo,
  VisitBadge,
  visitSymbols,
} from '../../components/ui';
import styles from './map.module.css';

export function MapPage() {
  const { params, update } = useFilters();
  const category = params.get('phan-loai') ?? '';
  const openOnly = params.get('dang-mo') === '1';
  const query = useQuery({
    queryKey: ['map', category],
    queryFn: ({ signal }) => getPins(category, signal),
    refetchInterval: 60_000,
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const items = useMemo(
    () => query.data?.items.filter((p) => !openOnly || p.visit.state === 'open') ?? [],
    [query.data, openOnly],
  );
  const select = (slug: string) => update('vuon', slug);
  return (
    <>
      <PageIntro title="Hẹn gặp giữa làng hoa">
        Tìm một khu vườn, xem giờ mở cửa và chọn trải nghiệm. Trạng thái đón khách được cập nhật
        theo giờ Việt Nam.
      </PageIntro>
      <div className={styles.filters}>
        <div>
          <label htmlFor="map-category">Loại hoa chính</label>
          <select
            id="map-category"
            value={category}
            onChange={(e) => update('phan-loai', e.target.value)}
          >
            <option value="">Tất cả loại hoa</option>
            {categories.data?.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(e) => update('dang-mo', e.target.checked ? '1' : '')}
          />{' '}
          Chỉ hiện vườn đang mở cửa
        </label>
      </div>
      {categories.isError && (
        <ErrorState error={categories.error} retry={() => void categories.refetch()} />
      )}
      {query.isPending ? (
        <Loading label="Đang tìm vị trí các nhà vườn…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <p className={styles.count} role="status">
            {items.length} nhà vườn trên bản đồ
          </p>
          <div className={styles.layout}>
            <section className={styles.mapSection} aria-label="Bản đồ tương tác Tây Tựu">
              <MapCanvas
                data={query.data}
                items={items}
                selected={params.get('vuon')}
                onSelect={select}
              />
              <div className={styles.legend}>
                {Object.entries({
                  open: 'Đang mở',
                  closed: 'Đã đóng',
                  paused: 'Tạm ngưng',
                  none: 'Không đón khách',
                }).map(([state, label]) => (
                  <span key={state}>
                    <b className={styles[state]} aria-hidden="true">
                      {visitSymbols[state as keyof typeof visitSymbols]}
                    </b>{' '}
                    {label}
                  </span>
                ))}
              </div>
              <small>
                Kéo để di chuyển, dùng nút + / − để phóng to. Có thể chọn từng vườn trong danh sách
                bên cạnh.
              </small>
            </section>
            <section className={styles.list} aria-label="Danh sách nhà vườn">
              {items.length ? (
                items.map((pin) => (
                  <article
                    key={pin.slug}
                    className={params.get('vuon') === pin.slug ? styles.selected : ''}
                  >
                    <div className={styles.listTop}>
                      <div className={styles.avatar}>
                        <Photo media={pin.avatar} alt={pin.name} />
                      </div>
                      <div>
                        <p>{pin.mainCategory}</p>
                        <h2>
                          <Link to={`/nha-vuon/${pin.slug}`}>{pin.name}</Link>
                        </h2>
                      </div>
                    </div>
                    <VisitBadge visit={pin.visit} />
                    <p>{pin.address}</p>
                    {pin.visit.todayHours && <p>Giờ hôm nay: {pin.visit.todayHours}</p>}
                    {pin.activities.length > 0 && (
                      <p>{pin.activities.map((a) => activityNames[a] ?? a).join(', ')}</p>
                    )}
                    {pin.notes && <small>{pin.notes}</small>}
                    <div className={styles.actions}>
                      <Button tone="quiet" onClick={() => select(pin.slug)}>
                        Xem ghim
                      </Button>
                      <Link to={`/nha-vuon/${pin.slug}`}>Xem nhà vườn</Link>
                      <a
                        href={`https://www.openstreetmap.org/directions?to=${pin.lat}%2C${pin.lng}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Chỉ đường
                      </a>
                    </div>
                  </article>
                ))
              ) : (
                <Empty title={openOnly ? 'Chưa có vườn đang mở cửa' : 'Chưa có nhà vườn phù hợp'}>
                  {openOnly ? (
                    <>
                      <Button tone="quiet" onClick={() => update('dang-mo', '')}>
                        Xem cả vườn đang đóng cửa
                      </Button>
                      <p>Danh sách đầy đủ có giờ mở cửa kế tiếp để bạn lên lịch ghé thăm.</p>
                    </>
                  ) : (
                    'Thử chọn tất cả loại hoa để tìm vườn khác.'
                  )}
                </Empty>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
function MapCanvas({
  data,
  items,
  selected,
  onSelect,
}: {
  data: MapData;
  items: Pin[];
  selected: string | null;
  onSelect: (slug: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const tilesRef = useRef<L.TileLayer | null>(null);
  const [tileError, setTileError] = useState(false);
  const navigate = useNavigate();
  const selectRef = useRef(onSelect);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      fadeAnimation: false,
      zoomAnimation: false,
    }).setView([data.center.lat, data.center.lng], 14);
    mapRef.current = map;
    map.zoomControl.setPosition('bottomright');
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      // Helmet giữ no-referrer cho trang; riêng OSM cần Referer hợp lệ.
      // Chỉ gửi origin, không gửi đường dẫn hoặc bộ lọc người dùng đang xem.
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
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      tiles.off();
      map.stop();
      map.remove();
      mapRef.current = null;
    };
  }, [data.center.lat, data.center.lng]);
  // Chỉ thay lớp ghim khi lọc; giữ nguyên nền bản đồ và vị trí người dùng đang xem.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const localMarkers = new Map<string, L.Marker>();
    for (const pin of items) {
      const symbol = visitSymbols[pin.visit.state];
      const icon = L.divIcon({
        className: styles.markerHost,
        html: `<span class="${styles.marker} ${styles[pin.visit.state]}" aria-hidden="true">${symbol}</span>`,
        iconSize: [36, 44],
        iconAnchor: [18, 44],
        popupAnchor: [0, -38],
      });
      const marker = L.marker([pin.lat, pin.lng], {
        icon,
        title: `${pin.name}: ${pin.visit.label}`,
        alt: `${pin.name}: ${pin.visit.label}`,
        keyboard: true,
      }).addTo(layer);
      // Dùng textContent để tên và ghi chú từ API không trở thành HTML.
      const popup = document.createElement('div');
      popup.className = styles.popup;
      if (pin.avatar) {
        const img = document.createElement('img');
        img.src = pin.avatar.thumb;
        img.alt = pin.name;
        img.loading = 'lazy';
        popup.append(img);
      }
      const heading = document.createElement('strong');
      heading.textContent = pin.name;
      popup.append(heading);
      for (const value of [
        pin.mainCategory,
        pin.visit.label,
        pin.visit.todayHours ? `Giờ hôm nay: ${pin.visit.todayHours}` : null,
        pin.address,
      ]) {
        if (value) {
          const line = document.createElement('p');
          line.textContent = value;
          popup.append(line);
        }
      }
      const link = document.createElement('a');
      link.href = `/nha-vuon/${pin.slug}`;
      link.textContent = 'Xem nhà vườn';
      link.addEventListener('click', (event) => {
        event.preventDefault();
        navigate(link.getAttribute('href')!);
      });
      popup.append(link);
      marker.bindPopup(popup, { maxWidth: 260 });
      marker.on('click', () => selectRef.current(pin.slug));
      localMarkers.set(pin.slug, marker);
    }
    markers.current = localMarkers;
    return () => {
      markers.current.clear();
      // Khi unmount/StrictMode, effect nền có thể đã hủy map trước effect ghim.
      if (mapRef.current !== map) return;
      map.stop();
      map.closePopup();
      layer.clearLayers();
      layer.remove();
    };
  }, [items, navigate, data.center.lat, data.center.lng]);
  useEffect(() => {
    const marker = selected ? markers.current.get(selected) : undefined;
    if (marker) {
      mapRef.current?.setView(marker.getLatLng(), Math.max(16, mapRef.current.getZoom()), {
        animate: false,
      });
      marker.openPopup();
    }
  }, [selected, items]);
  return (
    <>
      {tileError && (
        <div className={styles.tileError} role="alert">
          Chưa tải được nền bản đồ. Bạn vẫn có thể chọn vườn trong danh sách.{' '}
          <Button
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
      <div ref={container} className={styles.map} aria-label="Bản đồ nhà vườn Tây Tựu" />
    </>
  );
}
