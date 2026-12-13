import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { addBaseTiles } from '../../components/base-tiles';
import { markerGlyph } from '../../components/design';
import { Button } from '../../components/ui';
import { type Pin, type Landmark, type MapData } from './api';
import { clusterPins } from './cluster';
import { landmarkPopup, landmarkSvg } from './landmarks';
import styles from './map.module.css';

const reducedMotion = '(prefers-reduced-motion: reduce)';

function mapMotion(keyboard: boolean) {
  return { animate: !keyboard && !matchMedia(reducedMotion).matches, duration: 0.25 };
}

function preview(pin: Pin, navigate: (path: string) => void) {
  const root = document.createElement('div');
  root.className = styles.preview;
  if (pin.avatar) {
    const image = document.createElement('img');
    image.src = pin.avatar.thumb;
    image.alt = '';
    image.loading = 'lazy';
    root.append(image);
  }
  const body = document.createElement('div');
  const link = document.createElement('a');
  link.href = '/nha-vuon/' + pin.slug;
  link.textContent = pin.name;
  link.onclick = (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    navigate(link.pathname);
  };
  body.append(link);
  for (const value of [
    pin.mainCategory,
    pin.visit.label,
    pin.visit.state !== 'paused' && pin.visit.todayHours,
  ]) {
    if (!value) continue;
    const line = document.createElement('span');
    line.textContent = value;
    body.append(line);
  }
  root.append(body);
  return root;
}
export function MapCanvas({
  data,
  previewPoint,
  items,
  landmarks,
  selectedLandmark,
  selected,
  onSelect,
  onSelectLandmark,
  hover,
  filtered,
  onHover,
  onClose,
  onShowList,
}: {
  data: MapData;
  previewPoint: Pin | Landmark | null;
  items: Pin[];
  landmarks: Landmark[];
  selectedLandmark: string | null;
  selected: string | null;
  onSelect: (slug: string) => void;
  onSelectLandmark: (id: string) => void;
  hover: string | null;
  filtered: boolean;
  onHover: (slug: string | null) => void;
  onClose: () => void;
  onShowList: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const keyboard = useRef(false);
  const previousSelection = useRef<string | null | undefined>(undefined);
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

  const actions = useRef({ onClose, onSelect, onSelectLandmark, navigate });
  useEffect(() => {
    actions.current = { onClose, onSelect, onSelectLandmark, navigate };
  }, [onClose, onSelect, onSelectLandmark, navigate]);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      scrollWheelZoom: true,
      wheelPxPerZoomLevel: 120,
      closePopupOnClick: false,
      zoomSnap: 0.25,
      fadeAnimation: false,
      zoomAnimation: !matchMedia(reducedMotion).matches,
    }).setView([data.center.lat, data.center.lng], 15);
    mapRef.current = map;
    const trackInput = (event: Event) => {
      const isKeyboard = event.type === 'keydown';
      if (keyboard.current === isKeyboard) return;
      keyboard.current = isKeyboard;
      map.getContainer().dataset.keyboard = String(isKeyboard);
    };
    const inputs = ['keydown', 'pointerdown', 'pointerover', 'wheel'];
    for (const type of inputs) document.addEventListener(type, trackInput, true);
    map.zoomControl.setPosition('bottomright');

    const onZoomEnd = () => setZoom(map.getZoom());
    map.on('zoomend', onZoomEnd);

    map.on('click', () => {
      if (previousSelection.current) actions.current.onClose();
    });
    return () => {
      for (const type of inputs) document.removeEventListener(type, trackInput, true);
      map.off('zoomend', onZoomEnd);
      tilesRef.current?.off();
      map.stop();
      map.remove();
      mapRef.current = null;
    };
  }, [data.center.lat, data.center.lng]);

  const clusterZoom = selected || selectedLandmark || zoom >= 14 ? 14 : Math.floor(zoom);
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
          map.flyTo(
            [entry.lat, entry.lng],
            Math.min(16, map.getZoom() + 2),
            mapMotion(keyboard.current),
          );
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

      markerElement?.addEventListener('mouseenter', () => onHover(pin.slug));
      markerElement?.addEventListener('mouseleave', () => onHover(null));
      markerElement?.addEventListener('focus', () => onHover(pin.slug));
      markerElement?.addEventListener('blur', () => onHover(null));
      markerElement?.addEventListener('keydown', (event) => {
        if (!['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (previousSelection.current === pin.slug) actions.current.onClose();
        else actions.current.onSelect(pin.slug);
      });
      marker.on('click', () => {
        if (previousSelection.current === pin.slug) actions.current.onClose();
        else actions.current.onSelect(pin.slug);
      });
      localMarkers.set(pin.slug, marker);
    }

    markers.current = localMarkers;
    return () => {
      markers.current.clear();
      if (mapRef.current !== map) return;
      layer.clearLayers();
      layer.remove();
    };
  }, [clustered, onHover, data.center.lat, data.center.lng]);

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
          iconSize: [32, 32],
          iconAnchor: [16, 16],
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
      marker.on('click', () => {
        if (previousSelection.current === landmark.id) actions.current.onClose();
        else actions.current.onSelectLandmark(landmark.id);
      });
      element?.addEventListener('keydown', (event) => {
        if (!['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (previousSelection.current === landmark.id) actions.current.onClose();
        else actions.current.onSelectLandmark(landmark.id);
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
    for (const [slug, marker] of markers.current) {
      const el = marker.getElement();
      if (!el) continue;
      el.dataset.active = String(slug === hover);
      el.dataset.selected = String(slug === selected);
      marker.setZIndexOffset(slug === selected ? 3000 : slug === hover ? 2000 : 0);
    }
  }, [selected, hover, clustered]);

  // Chỉ xem trước khi con trỏ dừng trên một hàng. Giữ nguyên URL và tiêu điểm.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !previewPoint || selected) return;
    const timer = window.setTimeout(() => {
      if (keyboard.current || !map.getContainer().clientHeight) return;
      const { lat, lng } = previewPoint;
      map.flyTo([lat, lng], Math.max(16, map.getZoom()), mapMotion(false));
    }, 160);
    return () => window.clearTimeout(timer);
  }, [previewPoint, selected]);

  // Khung bản đồ thay đổi khi thu cột, kéo ngăn hoặc quay điện thoại.
  // Đo khung thật sau khi đổi bố cục, trước khi nạp nền hay đặt popup.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const marker = selected
      ? markers.current.get(selected)
      : selectedLandmark
        ? landmarkMarkers.current.get(selectedLandmark)
        : null;
    const selection = selected ?? selectedLandmark;
    const changed =
      previousSelection.current !== undefined && previousSelection.current !== selection;
    previousSelection.current = selection;
    const pin = items.find((item) => item.slug === selected);
    const landmark = landmarks.find((item) => item.id === selectedLandmark);
    map.closePopup();
    const points =
      filtered && items.length
        ? items
        : items.length || landmarks.length
          ? [...items, ...landmarks]
          : [data.center];
    // Chỉ mở thẻ khi đến đích để autoPan không ngắt chuyển động của bản đồ.
    const showPopup = () => {
      if (!marker) return;
      const content = pin
        ? preview(pin, (path) => actions.current.navigate(path))
        : landmark
          ? landmarkPopup(landmark)
          : null;
      if (!content) return;
      const popup = L.popup(
        {
          minWidth: pin ? 230 : 50,
          maxWidth: pin ? 240 : 220,
          closeButton: !pin,
          closeOnEscapeKey: false,
          autoPanPaddingTopLeft: [8, 60],
          autoPanPaddingBottomRight: [8, 32],
        },
        marker,
      )
        .setLatLng(marker.getLatLng())
        .setContent(content)
        .openOn(map);
      const close = popup.getElement()?.querySelector('.leaflet-popup-close-button');
      close?.setAttribute('aria-label', 'Đóng chi tiết điểm chung');
      close?.addEventListener('click', () => actions.current.onClose(), { once: true });
      content.querySelector('a')?.focus({ preventScroll: true });
    };

    let width = 0;
    let height = 0;
    const fit = (animate: boolean) => {
      const container = map.getContainer();
      if (width === container.clientWidth && height === container.clientHeight) return;
      width = container.clientWidth;
      height = container.clientHeight;
      if (!width || !height) return;
      map.off('moveend', showPopup);
      map.invalidateSize({ animate: false });
      const motion = animate ? mapMotion(keyboard.current) : { animate: false };
      if (marker) {
        const zoom = Math.max(16, map.getZoom());
        const offset = Math.min(86, Math.round(height * 0.18));
        const center = map.unproject(
          map.project(marker.getLatLng(), zoom).subtract([0, offset]),
          zoom,
        );
        if (motion.animate) map.once('moveend', showPopup);
        map.flyTo(center, zoom, motion);
        if (!motion.animate) showPopup();
      } else {
        map.flyToBounds(
          points.map((p) => [p.lat, p.lng] as L.LatLngTuple),
          { paddingTopLeft: [40, 104], paddingBottomRight: [56, 70], maxZoom: 16, ...motion },
        );
      }
    };
    fit(changed);
    const observer = new ResizeObserver(() => fit(false));
    observer.observe(map.getContainer());
    return () => {
      map.off('moveend', showPopup);
      observer.disconnect();
    };
  }, [selected, selectedLandmark, items, landmarks, data.center, filtered]);

  useEffect(() => {
    if (mapRef.current) tilesRef.current = addBaseTiles(mapRef.current, setTileError);
  }, [data.center.lat, data.center.lng]);

  return (
    <>
      {tileError && (
        <div className={styles.tileError} role="alert">
          <p>
            Chưa tải được nền bản đồ.<span> Bạn vẫn có thể chọn vườn trong danh sách.</span>
          </p>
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
