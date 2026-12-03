import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getLandmarks, getPins } from '../village-map/api';
import workspaceStyles from './workspace.module.css';
import styles from './bql-village-map.module.css';

const MapCanvas = lazy(() =>
  import('./bql-village-map-canvas').then((m) => ({ default: m.BqlVillageMapCanvas })),
);

const FALLBACK_CENTER = { lat: 21.07, lng: 105.73 };

export function BqlVillageMap() {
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
    <section className={workspaceStyles.panel} aria-labelledby="bql-village-map">
      <div className={styles.head}>
        <h2 id="bql-village-map">Bản đồ làng hoa Tây Tựu</h2>
        <Link to="/quan-tri/diem-chung">Quản lý điểm chung</Link>
      </div>
      <div className={styles.summary}>
        <span className={styles.badge}>{pinItems.length} nhà vườn công khai</span>
        <span className={styles.badge}>{openCount} vườn đang đón khách</span>
        <span className={styles.badge}>{landmarkItems.length} điểm chung</span>
        <Link to="/ban-do">Mở bản đồ đầy đủ</Link>
      </div>
      <Suspense fallback={<p role="status">Đang tải bản đồ làng hoa…</p>}>
        <MapCanvas
          center={pins.data?.center ?? FALLBACK_CENTER}
          pins={pinItems}
          landmarks={landmarkItems}
        />
      </Suspense>
    </section>
  );
}
