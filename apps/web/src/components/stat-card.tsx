import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from './icons';
import styles from './stat-card.module.css';

/**
 * Thẻ số liệu dùng chung (việc 1 dựng phần khung, việc 3 bổ sung sparkline & biến thể lỗi/gợi ý).
 * Không hiển thị khi không có số liệu thật (§1.8 ui-ux-review).
 */
export function StatCard({
  label,
  value,
  icon,
  delta,
  hint,
  sparkline,
  to,
  tone = 'default',
  error = false,
  className = '',
}: {
  label: string;
  value: ReactNode;
  icon?: IconName;
  delta?: { text: string; tone?: 'up' | 'down' | 'flat' };
  hint?: ReactNode;
  sparkline?: ReactNode;
  to?: string;
  tone?: 'default' | 'accent' | 'warn' | 'danger';
  error?: boolean;
  className?: string;
}) {
  const toneClass = error
    ? styles.error
    : tone === 'danger'
      ? styles.danger
      : tone === 'accent'
        ? styles.accent
        : tone === 'warn'
          ? styles.warn
          : '';
  const deltaClass =
    delta?.tone === 'up' ? styles.deltaUp : delta?.tone === 'down' ? styles.deltaDown : '';

  const content = (
    <>
      <div className={styles.top}>
        <span>{label}</span>
        {icon && (
          <span className={styles.iconBox} aria-hidden="true">
            <Icon name={icon} />
          </span>
        )}
      </div>
      <div className={styles.valueRow}>
        <strong className={styles.value}>{value}</strong>
        {delta && <span className={`${styles.delta} ${deltaClass}`.trim()}>{delta.text}</span>}
      </div>
      {hint && <span className={styles.hint}>{hint}</span>}
      {sparkline && <div className={styles.sparkline}>{sparkline}</div>}
    </>
  );

  if (to) {
    if (to.startsWith('#')) {
      return (
        <a
          href={to}
          className={`${styles.card} ${styles.linkCard} ${toneClass} ${className}`.trim()}
        >
          {content}
        </a>
      );
    }
    return (
      <Link
        to={to}
        className={`${styles.card} ${styles.linkCard} ${toneClass} ${className}`.trim()}
      >
        {content}
      </Link>
    );
  }
  return <article className={`${styles.card} ${toneClass} ${className}`.trim()}>{content}</article>;
}
