import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import {
  formatLunarToday,
  occasionCountdownText,
  timeOfDayGreeting,
  upcomingFlowerOccasion,
} from '../../lib/lunar';
import styles from './role-banner.module.css';

export type WorkspaceBannerRole = 'artisan' | 'buyer' | 'board' | 'shipper';

/** Chỉ hiện dải chào trên trang tổng quan theo vai trò, không chiếm màn hình các trang danh sách. */
const OVERVIEW_PATHS = new Set(['/khach-hang', '/quan-ly', '/quan-tri']);

/**
 * Dải chào ngắn ở đầu trang tổng quan theo vai trò (1 dòng trên máy tính, 2 dòng trên điện thoại):
 * lời chào theo giờ Việt Nam (không lặp tên người dùng đã có trên thanh đầu trang), ngày dương/âm lịch và dịp hoa sắp tới.
 */
export function RoleBanner({
  role,
  kicker,
  badge,
  actions,
}: {
  role: WorkspaceBannerRole;
  kicker: string;
  /** Giữ tương thích chữ ký cũ; tên người dùng chỉ hiện một lần ở menu tài khoản trên đầu trang. */
  userName?: string;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  const { pathname } = useLocation();
  if (!OVERVIEW_PATHS.has(pathname)) return null;

  const now = new Date();
  const { solarLabel, lunarLabel } = formatLunarToday(now);
  const occasion = upcomingFlowerOccasion(now);

  return (
    <section className={styles.banner} data-theme="dark" aria-label={kicker}>
      <BrandImage
        name={`ws-${role}`}
        alt=""
        sizes="(max-width: 767px) 100vw, 960px"
        className={styles.photo}
      />
      <div className={styles.body}>
        <div className={styles.lead}>
          <p className={styles.greeting}>{timeOfDayGreeting(now)}</p>
          <span className={styles.kickerSep} aria-hidden="true">
            ·
          </span>
          <p className={styles.kicker}>{kicker}</p>
          {badge && <span className={styles.badgeWrap}>{badge}</span>}
        </div>
        <div className={styles.metaRow}>
          <span className={styles.chip}>
            <span className={styles.solar}>{solarLabel} · </span>
            <strong>{lunarLabel}</strong>
          </span>
          {occasion && (
            <span className={styles.occasionChip}>{occasionCountdownText(occasion)}</span>
          )}
        </div>
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </section>
  );
}
