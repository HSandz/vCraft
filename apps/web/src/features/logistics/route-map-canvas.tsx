import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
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
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    const failed = new Set<HTMLElement>();
    tiles.on('tileerror', (event: L.TileErrorEvent) => {
      failed.add(event.tile);
      setTileError(true);
    });
    tiles.on('tileload', (event: L.TileEvent) => {
      if (failed.delete(event.tile)) setTileError(failed.size > 0);
    });
    tiles.addTo(map);

    const coords: L.LatLngExpression[] = stops.map((s) => [s.lat, s.lng]);
    if (coords.length > 1) {
      L.polyline(coords, { color: '#221a38', weight: 3, dashArray: '6 4' }).addTo(map);
    }
    for (const stop of stops) {
      const done = stop.status === 'delivered';
      L.circleMarker([stop.lat, stop.lng], {
        radius: 9,
        color: '#221a38',
        weight: 2,
        fillColor: done ? '#2c6b45' : '#f1ca78',
        fillOpacity: 0.95,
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
