import type { ReactNode } from 'react';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { seasonKeyForMonth } from '../../components/ornament';
import {
  formatLunarToday,
  occasionCountdownText,
  timeOfDayGreeting,
  upcomingFlowerOccasion,
  vnDateParts,
} from '../../lib/lunar';
import styles from './role-banner.module.css';

export type WorkspaceBannerRole = 'artisan' | 'buyer' | 'board' | 'shipper';

const FALLBACK_IMAGES: Record<WorkspaceBannerRole, string> = {
  artisan: 'dawn-mist',
  buyer: 'hands-kraft',
  board: 'dusk-path',
  shipper: 'night-market',
};

function resolveBannerImage(role: WorkspaceBannerRole, month: number): string {
  const roleImage = `ws-${role}`;
  if (hasBrandImage(roleImage)) return roleImage;
  const seasonImage = `hero-season-${seasonKeyForMonth(month)}`;
  if (hasBrandImage(seasonImage)) return seasonImage;
  return FALLBACK_IMAGES[role];
}

/**
 * Đầu trang chủ theo vai trò (kế hoạch §6.1, TK-14): ảnh nền trang trí tải lười (`alt=""`),
 * lời chào theo giờ Việt Nam, ngày dương + âm lịch và dịp cao điểm hoa sắp tới.
 */
export function RoleBanner({
  role,
  kicker,
  userName,
  subtitle,
  badge,
  actions,
}: {
  role: WorkspaceBannerRole;
  kicker: string;
  userName?: string;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  const now = new Date();
  const { month } = vnDateParts(now);
  const { solarLabel, lunarLabel } = formatLunarToday(now);
  const occasion = upcomingFlowerOccasion(now);
  const banner = resolveBannerImage(role, month);

  return (
    <section className={styles.banner} data-theme="dark" aria-label={kicker}>
      <BrandImage
        name={banner}
        alt=""
        sizes="(max-width: 767px) 100vw, 960px"
        className={styles.photo}
      />
      <div className={styles.body}>
        <div className={styles.topRow}>
          <p className={styles.kicker}>{kicker}</p>
          {badge && <span className={styles.badgeWrap}>{badge}</span>}
        </div>
        <p className={styles.greeting}>{timeOfDayGreeting(now, userName)}</p>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        <div className={styles.metaRow}>
          <span className={styles.chip}>
            {solarLabel} · <strong>{lunarLabel}</strong>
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
