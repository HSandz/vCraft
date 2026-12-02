import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import styles from './empty-state.module.css';

/** Trạng thái rỗng của khu làm việc: nói điều gì đang trống và bước tiếp theo, căn trái, không chiếm cả màn hình. */
export function EmptyState({
  icon = 'inbox',
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  /** Một câu giải thích hoặc hướng dẫn bước tiếp theo. */
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.empty}>
      <span className={styles.icon} aria-hidden="true">
        <Icon name={icon} />
      </span>
      <div>
        <h2 className={styles.title}>{title}</h2>
        {children && <div className={styles.text}>{children}</div>}
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </div>
  );
}
