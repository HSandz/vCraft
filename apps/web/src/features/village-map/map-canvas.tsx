import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { addBaseTiles } from '../../components/base-tiles';
import { markerGlyph } from '../../components/design';
import { Button } from '../../components/ui';
import { type Pin, type Landmark, type MapData } from './api';
import { clusterPins } from './cluster';
import { landmarkPopup, landmarkSvg } from './landmarks';
import { separatePins, type PinBox } from './pin-spread';
import styles from './map.module.css';
import canvasStyles from './map-canvas.module.css';

const reducedMotion = '(prefers-reduced-motion: reduce)';
const compactBreakpoint = 500;
const stemMinShift = 4;

function pinMetrics(compact: boolean) {
  return compact
    ? {
        farm: { width: 28, height: 34, anchorX: 14, anchorY: 34 },
        landmark: { width: 26, height: 26, anchorX: 13, anchorY: 13 },
      }
    : {
        farm: { width: 36, height: 44, anchorX: 18, anchorY: 44 },
        landmark: { width: 32, height: 32, anchorX: 16, anchorY: 16 },
      };
}

function applyMarkerOffset(
  element: HTMLElement | undefined,
  dx: number,
  dy: number,
  anchorX: number,
  anchorY: number,
) {
  if (!element) return;
  element.style.left = dx ? `${dx}px` : '';
  element.style.top = dy ? `${dy}px` : '';
  const dist = Math.hypot(dx, dy);
  if (dist >= stemMinShift) {
    const angle = (Math.atan2(-dy, -dx) * 180) / Math.PI;
    element.dataset.shifted = 'true';
    element.style.setProperty('--anchor-x', `${anchorX}px`);
    element.style.setProperty('--anchor-y', `${anchorY}px`);
    element.style.setProperty('--stem-len', `${Math.round(dist * 10) / 10}px`);
    element.style.setProperty('--stem-angle', `${Math.round(angle * 10) / 10}deg`);
  } else {
    delete element.dataset.shifted;
    element.style.removeProperty('--stem-len');
    element.style.removeProperty('--stem-angle');
  }
}

function mapMotion(keyboard: boolean) {
  return { animate: !keyboard && !matchMedia(reducedMotion).matches, duration: 0.25 };
}

function pinNameTooltipContent(name: string): HTMLSpanElement {
  const label = document.createElement('span');
  label.textContent = name;
  return label;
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
  focusMarkerRef,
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
  focusMarkerRef?: RefObject<((kind: 'pin' | 'landmark', id: string) => void) | null>;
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
  const [compactPins, setCompactPins] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < compactBreakpoint,
  );
  const [settledPreviewId, setSettledPreviewId] = useState<string | null>(null);
  const [tileError, setTileError] = useState(false);
  const [hoveredLandmark, setHoveredLandmark] = useState<string | null>(null);
  const [focusedLandmark, setFocusedLandmark] = useState<string | null>(null);
  const landmarkLabel = landmarks.find(({ id }) => id === (hoveredLandmark ?? focusedLandmark));
  const landmarkMarkers = useRef<Map<string, L.Marker>>(new Map());
  const selectedTooltipRef = useRef<L.Tooltip | null>(null);
  const metrics = useMemo(() => pinMetrics(compactPins), [compactPins]);

  const actions = useRef({ onClose, onSelect, onSelectLandmark });
  useEffect(() => {
    actions.current = { onClose, onSelect, onSelectLandmark };
  }, [onClose, onSelect, onSelectLandmark]);

  useEffect(() => {
    if (!focusMarkerRef) return;
    focusMarkerRef.current = (kind, id) => {
      const marker = kind === 'pin' ? markers.current.get(id) : landmarkMarkers.current.get(id);
      marker?.getElement()?.focus({ preventScroll: true });
    };
    return () => {
      focusMarkerRef.current = null;
    };
  }, [focusMarkerRef]);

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
          className: `${styles.clusterHost} ${canvasStyles.markerFocus}`,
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
        className: `${styles.markerHost} ${canvasStyles.markerFocus}`,
        html: `<span class="${canvasStyles.pinStem}" aria-hidden="true"></span><svg class="${styles.marker} ${styles[pin.visit.state]} ${glowClass}" viewBox="0 0 36 44" aria-hidden="true"><path d="M18 42C13 34 3 27.5 3 17.5C3 11.5 7 7 12.2 6.2C14 3.5 16.2 2.2 18 2.2C19.8 2.2 22 3.5 23.8 6.2C29 7 33 11.5 33 17.5C33 27.5 23 34 18 42Z"/><g class="${styles.glyph}">${glyph}</g></svg>`,
        iconSize: [metrics.farm.width, metrics.farm.height],
        iconAnchor: [metrics.farm.anchorX, metrics.farm.anchorY],
        popupAnchor: [0, -(metrics.farm.height - 6)],
      });
      const marker = L.marker([pin.lat, pin.lng], {
        icon,
        title: `${pin.name}: ${pin.visit.label}`,
        alt: `${pin.name}: ${pin.visit.label}`,
        keyboard: true,
      }).addTo(layer);
      const markerElement = marker.getElement();
      markerElement?.setAttribute('aria-label', `${pin.name}: ${pin.visit.label}`);
      markerElement?.setAttribute('aria-pressed', 'false');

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
  }, [clustered, onHover, data.center.lat, data.center.lng, metrics]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const local = new Map<string, L.Marker>();
    for (const landmark of landmarks) {
      const marker = L.marker([landmark.lat, landmark.lng], {
        icon: L.divIcon({
          className: `${styles.markerHost} ${canvasStyles.markerFocus} landmark-marker`,
          html: `<span class="${canvasStyles.pinStem}" aria-hidden="true"></span>${landmarkSvg(landmark.kind)}`,
          iconSize: [metrics.landmark.width, metrics.landmark.height],
          iconAnchor: [metrics.landmark.anchorX, metrics.landmark.anchorY],
          popupAnchor: [0, -(metrics.landmark.anchorY + 2)],
        }),
        keyboard: true,
        zIndexOffset: 1000,
      }).addTo(layer);
      const element = marker.getElement();
      element?.setAttribute('aria-label', `${landmark.name}: ${landmark.kindLabel}`);
      element?.setAttribute('aria-pressed', 'false');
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
  }, [landmarks, data.center.lat, data.center.lng, metrics]);

  useEffect(() => {
    for (const [slug, marker] of markers.current) {
      const el = marker.getElement();
      if (!el) continue;
      const isSelected = slug === selected;
      el.dataset.active = String(slug === hover);
      el.dataset.selected = String(isSelected);
      el.setAttribute('aria-pressed', String(isSelected));
      marker.setZIndexOffset(isSelected ? 3000 : slug === hover ? 2000 : 0);
    }
    for (const [id, marker] of landmarkMarkers.current) {
      const el = marker.getElement();
      if (!el) continue;
      const isSelected = id === selectedLandmark;
      el.dataset.selected = String(isSelected);
      el.setAttribute('aria-pressed', String(isSelected));
    }
  }, [selected, selectedLandmark, hover, clustered]);

  // Chỉ xem trước khi con trỏ dừng trên một hàng. Giữ nguyên URL và tiêu điểm.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !previewPoint || selected) return;
    const timer = window.setTimeout(() => {
      if (keyboard.current || !map.getContainer().clientHeight) return;
      const { lat, lng } = previewPoint;
      setSettledPreviewId('slug' in previewPoint ? previewPoint.slug : previewPoint.id);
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
    const prevSelection = previousSelection.current;
    const selection = selected ?? selectedLandmark;
    const changed = prevSelection !== undefined && prevSelection !== selection;
    previousSelection.current = selection;
    const pin = items.find((item) => item.slug === selected);
    const landmark = landmarks.find((item) => item.id === selectedLandmark);
    map.closePopup();
    if (selectedTooltipRef.current) {
      map.removeLayer(selectedTooltipRef.current);
      selectedTooltipRef.current = null;
    }
    // Khi đóng chi tiết, nếu tiêu điểm rơi ra khỏi điều khiển (ví dụ ghim cũ vừa kết xuất lại), trả về đúng ghim đó.
    if (changed && prevSelection && !selection) {
      const restoreMarker =
        markers.current.get(prevSelection) ?? landmarkMarkers.current.get(prevSelection);
      if (restoreMarker) {
        requestAnimationFrame(() => {
          const active = document.activeElement;
          if (!active || active === document.body || active === map.getContainer()) {
            restoreMarker.getElement()?.focus({ preventScroll: true });
          }
        });
      }
    }
    const points =
      filtered && items.length
        ? items
        : items.length || landmarks.length
          ? [...items, ...landmarks]
          : [data.center];
    // PUB-04: vườn đã có bảng chi tiết riêng làm nơi thao tác nên bản đồ chỉ gắn nhãn tên gọn trên ghim,
    // không mở thêm popup lặp thông tin hay cướp tiêu điểm; điểm chung vẫn giữ popup riêng.
    const showOverlay = () => {
      if (!marker) return;
      if (pin) {
        const tooltip = L.tooltip({
          permanent: true,
          direction: 'top',
          offset: [0, -metrics.farm.height],
          className: canvasStyles.selectedPinTip,
          interactive: false,
        })
          .setLatLng(marker.getLatLng())
          .setContent(pinNameTooltipContent(pin.name))
          .addTo(map);
        selectedTooltipRef.current = tooltip;
        return;
      }
      if (!landmark) return;
      const content = landmarkPopup(landmark);
      const popup = L.popup(
        {
          minWidth: 50,
          maxWidth: 220,
          closeButton: true,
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
      if (changed) {
        content.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
      }
    };

    let width = 0;
    let height = 0;
    const fit = (animate: boolean) => {
      const container = map.getContainer();
      if (width === container.clientWidth && height === container.clientHeight) return;
      width = container.clientWidth;
      height = container.clientHeight;
      if (!width || !height) return;
      map.off('moveend', showOverlay);
      map.invalidateSize({ animate: false });
      const motion = animate ? mapMotion(keyboard.current) : { animate: false };
      if (marker) {
        const zoom = Math.max(16, map.getZoom());
        const offset = pin
          ? Math.min(28, Math.round(height * 0.06))
          : Math.min(86, Math.round(height * 0.18));
        const center = map.unproject(
          map.project(marker.getLatLng(), zoom).subtract([0, offset]),
          zoom,
        );
        if (motion.animate) map.once('moveend', showOverlay);
        map.flyTo(center, zoom, motion);
        if (!motion.animate) showOverlay();
      } else {
        map.flyToBounds(
          points.map((p) => [p.lat, p.lng] as L.LatLngTuple),
          { paddingTopLeft: [40, 104], paddingBottomRight: [56, 70], maxZoom: 16, ...motion },
        );
      }
    };
    fit(changed);
    const observer = new ResizeObserver(() => {
      const nextWidth = map.getContainer().clientWidth;
      if (nextWidth) setCompactPins(nextWidth < compactBreakpoint);
      fit(false);
    });
    observer.observe(map.getContainer());
    return () => {
      map.off('moveend', showOverlay);
      if (selectedTooltipRef.current && mapRef.current === map) {
        map.removeLayer(selectedTooltipRef.current);
        selectedTooltipRef.current = null;
      }
      observer.disconnect();
    };
  }, [selected, selectedLandmark, items, landmarks, data.center, filtered, metrics]);

  // Tách nhẹ phần hiển thị của các ghim đang đụng nhau theo mức zoom hiện tại (không đổi tọa độ thật,
  // không tính lại khi kéo bản đồ hoặc rê trực tiếp lên ghim).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const previewKey = previewPoint
      ? 'slug' in previewPoint
        ? previewPoint.slug
        : previewPoint.id
      : null;
    const activePreviewId =
      !selected && previewKey && settledPreviewId === previewKey ? settledPreviewId : null;
    const pinnedId = selected ?? selectedLandmark ?? activePreviewId;
    const applySpread = () => {
      const currentZoom = map.getZoom();
      const boxes: PinBox[] = [];
      for (const [slug, marker] of markers.current) {
        const point = map.project(marker.getLatLng(), currentZoom);
        boxes.push({
          id: `pin:${slug}`,
          x: point.x,
          y: point.y,
          width: metrics.farm.width,
          height: metrics.farm.height,
          anchorX: metrics.farm.anchorX,
          anchorY: metrics.farm.anchorY,
          pinned: pinnedId === slug,
        });
      }
      for (const [id, marker] of landmarkMarkers.current) {
        const point = map.project(marker.getLatLng(), currentZoom);
        boxes.push({
          id: `landmark:${id}`,
          x: point.x,
          y: point.y,
          width: metrics.landmark.width,
          height: metrics.landmark.height,
          anchorX: metrics.landmark.anchorX,
          anchorY: metrics.landmark.anchorY,
          pinned: pinnedId === id,
        });
      }
      const offsets = separatePins(boxes, {
        gap: 2,
        maxShift: compactPins ? 38 : 32,
      });
      for (const [slug, marker] of markers.current) {
        const offset = offsets.get(`pin:${slug}`) ?? { dx: 0, dy: 0 };
        applyMarkerOffset(
          marker.getElement(),
          offset.dx,
          offset.dy,
          metrics.farm.anchorX,
          metrics.farm.anchorY,
        );
      }
      for (const [id, marker] of landmarkMarkers.current) {
        const offset = offsets.get(`landmark:${id}`) ?? { dx: 0, dy: 0 };
        applyMarkerOffset(
          marker.getElement(),
          offset.dx,
          offset.dy,
          metrics.landmark.anchorX,
          metrics.landmark.anchorY,
        );
      }
    };
    applySpread();
    map.on('zoomend', applySpread);
    return () => {
      map.off('zoomend', applySpread);
    };
  }, [
    clustered,
    landmarks,
    selected,
    selectedLandmark,
    previewPoint,
    settledPreviewId,
    zoom,
    metrics,
    compactPins,
  ]);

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
