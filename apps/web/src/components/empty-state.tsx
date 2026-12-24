import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import styles from './empty-state.module.css';

/**
 * Trạng thái rỗng: nói điều gì đang trống và bước tiếp theo.
 * Mặc định là một hàng gọn trong khối; `size="page"` khi cả trang trống (lớn, căn giữa).
 */
export function EmptyState({
  icon = 'inbox',
  title,
  children,
  action,
  size = 'block',
}: {
  icon?: IconName;
  title: string;
  /** Một câu giải thích hoặc hướng dẫn bước tiếp theo. */
  children?: ReactNode;
  action?: ReactNode;
  size?: 'block' | 'page';
}) {
  return (
    <div className={`${styles.empty} ${size === 'page' ? styles.page : ''}`.trim()}>
      <span className={styles.icon} aria-hidden="true">
        <Icon name={icon} />
      </span>
      <div className={styles.body}>
        <h2 className={styles.title}>{title}</h2>
        {children && <div className={styles.text}>{children}</div>}
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </div>
  );
}
