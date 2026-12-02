import type { ReactNode } from 'react';
import styles from './timeline.module.css';

export interface TimelineEntry {
  key: string;
  date?: string;
  title: string;
  description?: ReactNode;
  media?: ReactNode;
  active?: boolean;
}

/**
 * Dòng thời gian dùng chung (dọc hoặc ngang) cho nhật ký lô, lịch sử làng hoa và tiến độ đơn hàng.
 */
export function Timeline({
  items,
  orientation = 'vertical',
  label,
  className = '',
}: {
  items: TimelineEntry[];
  orientation?: 'vertical' | 'horizontal';
  label?: string;
  className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <ol
      aria-label={label}
      className={`${styles.timeline} ${orientation === 'horizontal' ? styles.horizontal : styles.vertical} ${className}`.trim()}
    >
      {items.map((item) => (
        <li key={item.key} className={`${styles.item} ${item.active ? styles.active : ''}`.trim()}>
          <span className={styles.dot} aria-hidden="true" />
          {item.date && <span className={styles.meta}>{item.date}</span>}
          <h3 className={styles.title}>{item.title}</h3>
          {item.description && <div className={styles.description}>{item.description}</div>}
          {item.media && <div className={styles.media}>{item.media}</div>}
        </li>
      ))}
    </ol>
  );
}
