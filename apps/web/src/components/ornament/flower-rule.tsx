import { useId } from 'react';
import { ChrysanthemumMark } from './flower-mark';
import styles from './ornament.module.css';

/**
 * Đường chia mục có hoa cúc tám cánh ở giữa (hoặc mở đầu eyebrow chữ thường theo TK-55).
 * Giữ tối đa một dải trên mỗi khung nhìn.
 */
export function FlowerRule({
  eyebrow,
  align = 'center',
  className = '',
}: {
  eyebrow?: string;
  align?: 'center' | 'start';
  className?: string;
}) {
  return (
    <div
      className={`${styles.rule} ${align === 'start' ? styles.ruleStart : ''} ${className}`.trim()}
      role={eyebrow ? undefined : 'separator'}
      aria-hidden={eyebrow ? undefined : true}
    >
      <span className={styles.ruleLine} aria-hidden="true" />
      <span className={styles.ruleMark}>
        <ChrysanthemumMark size={18} />
        {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
      </span>
      <span className={styles.ruleLine} aria-hidden="true" />
    </div>
  );
}

/** Dải hoa văn hoa cúc tám cánh lặp ngang (cao 14 px) bằng SVG `<pattern>`, tô `currentColor`. */
export function PatternBand({
  tone = 'dark',
  className = '',
}: {
  tone?: 'dark' | 'light';
  className?: string;
}) {
  const id = useId();
  const patternId = `vbloom-cuc-band-${id}`;
  return (
    <svg
      className={`${styles.patternBand} ${tone === 'light' ? styles.patternBandLight : ''} ${className}`.trim()}
      height="14"
      width="100%"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={patternId} width="24" height="14" patternUnits="userSpaceOnUse">
          <path d="M0 1h24M0 13h24" stroke="currentColor" strokeWidth="0.75" strokeOpacity="0.45" />
          <g transform="translate(5 1) scale(0.375)" fill="none" stroke="currentColor">
            <circle cx="16" cy="16" r="2.2" fill="currentColor" stroke="none" />
            <path
              d="M16 4c1.6 3.2 1.6 6.8 0 9.5-1.6-2.7-1.6-6.3 0-9.5ZM16 28c1.6-3.2 1.6-6.8 0-9.5-1.6 2.7-1.6 6.3 0 9.5ZM4 16c3.2-1.6 6.8-1.6 9.5 0-2.7 1.6-6.3 1.6-9.5 0ZM28 16c-3.2-1.6-6.8-1.6-9.5 0 2.7 1.6 6.3 1.6 9.5 0ZM7.5 7.5c3.4 1.1 5.9 3.6 6.7 6.7-3.1-.8-5.6-3.3-6.7-6.7ZM24.5 24.5c-3.4-1.1-5.9-3.6-6.7-6.7 3.1.8 5.6 3.3 6.7 6.7ZM24.5 7.5c-1.1 3.4-3.6 5.9-6.7 6.7.8-3.1 3.3-5.6 6.7-6.7ZM7.5 24.5c1.1-3.4 3.6-5.9 6.7-6.7-.8 3.1-3.3 5.6-6.7 6.7Z"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="14" fill={`url(#${patternId})`} />
    </svg>
  );
}
