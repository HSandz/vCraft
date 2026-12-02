import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Landmark, Pin } from '../village-map/api';
import styles from './bql-village-map.module.css';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function BqlVillageMapCanvas({
  center,
  pins,
  landmarks,
}: {
  center: { lat: number; lng: number };
  pins: Pin[];
  landmarks: Landmark[];
}) {
  const container = useRef<HTMLDivElement>(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      fadeAnimation: false,
      zoomAnimation: false,
    }).setView([center.lat, center.lng], 14);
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

    const points: L.LatLngExpression[] = [];
    for (const pin of pins) {
      points.push([pin.lat, pin.lng]);
      L.circleMarker([pin.lat, pin.lng], {
        radius: 7,
        color: '#221a38',
        weight: 2,
        fillColor: pin.visit.state === 'open' ? '#2c6b45' : '#4a3d72',
        fillOpacity: 0.9,
      })
        .bindPopup(
          `<strong>${escapeHtml(pin.name)}</strong><br/>${escapeHtml(pin.visit.label)}<br/><a href="/nha-vuon/${encodeURIComponent(pin.slug)}">Mở hồ sơ</a>`,
        )
        .addTo(map);
    }
    for (const lm of landmarks) {
      points.push([lm.lat, lm.lng]);
      L.circleMarker([lm.lat, lm.lng], {
        radius: 6,
        color: '#7a2515',
        weight: 2,
        fillColor: '#f1ca78',
        fillOpacity: 0.95,
      })
        .bindPopup(`<strong>${escapeHtml(lm.name)}</strong><br/>${escapeHtml(lm.kindLabel)}`)
        .addTo(map);
    }
    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 15 });
    }
    return () => {
      map.remove();
    };
  }, [center.lat, center.lng, pins, landmarks]);

  return (
    <div className={styles.mapWrap}>
      <div
        ref={container}
        className={styles.canvas}
        role="region"
        aria-label="Bản đồ tổng quan làng hoa Tây Tựu"
      />
      {tileError && (
        <p className={styles.tileError}>
          Không tải được nền bản đồ ngoài; vị trí ghim vườn vẫn được giữ nguyên.
        </p>
      )}
    </div>
  );
}
