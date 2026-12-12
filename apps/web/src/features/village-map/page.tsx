import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { addBaseTiles } from '../../components/base-tiles';
import { fold } from '../../lib/text';
import { useMinWidth } from '../../lib/media-query';
import { Select, Switch, TextField } from '../../components/controls';
import { markerGlyph } from '../../components/design';
import {
  Button,
  Empty,
  ErrorState,
  Loading,
  Photo,
  Segmented,
  StatusDot,
} from '../../components/ui';
import { date, money } from '../../lib/format';
import { getCategories } from '../catalog/api';
import { useFilters } from '../catalog/components';
import {
  activityNames,
  directionsUrl,
  getLandmarks,
  getPins,
  googleMapsDirectionsUrl,
  type Landmark,
  type MapData,
  type Pin,
} from './api';
import { clusterPins } from './cluster';
import { IllustratedMap } from './illustrated-map';
import { LandmarkList, landmarkPopup, landmarkSvg } from './landmarks';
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
  const [panelOpen, setPanelOpen] = useState(true);
  const [illustrated, setIllustrated] = useState(false);
  const [popupRequest, setPopupRequest] = useState<{ slug: string }>();
  const listRef = useRef<HTMLElement>(null);
  const { params, update, setParams } = useFilters();
  const category = params.get('phan-loai') ?? '';
  const wide = useMinWidth(1024);
  const [gardenName, setGardenName] = useState('');
  const search = fold(gardenName);
  const openOnly = params.get('dang-mo') === '1';
  const workshopOnly = params.get('workshop') === '1';
  const showLandmarks = params.get('diem-chung') !== '0';
  const selectedSlug = params.get('vuon');
  const selectedLandmarkId = params.get('diem');

  const query = useQuery({
    queryKey: ['map', category],
    queryFn: ({ signal }) => getPins(category, signal),
    refetchInterval: 60_000,
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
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
    () =>
      query.data?.items.filter((pin) => {
        if (search && !fold(pin.name).includes(search)) return false;
        if (openOnly && pin.visit.state !== 'open') return false;
        if (
          workshopOnly &&
          (pin.experiences?.length ?? 0) === 0 &&
          !pin.activities.includes('hoc-bo-cam-hoa')
        ) {
          return false;
        }
        return true;
      }) ?? [],
    [query.data, openOnly, workshopOnly, search],
  );

  const selectedPin = useMemo(
    () => items.find((item) => item.slug === selectedSlug) ?? null,
    [items, selectedSlug],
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
  const clearSelection = () => selectParam('vuon', '');

  useEffect(() => {
    if (!selectedSlug && !selectedLandmarkId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const next = new URLSearchParams(params);
      next.delete('vuon');
      next.delete('diem');
      next.delete('trang');
      if (next.toString() !== params.toString()) {
        setParams(next, { flushSync: true, preventScrollReset: true });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [selectedSlug, selectedLandmarkId, params, setParams]);

  const gardenSearch = (
    <div className={styles.gardenSearch}>
      <TextField
        type="search"
        aria-label="Tìm theo tên vườn"
        placeholder="Tìm theo tên vườn"
        value={gardenName}
        onChange={(e) => setGardenName(e.target.value)}
      />
      <Switch
        className={styles.checkbox}
        name="dang-mo"
        aria-label="Chỉ hiện vườn đang mở cửa"
        label={wide || view === 'list' ? 'Chỉ hiện vườn đang mở cửa' : 'Đang mở'}
        checked={openOnly}
        onChange={(e) => update('dang-mo', e.target.checked ? '1' : '')}
      />
    </div>
  );
  const emptyNotice = !items.length && (
    <Empty title={openOnly ? 'Chưa có vườn đang mở cửa' : 'Chưa có nhà vườn phù hợp'}>
      {search ? (
        <Button tone="quiet" onClick={() => setGardenName('')}>
          Xóa tên vườn
        </Button>
      ) : openOnly ? (
        <Button tone="quiet" onClick={() => update('dang-mo', '')}>
          Xem cả vườn đang đóng cửa
        </Button>
      ) : (
        'Thử chọn tất cả loại hoa để tìm vườn khác.'
      )}
    </Empty>
  );

  return (
    <div className={styles.pageShell}>
      <title>Bản đồ làng hoa · vBloom</title>

      {query.isPending ? (
        <div className={styles.loadingState}>
          <h1>Bản đồ nhà vườn</h1>
          <Loading label="Đang tìm vị trí các nhà vườn…" />
        </div>
      ) : query.isError ? (
        <div className={styles.loadingState}>
          <h1>Bản đồ nhà vườn</h1>
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        </div>
      ) : (
        <div className={styles.stage} data-view={view}>
          {/* Nền bản đồ chiếm trọn khung nhìn dưới header trên desktop */}
          <section className={styles.mapStage} aria-label="Bản đồ tương tác Tây Tựu">
            <div className={styles.topFloatActions}>
              <button
                type="button"
                className={styles.panelToggleBtn}
                onClick={() => setPanelOpen((prev) => !prev)}
                aria-expanded={panelOpen}
              >
                {panelOpen ? 'Thu gọn bảng lọc' : 'Bộ lọc & danh sách'}
              </button>
              <button
                type="button"
                className={styles.modeToggleBtn}
                aria-pressed={illustrated}
                onClick={() => setIllustrated((prev) => !prev)}
              >
                {illustrated ? 'Bản đồ thực địa' : 'Bản đồ minh họa'}
              </button>
            </div>

            {illustrated ? (
              <div className={styles.illustratedWrap}>
                <IllustratedMap
                  pins={items}
                  landmarks={landmarks}
                  selectedPin={selectedSlug}
                  selectedLandmark={selectedLandmarkId}
                  onSelectPin={select}
                  onSelectLandmark={selectLandmark}
                />
              </div>
            ) : (
              <MapCanvas
                data={query.data}
                items={items}
                landmarks={landmarks}
                selectedLandmark={selectedLandmarkId}
                selected={selectedSlug}
                onSelect={select}
                onSelectLandmark={selectLandmark}
                popupRequest={popupRequest}
                onShowList={() => {
                  setView('list');
                  setPanelOpen(true);
                  requestAnimationFrame(() => listRef.current?.querySelector('button')?.focus());
                }}
              />
            )}

            <div className={styles.legendBar}>
              <div className={styles.legend}>
                {(Object.keys(legend) as (keyof typeof legend)[]).map((state) => (
                  <StatusDot key={state} state={state}>
                    {legend[state]}
                  </StatusDot>
                ))}
              </div>
              <small className={styles.desktopHint}>
                Thu nhỏ để gom cụm nhà vườn · Chọn ghim để xem đường đi và đặt tham quan.
              </small>
              <small className={styles.mobileHint}>
                Chạm ghim để xem chi tiết và tìm đường đến vườn.
              </small>
            </div>
            {emptyNotice && <div className={styles.mapEmpty}>{emptyNotice}</div>}
          </section>

          {/* Thanh chuyển Bản đồ / Danh sách trên điện thoại */}
          <div className={styles.mobileTopBar}>
            <div className={styles.toggle}>
              <Segmented label="Cách xem" value={view} options={views} onChange={setView} />
            </div>
            <button
              type="button"
              className={styles.modeToggleBtn}
              aria-pressed={illustrated}
              onClick={() => setIllustrated((prev) => !prev)}
            >
              {illustrated ? 'Bản đồ thực địa' : 'Bản đồ minh họa'}
            </button>
            {!wide && gardenSearch}
          </div>

          {/* Bảng lọc & danh sách nổi bên trái (desktop) hoặc dạng danh sách (mobile) */}
          <aside
            className={`${styles.floatingPanel} ${panelOpen ? '' : styles.panelCollapsed}`}
            aria-label="Bộ lọc và danh sách vườn"
          >
            <div className={styles.panelHeader}>
              <div>
                <h1>Bản đồ nhà vườn</h1>
                <p className={styles.count} role="status">
                  {items.length} nhà vườn trên bản đồ
                </p>
              </div>
            </div>

            <div className={styles.filters}>
              {wide && gardenSearch}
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
                name="workshop"
                label="Có workshop / trải nghiệm"
                checked={workshopOnly}
                onChange={(event) => update('workshop', event.target.checked ? '1' : '')}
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

            <div className={styles.panelScroll}>
              {emptyNotice}

              <section ref={listRef} className={styles.list} aria-label="Danh sách nhà vườn">
                {items.map((pin) => (
                  <article key={pin.slug}>
                    <button
                      type="button"
                      className={styles.row}
                      aria-pressed={selectedSlug === pin.slug}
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
                  selected={selectedLandmarkId}
                  onSelect={(landmark) => {
                    setView('map');
                    selectLandmark(landmark.id);
                  }}
                />
              )}
            </div>
          </aside>

          {/* Ngăn chi tiết vườn (bên phải trên desktop, bottom sheet trên điện thoại) */}
          {selectedPin && <FarmDetailSheet pin={selectedPin} onClose={clearSelection} />}
        </div>
      )}
    </div>
  );
}

function FarmDetailSheet({ pin, onClose }: { pin: Pin; onClose: () => void }) {
  const firstTour = pin.experiences?.[0];
  const callablePhone = pin.phone && /^\d+$/.test(pin.phone) ? pin.phone : null;

  return (
    <aside className={styles.detailSheet} aria-label={`Chi tiết ${pin.name}`}>
      <div className={styles.sheetDragHandle} aria-hidden="true" />
      <div className={styles.detailHeader}>
        <div>
          <StatusDot state={pin.visit.state}>{pin.visit.label}</StatusDot>
          <h2>{pin.name}</h2>
        </div>
        <button
          type="button"
          className={styles.detailCloseBtn}
          aria-label="Đóng chi tiết nhà vườn"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <div className={styles.detailPhoto}>
        <Photo
          media={pin.cover ?? pin.avatar}
          alt={pin.name}
          ratio="16/9"
          sizes="(max-width: 1023px) 92vw, 340px"
        />
      </div>

      <dl className={styles.detailFacts}>
        {pin.visit.state !== 'paused' && pin.visit.todayHours && (
          <div>
            <dt>Giờ hôm nay</dt>
            <dd>{pin.visit.todayHours}</dd>
          </div>
        )}
        {pin.mainCategory && (
          <div>
            <dt>Hoa chính</dt>
            <dd>{pin.mainCategory}</dd>
          </div>
        )}
        <div>
          <dt>Địa chỉ</dt>
          <dd>{pin.address}</dd>
        </div>
        {pin.phone && !callablePhone && (
          <div>
            <dt>Liên hệ (demo)</dt>
            <dd>{pin.phone}</dd>
          </div>
        )}
      </dl>

      {pin.activities.length > 0 && (
        <ul className={styles.detailTags}>
          {pin.activities.map((activity) => (
            <li key={activity}>{activityNames[activity] ?? activity}</li>
          ))}
        </ul>
      )}

      {pin.experiences && pin.experiences.length > 0 && (
        <div className={styles.detailTours}>
          <h3>Trải nghiệm sắp tới</h3>
          {pin.experiences.map((exp) => (
            <Link key={exp.slug} to={`/trai-nghiem/${exp.slug}`} className={styles.detailTourCard}>
              <strong>{exp.title}</strong>
              <span>
                {exp.durationMinutes ? `${exp.durationMinutes} phút · ` : ''}
                {money(exp.nextSlot?.effectivePriceVnd ?? exp.priceVnd)} / người
              </span>
              {exp.nextSlot && (
                <small>
                  Gần nhất: {date(exp.nextSlot.visitDate)} · {exp.nextSlot.startTime} (còn{' '}
                  {exp.nextSlot.spotsLeft} chỗ)
                </small>
              )}
            </Link>
          ))}
        </div>
      )}

      <div className={styles.detailActions}>
        <a
          className={styles.detailPrimaryLink}
          href={googleMapsDirectionsUrl(pin.lat, pin.lng)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Chỉ đường
        </a>
        {callablePhone && (
          <a className={styles.detailSecondaryLink} href={`tel:${callablePhone}`}>
            Gọi {callablePhone}
          </a>
        )}
        <Link className={styles.detailSecondaryLink} to={`/nha-vuon/${pin.slug}`}>
          Xem vườn
        </Link>
        {firstTour && (
          <Link className={styles.detailPrimaryLink} to={`/trai-nghiem/${firstTour.slug}`}>
            Đặt tham quan
          </Link>
        )}
      </div>
    </aside>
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
  const [zoom, setZoom] = useState(15);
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
    }).setView([data.center.lat, data.center.lng], 15);
    mapRef.current = map;
    map.zoomControl.setPosition('bottomright');

    const onZoomEnd = () => setZoom(map.getZoom());
    map.on('zoomend', onZoomEnd);

    const tiles = addBaseTiles(map, setTileError);
    tilesRef.current = tiles;

    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(container.current);

    return () => {
      resize.disconnect();
      map.off('zoomend', onZoomEnd);
      tiles.off();
      map.stop();
      map.remove();
      mapRef.current = null;
    };
  }, [data.center.lat, data.center.lng]);

  const clusterZoom = zoom >= 14 ? 14 : zoom;
  const clustered = useMemo(() => clusterPins(items, clusterZoom), [items, clusterZoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const localMarkers = new Map<string, L.Marker>();

    for (const entry of clustered) {
      if (entry.kind === 'cluster') {
        const icon = L.divIcon({
          className: styles.clusterHost,
          html: `<span class="${styles.clusterBadge}" aria-hidden="true">${entry.count}</span>`,
          iconSize: [40, 40],
          iconAnchor: [20, 20],
        });
        const clusterMarker = L.marker([entry.lat, entry.lng], {
          icon,
          title: `Cụm ${entry.count} nhà vườn`,
          alt: `Cụm ${entry.count} nhà vườn`,
          keyboard: true,
        }).addTo(layer);
        const clusterEl = clusterMarker.getElement();
        clusterEl?.setAttribute('aria-label', `Phóng to xem ${entry.count} nhà vườn`);
        clusterMarker.on('click', () => {
          map.setView([entry.lat, entry.lng], Math.min(16, map.getZoom() + 2));
        });
        continue;
      }

      const pin = entry.pin;
      const glyph = markerGlyph[pin.visit.state];
      const glowClass = pin.visit.state === 'open' ? styles.openGlow : '';
      const icon = L.divIcon({
        className: styles.markerHost,
        html: `<svg class="${styles.marker} ${styles[pin.visit.state]} ${glowClass}" viewBox="0 0 36 44" aria-hidden="true"><path d="M18 42C13 34 3 27.5 3 17.5C3 11.5 7 7 12.2 6.2C14 3.5 16.2 2.2 18 2.2C19.8 2.2 22 3.5 23.8 6.2C29 7 33 11.5 33 17.5C33 27.5 23 34 18 42Z"/><g class="${styles.glyph}">${glyph}</g></svg>`,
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
      directions.href = googleMapsDirectionsUrl(pin.lat, pin.lng);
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
      if (mapRef.current !== map) return;
      map.stop();
      layer.clearLayers();
      layer.remove();
    };
  }, [clustered, navigate, data.center.lat, data.center.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const local = new Map<string, L.Marker>();
    for (const landmark of landmarks) {
      const marker = L.marker([landmark.lat, landmark.lng], {
        icon: L.divIcon({
          className: `${styles.markerHost} landmark-marker`,
          html: landmarkSvg(landmark.kind),
          iconSize: [36, 36],
          iconAnchor: [18, 18],
          popupAnchor: [0, -18],
        }),
        keyboard: true,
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
      // Giữ liên kết openstreetmap.org trong landmarkPopup cho kiểm thử QT-BD-09
      void directionsUrl;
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
  }, [selected, items, popupRequest, clustered]);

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
