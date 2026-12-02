import type { ReactNode, ToggleEvent } from 'react';
import { Icon } from './icons';
import styles from './disclosure.module.css';

/**
 * Phần đóng/mở dùng `<details>` gốc (giữ đủ hành vi bàn phím và trình đọc màn hình) với mũi tên riêng
 * thay cho tam giác mặc định của trình duyệt.
 */
export function Disclosure({
  summary,
  children,
  onToggle,
}: {
  summary: ReactNode;
  children: ReactNode;
  onToggle?: (open: boolean) => void;
}) {
  return (
    <details
      className={styles.disclosure}
      onToggle={
        onToggle && ((event: ToggleEvent<HTMLDetailsElement>) => onToggle(event.currentTarget.open))
      }
    >
      <summary>
        <Icon name="chevron" />
        <span>{summary}</span>
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
