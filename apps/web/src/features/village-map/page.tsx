import { Select, Switch } from '../../components/controls';
import { activityNames } from './api';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { directionsUrl, getLandmarks, getPins, type Landmark, type MapData, type Pin } from './api';
import { LandmarkList, landmarkPopup, landmarkSvg } from './landmarks';
import { PageIntro, useFilters } from '../catalog/components';
import { getCategories } from '../catalog/api';
import {
  Button,
  Empty,
  ErrorState,
  Loading,
  Photo,
  Segmented,
  StatusDot,
} from '../../components/ui';
import { markerGlyph } from '../../components/design';
import styles from './map.module.css';

const legend = {
  open: 'Đang mở',
  closed: 'Đã đóng',
  paused: 'Tạm ngưng',
  none: 'Không đón khách',
} as const;
const views = [
  { value: 'map', label: 'Bản đồ' },
  { value: 'list', label: 'Danh sách' },
];

export function MapPage() {
  const [view, setView] = useState('map');
  const [popupRequest, setPopupRequest] = useState<{ slug: string }>();
  const listRef = useRef<HTMLElement>(null);
  const { params, update, setParams } = useFilters();
  const category = params.get('phan-loai') ?? '';
  const openOnly = params.get('dang-mo') === '1';
  const query = useQuery({
    queryKey: ['map', category],
    queryFn: ({ signal }) => getPins(category, signal),
    refetchInterval: 60_000,
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  // Điểm chung của làng (QT-BD-10) là nguồn riêng: lỗi ở đây không làm mất ghim vườn. Bộ lọc "đang mở cửa" và
  // phân loại hoa chỉ áp cho vườn; điểm chung chỉ ẩn khi người dùng tắt công tắc của chính chúng.
  const showLandmarks = params.get('diem-chung') !== '0';
  const landmarkQuery = useQuery({
    queryKey: ['map-landmarks'],
    queryFn: ({ signal }) => getLandmarks(signal),
    refetchInterval: 60_000,
  });
  const landmarks = useMemo(
    () => (showLandmarks ? (landmarkQuery.data?.items ?? []) : []),
    [showLandmarks, landmarkQuery.data],
  );
  const items = useMemo(
    () => query.data?.items.filter((p) => !openOnly || p.visit.state === 'open') ?? [],
    [query.data, openOnly],
  );
  const selectParam = (key: 'vuon' | 'diem', value: string) => {
    const next = new URLSearchParams(params);
    next.delete('vuon');
    next.delete('diem');
    next.delete('trang');
    if (value) next.set(key, value);
    if (next.toString() !== params.toString()) {
      setParams(next, { flushSync: true, preventScrollReset: true });
    }
  };
  const select = (slug: string) => selectParam('vuon', slug);
  const selectLandmark = (id: string) => selectParam('diem', id);
  return (
    <>
      <title>Bản đồ làng hoa · vBloom</title>
      <PageIntro title="Bản đồ nhà vườn">
        Tìm một khu vườn, xem giờ mở cửa và chọn trải nghiệm. Trạng thái đón khách được cập nhật
        theo giờ Việt Nam.
      </PageIntro>
      <div className={styles.filters}>
        <div>
          <label htmlFor="map-category">Loại hoa chính</label>
          <Select
            id="map-category"
            name="phan-loai"
            value={category}
            onChange={(e) => update('phan-loai', e.target.value)}
          >
            <option value="">Tất cả loại hoa</option>
            {categories.data?.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        <Switch
          className={styles.checkbox}
          name="dang-mo"
          label="Chỉ hiện vườn đang mở cửa"
          checked={openOnly}
          onChange={(event) => update('dang-mo', event.target.checked ? '1' : '')}
        />
        <Switch
          className={styles.checkbox}
          name="diem-chung"
          label="Điểm chung của làng"
          checked={showLandmarks}
          onChange={(event) => update('diem-chung', event.target.checked ? '' : '0')}
        />
      </div>
      {showLandmarks && landmarkQuery.isError && (
        <div role="alert" className={styles.tileError}>
          <p>Chưa tải được các điểm chung của làng. Ghim nhà vườn vẫn dùng được.</p>
          <Button tone="quiet" onClick={() => void landmarkQuery.refetch()}>
            Thử tải lại điểm chung
          </Button>
        </div>
      )}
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
          <div className={styles.toggle}>
            <Segmented label="Cách xem" value={view} options={views} onChange={setView} />
          </div>
          {!items.length && (
            <Empty title={openOnly ? 'Chưa có vườn đang mở cửa' : 'Chưa có nhà vườn phù hợp'}>
              {openOnly ? (
                <Button tone="quiet" onClick={() => update('dang-mo', '')}>
                  Xem cả vườn đang đóng cửa
                </Button>
              ) : (
                'Thử chọn tất cả loại hoa để tìm vườn khác.'
              )}
            </Empty>
          )}
          <div className={styles.layout} data-view={view}>
            <div className={styles.listColumn}>
              <section ref={listRef} className={styles.list} aria-label="Danh sách nhà vườn">
                {items.map((pin) => (
                  <article key={pin.slug}>
                    <button
                      type="button"
                      className={styles.row}
                      aria-pressed={params.get('vuon') === pin.slug}
                      onClick={() => {
                        setView('map');
                        setPopupRequest({ slug: pin.slug });
                        select(pin.slug);
                      }}
                    >
                      <span className={styles.avatar}>
                        <Photo media={pin.avatar} alt="" />
                      </span>
                      <span className={styles.rowBody}>
                        <span className={styles.rowName}>{pin.name}</span>
                        <StatusDot state={pin.visit.state}>{pin.visit.label}</StatusDot>
                        {pin.visit.state !== 'paused' && pin.visit.todayHours && (
                          <span className={styles.hours}>Hôm nay {pin.visit.todayHours}</span>
                        )}
                      </span>
                      <span className={styles.rowAction}>Xem ghim</span>
                    </button>
                  </article>
                ))}
              </section>
              {showLandmarks && landmarkQuery.isSuccess && (
                <LandmarkSection
                  landmarks={landmarks}
                  selected={params.get('diem')}
                  onSelect={(landmark) => {
                    setView('map');
                    selectLandmark(landmark.id);
                  }}
                />
              )}
            </div>
            <section className={styles.mapSection} aria-label="Bản đồ tương tác Tây Tựu">
              <MapCanvas
                data={query.data}
                items={items}
                landmarks={landmarks}
                selectedLandmark={params.get('diem')}
                selected={params.get('vuon')}
                onSelect={select}
                onSelectLandmark={selectLandmark}
                popupRequest={popupRequest}
                onShowList={() => {
                  setView('list');
                  requestAnimationFrame(() => listRef.current?.querySelector('button')?.focus());
                }}
              />
              <div className={styles.legend}>
                {(Object.keys(legend) as (keyof typeof legend)[]).map((state) => (
                  <StatusDot key={state} state={state}>
                    {legend[state]}
                  </StatusDot>
                ))}
              </div>
              <small className={styles.desktopHint}>
                Kéo để di chuyển, dùng nút + / − để đổi mức thu phóng. Chọn vườn trong danh sách bên
                trái.
              </small>
              <small className={styles.mobileHint}>
                Chạm ghim để xem chi tiết. Chuyển sang “Danh sách” để tìm theo tên vườn.
              </small>
            </section>
          </div>
        </>
      )}
    </>
  );
}
/** Danh sách điểm chung, hoặc dòng "chưa có điểm nào" khi BQL chưa hiển thị điểm nào. */
function LandmarkSection({
  landmarks,
  selected,
  onSelect,
}: {
  landmarks: Landmark[];
  selected: string | null;
  onSelect: (landmark: Landmark) => void;
}) {
  return landmarks.length ? (
    <LandmarkList landmarks={landmarks} selected={selected} onSelect={onSelect} />
  ) : (
    <p className={styles.landmarksEmpty}>Chưa có điểm chung nào của làng được hiển thị.</p>
  );
}

function MapCanvas({
  data,
  items,
  landmarks,
  selectedLandmark,
  selected,
  onSelect,
  onSelectLandmark,
  popupRequest,
  onShowList,
}: {
  data: MapData;
  items: Pin[];
  landmarks: Landmark[];
  selectedLandmark: string | null;
  selected: string | null;
  onSelect: (slug: string) => void;
  onSelectLandmark: (id: string) => void;
  popupRequest?: { slug: string };
  onShowList: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const tilesRef = useRef<L.TileLayer | null>(null);
  const [tileError, setTileError] = useState(false);
  const [hoveredLandmark, setHoveredLandmark] = useState<string | null>(null);
  const [focusedLandmark, setFocusedLandmark] = useState<string | null>(null);
  const landmarkLabel = landmarks.find(({ id }) => id === (hoveredLandmark ?? focusedLandmark));
  const landmarkMarkers = useRef<Map<string, L.Marker>>(new Map());
  const navigate = useNavigate();
  const selectRef = useRef(onSelect);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);
  const selectLandmarkRef = useRef(onSelectLandmark);
  useEffect(() => {
    selectLandmarkRef.current = onSelectLandmark;
  }, [onSelectLandmark]);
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
      const glyph = markerGlyph[pin.visit.state];
      const icon = L.divIcon({
        className: styles.markerHost,
        html: `<svg class="${styles.marker} ${styles[pin.visit.state]}" viewBox="0 0 36 44" aria-hidden="true"><path d="M18 42C14 35 2 29 2 18a16 16 0 0 1 32 0c0 11-12 17-16 24Z"/><g class="${styles.glyph}">${glyph}</g></svg>`,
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
      const markerElement = marker.getElement();
      markerElement?.setAttribute('aria-label', `${pin.name}: ${pin.visit.label}`);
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
        pin.visit.state !== 'paused' && pin.visit.todayHours
          ? `Giờ hôm nay: ${pin.visit.todayHours}`
          : null,
        pin.address,
        pin.activities.map((activity) => activityNames[activity] ?? activity).join(', '),
        pin.notes,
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
      const actions = document.createElement('div');
      actions.className = styles.popupActions;
      actions.append(link);
      const firstTour = pin.experiences?.[0];
      if (firstTour) {
        const bookLink = document.createElement('a');
        bookLink.href = `/trai-nghiem/${firstTour.slug}`;
        bookLink.textContent = 'Đặt lịch tham quan';
        bookLink.addEventListener('click', (event) => {
          event.preventDefault();
          navigate(bookLink.getAttribute('href')!);
        });
        actions.append(bookLink);
      }
      const directions = document.createElement('a');
      directions.href = directionsUrl(pin.lat, pin.lng);
      directions.target = '_blank';
      directions.rel = 'noreferrer';
      directions.textContent = 'Chỉ đường';
      actions.append(directions);
      popup.append(actions);
      marker.bindPopup(popup, { maxWidth: 260 });
      markerElement?.addEventListener('keydown', (event) => {
        if (!['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        selectRef.current(pin.slug);
        marker.openPopup();
        link.focus();
      });
      popup.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        marker.closePopup();
        markerElement?.focus();
      });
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
  // Lớp điểm chung tách khỏi lớp ghim vườn: bật tắt công tắc không vẽ lại ghim, và ngược lại.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const local = new Map<string, L.Marker>();
    for (const landmark of landmarks) {
      const marker = L.marker([landmark.lat, landmark.lng], {
        icon: L.divIcon({
          // "landmark-marker" là tên ổn định để kiểm thử phân biệt với ghim vườn.
          className: `${styles.markerHost} landmark-marker`,
          html: landmarkSvg(landmark.kind),
          iconSize: [36, 36],
          iconAnchor: [18, 18],
          popupAnchor: [0, -18],
        }),
        keyboard: true,
        // Điểm chung nằm trên ghim vườn khi hai loại chồng nhau.
        zIndexOffset: 1000,
      }).addTo(layer);
      const element = marker.getElement();
      element?.setAttribute('aria-label', `${landmark.name}: ${landmark.kindLabel}`);
      element?.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
          setHoveredLandmark(landmark.id);
        }
      });
      element?.addEventListener('pointerleave', () => setHoveredLandmark(null));
      element?.addEventListener('focus', () => setFocusedLandmark(landmark.id));
      element?.addEventListener('blur', () => setFocusedLandmark(null));
      const popup = landmarkPopup(landmark);
      marker.bindPopup(popup, { maxWidth: 260 });
      marker.on('click', () => selectLandmarkRef.current(landmark.id));
      element?.addEventListener('keydown', (event) => {
        if (!['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        selectLandmarkRef.current(landmark.id);
        marker.openPopup();
        popup.querySelector('a')?.focus();
      });
      popup.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        marker.closePopup();
        element?.focus();
      });
      local.set(landmark.id, marker);
    }
    landmarkMarkers.current = local;
    return () => {
      landmarkMarkers.current.clear();
      if (mapRef.current !== map) return;
      layer.clearLayers();
      layer.remove();
    };
  }, [landmarks, data.center.lat, data.center.lng]);
  useEffect(() => {
    const marker = selectedLandmark ? landmarkMarkers.current.get(selectedLandmark) : undefined;
    if (marker) {
      mapRef.current?.setView(marker.getLatLng(), Math.max(16, mapRef.current.getZoom()), {
        animate: false,
      });
      marker.openPopup();
    }
  }, [selectedLandmark, landmarks]);
  useEffect(() => {
    const marker = selected ? markers.current.get(selected) : undefined;
    if (marker) {
      mapRef.current?.setView(marker.getLatLng(), Math.max(16, mapRef.current.getZoom()), {
        animate: false,
      });
      marker.openPopup();
    }
  }, [selected, items, popupRequest]);
  useEffect(() => {
    if (!popupRequest || popupRequest.slug !== selected) return;
    const marker = markers.current.get(selected);
    marker?.getPopup()?.getElement()?.querySelector('a')?.focus({ preventScroll: true });
  }, [popupRequest, selected]);

  return (
    <>
      {tileError && (
        <div className={styles.tileError} role="alert">
          <p>Chưa tải được nền bản đồ. Bạn vẫn có thể chọn vườn trong danh sách.</p>
          <div className={styles.tileActions}>
            <Button type="button" className={styles.showList} tone="quiet" onClick={onShowList}>
              Mở danh sách nhà vườn
            </Button>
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
        </div>
      )}
      <div ref={container} className={styles.map} aria-label="Bản đồ nhà vườn Tây Tựu" />
      {landmarks.length > 0 && (
        <small className={styles.landmarkLabel} aria-hidden="true">
          {landmarkLabel?.name}
        </small>
      )}
    </>
  );
}
