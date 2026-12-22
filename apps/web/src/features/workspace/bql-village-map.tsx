import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { MODERATOR_ROLES, useSession } from '../auth/api';
import { getLandmarks, getPins } from '../village-map/api';
import workspaceStyles from './workspace.module.css';
import styles from './bql-village-map.module.css';

const MapCanvas = lazy(() =>
  import('./bql-village-map-canvas').then((m) => ({ default: m.BqlVillageMapCanvas })),
);

const FALLBACK_CENTER = { lat: 21.07, lng: 105.73 };

/** Bản đồ đứng cuối tổng quan và đóng sẵn: chỉ tải dữ liệu, mã bản đồ khi mở. */
export function BqlVillageMap() {
  const [open, setOpen] = useState(false);
  return (
    <section
      className={`${workspaceStyles.panel} ${workspaceStyles.mapPanel}`}
      aria-label="Bản đồ làng hoa"
    >
      <Disclosure summary="Bản đồ làng hoa Tây Tựu" onToggle={setOpen}>
        {open && <VillageMapContent />}
      </Disclosure>
    </section>
  );
}

function VillageMapContent() {
  const role = useSession().data?.user?.role;
  const canEdit =
    role === 'super_admin' || (MODERATOR_ROLES as readonly (string | undefined)[]).includes(role);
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
        <span className={styles.badge}>{pinItems.length} nhà vườn công khai</span>
        <span className={styles.badge}>{openCount} vườn đang đón khách</span>
        <span className={styles.badge}>{landmarkItems.length} điểm chung</span>
        <Link to="/ban-do">Mở bản đồ đầy đủ</Link>
        {canEdit && <Link to="/quan-tri/diem-chung">Quản lý điểm chung</Link>}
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
