import { lazy, Suspense } from 'react';
import type { RouteStopPoint } from './route-map-canvas';
import styles from './route-map.module.css';

const MapCanvas = lazy(() =>
  import('./route-map-canvas').then((m) => ({ default: m.ShipperRouteMapCanvas })),
);

export function ShipperRouteMap({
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
  if (!stops.length) return null;
  const selectedOrder = stops.find((stop) => stop.id === selectedId)?.order;
  return (
    <section className={styles.wrap} aria-labelledby="shipper-route-map">
      <div className={styles.head}>
        <h2 id="shipper-route-map">Bản đồ lấy hoa</h2>
        <span className={styles.meta}>
          {selectedOrder != null ? `Đang chọn điểm ${selectedOrder} · ` : ''}
          {stops.length} điểm có tọa độ vườn
        </span>
      </div>
      <Suspense fallback={<p role="status">Đang tải bản đồ lấy hoa…</p>}>
        <MapCanvas
          stops={stops}
          selectedId={selectedId}
          visible={visible}
          restoreFocusKey={restoreFocusKey}
          onSelectStop={onSelectStop}
          onOpenStop={onOpenStop}
        />
      </Suspense>
    </section>
  );
}
