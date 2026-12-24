import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ActionLink } from '../../components/ui';
import { getLandmarks, getPins } from '../village-map/api';
import workspaceStyles from './workspace.module.css';
import styles from './bql-village-map.module.css';

const MapCanvas = lazy(() =>
  import('./bql-village-map-canvas').then((m) => ({ default: m.BqlVillageMapCanvas })),
);

const FALLBACK_CENTER = { lat: 21.07, lng: 105.73 };

/** Bản đồ làng ở cột phải trang Điểm chung. */
export function BqlVillageMap() {
  return (
    <section
      className={`${workspaceStyles.panel} ${workspaceStyles.mapPanel}`}
      aria-labelledby="bql-village-map"
    >
      <h2 id="bql-village-map">Bản đồ làng hoa Tây Tựu</h2>
      <VillageMapContent />
    </section>
  );
}

function VillageMapContent() {
  const pins = useQuery({
    queryKey: ['bql-map-pins'],
    queryFn: ({ signal }) => getPins('', signal),
    staleTime: 60_000,
  });
  const landmarks = useQuery({
    queryKey: ['bql-map-landmarks'],
    queryFn: ({ signal }) => getLandmarks(signal),
    staleTime: 60_000,
  });

  const pinItems = pins.data?.items ?? [];
  const landmarkItems = landmarks.data?.items ?? [];
  const openCount = pinItems.filter((p) => p.visit.state === 'open').length;

  return (
    <div>
      <div className={styles.summary}>
        <p className={styles.counts}>
          {pinItems.length} nhà vườn, {openCount} đang đón khách, {landmarkItems.length} điểm chung
        </p>
        <ActionLink to="/ban-do" tone="secondary">
          Mở bản đồ đầy đủ
        </ActionLink>
      </div>
      <Suspense fallback={<p role="status">Đang tải bản đồ làng hoa…</p>}>
        <MapCanvas
          center={pins.data?.center ?? FALLBACK_CENTER}
          pins={pinItems}
          landmarks={landmarkItems}
        />
      </Suspense>
    </div>
  );
}
