import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { addBaseTiles } from '../../components/base-tiles';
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

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function ShipperRouteMapCanvas({ stops }: { stops: RouteStopPoint[] }) {
  const container = useRef<HTMLDivElement>(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current || stops.length === 0) return;
    const first = stops[0]!;
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      fadeAnimation: false,
      zoomAnimation: false,
    }).setView([first.lat, first.lng], 14);
    map.zoomControl.setPosition('bottomright');
    addBaseTiles(map, setTileError);

    const coords: L.LatLngExpression[] = stops.map((s) => [s.lat, s.lng]);
    if (coords.length > 1) {
      L.polyline(coords, { color: '#221a38', weight: 3, dashArray: '6 4' }).addTo(map);
    }
    for (const stop of stops) {
      const done = stop.status === 'delivered';
      L.marker([stop.lat, stop.lng], {
        icon: L.divIcon({
          className: `${styles.pin} ${done ? styles.pinDone : ''}`,
          html: String(stop.order),
          iconSize: [32, 32],
        }),
        title: `Điểm ${stop.order}: ${stop.farmName}`,
      })
        .bindPopup(
          `<strong>#${stop.order} · ${escapeHtml(stop.farmName)}</strong><br/>${escapeHtml(stop.orderCode)} · ${escapeHtml(stop.timeSlot)}`,
        )
        .addTo(map);
    }
    if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [24, 24], maxZoom: 15 });
    }
    return () => {
      map.remove();
    };
  }, [stops]);

  return (
    <div className={styles.mapBox}>
      <div
        ref={container}
        className={styles.canvas}
        role="region"
        aria-label="Bản đồ tuyến nhận hoa tại vườn"
      />
      {tileError && (
        <p className={styles.tileError}>
          Không tải được nền bản đồ ngoài; bạn vẫn bấm “Chỉ đường” trên từng điểm để mở Google Maps.
        </p>
      )}
    </div>
  );
}
