import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { addBaseTiles } from '../../components/base-tiles';
import { useMinWidth } from '../../lib/media-query';
import { formatSlotLabel } from './run-sheet-model';
import { layoutRoutePins, ROUTE_PIN_SIZE, type RoutePinPlacement } from './route-pin-layout';
import styles from './route-map.module.css';

export interface RouteStopPoint {
  id: string;
  order: number;
  farmName: string;
  orderCode: string;
  timeSlot: string;
  status: string;
  lat: number;
  lng: number;
}

interface MarkerEntry {
  marker: L.Marker;
  stop: RouteStopPoint;
}

function pinClasses(stop: RouteStopPoint, selected: boolean): string {
  return [
    styles.pin,
    stop.status === 'delivered'
      ? styles.pinDone
      : stop.status === 'in_transit'
        ? styles.pinTransit
        : '',
    selected ? styles.pinSelected : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function fitAllStops(map: L.Map, stops: readonly RouteStopPoint[]) {
  if (!stops.length) return;
  if (stops.length === 1) {
    map.setView([stops[0]!.lat, stops[0]!.lng], 14);
    return;
  }
  const coords: L.LatLngExpression[] = stops.map((stop) => [stop.lat, stop.lng]);
  map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 15 });
}

function applyPinPlacement(marker: L.Marker, placement: RoutePinPlacement) {
  const el = marker.getElement();
  if (el) {
    el.style.left = placement.dx ? `${placement.dx}px` : '';
    el.style.top = placement.dy ? `${placement.dy}px` : '';
    if (placement.stemLength > 0) {
      el.dataset.shifted = 'true';
      el.style.setProperty('--stem-len', `${placement.stemLength}px`);
      el.style.setProperty('--stem-angle', `${placement.stemAngleDeg}deg`);
    } else {
      delete el.dataset.shifted;
      el.style.removeProperty('--stem-len');
      el.style.removeProperty('--stem-angle');
    }
  }
  const popup = marker.getPopup();
  if (popup) {
    popup.options.offset = L.point(placement.dx, placement.dy);
    if (marker.isPopupOpen()) popup.update();
  }
}

function spreadRouteMarkers(map: L.Map, markers: Map<string, MarkerEntry>, pinSize: number) {
  if (!markers.size) return;
  const zoom = map.getZoom();
  const projected = Array.from(markers.values(), ({ marker, stop }) => {
    const pt = map.project(marker.getLatLng(), zoom);
    return { id: stop.id, x: pt.x, y: pt.y };
  });
  const placements = layoutRoutePins(projected, {
    pinSize,
    gap: pinSize < ROUTE_PIN_SIZE ? 3 : 4,
  });
  for (const [id, entry] of markers) {
    const placement = placements.get(id) ?? { dx: 0, dy: 0, stemLength: 0, stemAngleDeg: 0 };
    applyPinPlacement(entry.marker, placement);
  }
}

export function ShipperRouteMapCanvas({
  stops,
  selectedId = null,
  visible = true,
  restoreFocusKey = 0,
  onSelectStop,
  onOpenStop,
}: {
  stops: RouteStopPoint[];
  selectedId?: string | null;
  visible?: boolean;
  restoreFocusKey?: number;
  onSelectStop?: (stopId: string) => void;
  onOpenStop?: (stopId: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, MarkerEntry>>(new Map());
  const pinSize = useMinWidth(360) ? ROUTE_PIN_SIZE : 28;
  const fittedRef = useRef(false);
  const prevVisibleRef = useRef(visible);
  const prevRestoreKeyRef = useRef(restoreFocusKey);
  const selectedIdRef = useRef(selectedId);
  const onSelectRef = useRef(onSelectStop);
  const onOpenRef = useRef(onOpenStop);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    onSelectRef.current = onSelectStop;
    onOpenRef.current = onOpenStop;
  }, [selectedId, onSelectStop, onOpenStop]);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      fadeAnimation: false,
      zoomAnimation: false,
      zoomSnap: 0.25,
    }).setView([21.07, 105.74], 14);
    map.zoomControl.setPosition('bottomright');
    addBaseTiles(map, setTileError);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;
    const markerMap = markersRef.current;
    return () => {
      markerMap.clear();
      layerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    markersRef.current.clear();
    fittedRef.current = false;
    if (!stops.length) return;

    const coords: L.LatLngExpression[] = stops.map((stop) => [stop.lat, stop.lng]);
    if (coords.length > 1) {
      L.polyline(coords, { color: '#221a38', weight: 3, dashArray: '6 4' }).addTo(layer);
    }

    for (const stop of stops) {
      const isSelected = stop.id === selectedIdRef.current;
      const numberNode = document.createElement('span');
      numberNode.className = styles.pinBadge ?? '';
      numberNode.textContent = String(stop.order);

      const popupNode = document.createElement('div');
      popupNode.className = styles.popup ?? '';

      const titleNode = document.createElement('strong');
      titleNode.className = styles.popupTitle ?? '';
      titleNode.textContent = `#${stop.order} · ${stop.farmName}`;

      const metaNode = document.createElement('p');
      metaNode.className = styles.popupMeta ?? '';
      metaNode.textContent = `${stop.orderCode} · ${formatSlotLabel(stop.timeSlot)}`;

      popupNode.append(titleNode, metaNode);

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = styles.popupAction ?? '';
      openBtn.textContent = `Mở điểm ${stop.order}`;
      openBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        onSelectRef.current?.(stop.id);
        onOpenRef.current?.(stop.id);
      });
      popupNode.append(openBtn);

      const pinAnchor = pinSize / 2;
      const marker = L.marker([stop.lat, stop.lng], {
        icon: L.divIcon({
          className: pinClasses(stop, isSelected),
          html: numberNode,
          iconSize: [pinSize, pinSize],
          iconAnchor: [pinAnchor, pinAnchor],
          popupAnchor: [0, -(pinAnchor + 1)],
        }),
        title: `Điểm ${stop.order}: ${stop.farmName}`,
        alt: `Điểm ${stop.order}: ${stop.farmName}`,
        keyboard: true,
        zIndexOffset: isSelected ? 500 : 0,
      })
        .bindPopup(popupNode, {
          autoPanPaddingTopLeft: [16, 16],
          autoPanPaddingBottomRight: [16, 48],
        })
        .addTo(layer);

      const el = marker.getElement();
      if (el) {
        const stemNode = document.createElement('span');
        stemNode.className = styles.pinStem ?? '';
        stemNode.setAttribute('aria-hidden', 'true');
        el.prepend(stemNode);
        el.setAttribute('aria-label', `Điểm ${stop.order}: ${stop.farmName}`);
        if (isSelected) el.setAttribute('aria-current', 'true');
      }

      marker.on('click', () => {
        onSelectRef.current?.(stop.id);
      });
      el?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        onSelectRef.current?.(stop.id);
        marker.openPopup();
      });

      markersRef.current.set(stop.id, { marker, stop });
    }

    if ((container.current?.clientWidth ?? 0) > 0) {
      fitAllStops(map, stops);
      fittedRef.current = true;
    }
    const updatePins = () => spreadRouteMarkers(map, markersRef.current, pinSize);
    updatePins();
    map.on('zoomend', updatePins);
    return () => {
      map.off('zoomend', updatePins);
    };
  }, [stops, pinSize]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let openPopupOnOther = false;
    for (const [id, entry] of markersRef.current) {
      const isSelected = id === selectedId;
      const el = entry.marker.getElement();
      if (el) {
        if (styles.pin) el.classList.add(styles.pin);
        if (styles.pinDone) el.classList.toggle(styles.pinDone, entry.stop.status === 'delivered');
        if (styles.pinTransit) {
          el.classList.toggle(styles.pinTransit, entry.stop.status === 'in_transit');
        }
        if (styles.pinSelected) el.classList.toggle(styles.pinSelected, isSelected);
        if (isSelected) el.setAttribute('aria-current', 'true');
        else el.removeAttribute('aria-current');
      }
      entry.marker.setZIndexOffset(isSelected ? 500 : 0);
      if (!isSelected && entry.marker.isPopupOpen()) {
        openPopupOnOther = true;
        entry.marker.closePopup();
      }
    }
    if (selectedId && openPopupOnOther) {
      markersRef.current.get(selectedId)?.marker.openPopup();
    }
  }, [selectedId, stops]);

  useEffect(() => {
    const map = mapRef.current;
    const becameVisible = !prevVisibleRef.current && visible;
    const restoreRequested = restoreFocusKey !== prevRestoreKeyRef.current && restoreFocusKey > 0;
    prevVisibleRef.current = visible;
    prevRestoreKeyRef.current = restoreFocusKey;
    if (!map || !visible) return;

    const frame = requestAnimationFrame(() => {
      map.invalidateSize();
      if (!fittedRef.current && stops.length > 0 && (container.current?.clientWidth ?? 0) > 0) {
        fitAllStops(map, stops);
        fittedRef.current = true;
      }
      spreadRouteMarkers(map, markersRef.current, pinSize);
      if (!selectedId) return;
      const entry = markersRef.current.get(selectedId);
      if (!entry) return;
      if (becameVisible || restoreRequested) {
        entry.marker.openPopup();
      }
      if (restoreRequested) {
        entry.marker.getElement()?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, selectedId, restoreFocusKey, stops, pinSize]);

  return (
    <div className={styles.mapBox}>
      <div
        ref={container}
        className={styles.canvas}
        role="region"
        aria-label="Bản đồ lấy hoa tại vườn"
      />
      {tileError && (
        <p className={styles.tileError}>
          Không tải được nền bản đồ ngoài; bạn vẫn bấm “Chỉ đường” trên từng điểm để mở Google Maps.
        </p>
      )}
    </div>
  );
}
