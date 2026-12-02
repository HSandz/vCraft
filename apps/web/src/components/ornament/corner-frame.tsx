import type { ReactNode } from 'react';
import styles from './ornament.module.css';

/** Bốn góc khung mảnh dành cho ảnh chân dung nhà vườn, ô trích dẫn và vé tham quan. */
export function CornerFrame({
  tone = 'light',
  className = '',
  children,
}: {
  tone?: 'light' | 'dark' | 'lamp';
  className?: string;
  children: ReactNode;
}) {
  const toneClass =
    tone === 'dark' ? styles.cornerDark : tone === 'lamp' ? styles.cornerLamp : styles.cornerLight;
  return (
    <div className={`${styles.cornerFrame} ${className}`.trim()}>
      <span className={`${styles.corner} ${styles.cornerTL} ${toneClass}`} aria-hidden="true" />
      <span className={`${styles.corner} ${styles.cornerTR} ${toneClass}`} aria-hidden="true" />
      <span className={`${styles.corner} ${styles.cornerBL} ${toneClass}`} aria-hidden="true" />
      <span className={`${styles.corner} ${styles.cornerBR} ${toneClass}`} aria-hidden="true" />
      {children}
    </div>
  );
}
