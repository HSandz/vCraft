import { lazy, Suspense } from 'react';
import type { RouteStopPoint } from './route-map-canvas';
import styles from './route-map.module.css';

const MapCanvas = lazy(() =>
  import('./route-map-canvas').then((m) => ({ default: m.ShipperRouteMapCanvas })),
);

export function ShipperRouteMap({ stops }: { stops: RouteStopPoint[] }) {
  if (!stops.length) return null;
  return (
    <section className={styles.wrap} aria-labelledby="shipper-route-map">
      <div className={styles.head}>
        <h2 id="shipper-route-map">Bản đồ tuyến lấy hoa</h2>
        <span className={styles.meta}>{stops.length} điểm có tọa độ vườn</span>
      </div>
      <Suspense fallback={<p role="status">Đang tải bản đồ tuyến giao…</p>}>
        <MapCanvas stops={stops} />
      </Suspense>
    </section>
  );
}
