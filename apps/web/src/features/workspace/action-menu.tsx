import { Children, isValidElement, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { Button } from '../../components/ui';
import { MenuContext } from './action-menu-context';
import styles from './action-menu.module.css';

/**
 * "Thao tác khác": nhóm nút trong popover cho thao tác ít dùng hoặc nguy hiểm. Đây là nhóm nút thường
 * (không phải `role="menu"`), nên Tab và Escape giữ hành vi mặc định. Thao tác nguy hiểm mở hộp thoại
 * xác nhận riêng (xem {@link Command}); popover đóng trước khi hộp thoại mở.
 */
export function ActionMenu({
  children,
  context,
  compact = false,
}: {
  children: ReactNode;
  /** Tên đối tượng để nút thu gọn đọc được rõ, ví dụ "Thao tác với Nguyễn Văn A". */
  context?: string;
  /** Chỉ hiện biểu tượng ba chấm (dùng trong dòng của bảng). */
  compact?: boolean;
}) {
  const id = useId();
  const anchor = '--menu-' + id.replace(/[^a-zA-Z0-9_-]/g, '');
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children);
  if (!items.length) return null;
  const dismiss = () => {
    panel.current?.hidePopover();
    trigger.current?.focus();
  };
  return (
    <MenuContext.Provider value={{ dismiss }}>
      <div className={styles.menu}>
        <Button
          ref={trigger}
          type="button"
          tone="secondary"
          className={`${styles.trigger} ${compact ? styles.compact : ''}`.trim()}
          popoverTarget={id}
          aria-label={compact ? `Thao tác${context ? ' với ' + context : ''}` : undefined}
          style={{ anchorName: anchor } as CSSProperties}
        >
          {!compact && 'Thao tác khác'}
          <Icon name="more" />
        </Button>
        <div
          ref={panel}
          id={id}
          popover="auto"
          className={styles.panel}
          style={{ positionAnchor: anchor } as CSSProperties}
        >
          <ul>
            {items.map((child, index) => (
              <li key={isValidElement(child) ? child.key : index}>{child}</li>
            ))}
          </ul>
        </div>
      </div>
    </MenuContext.Provider>
  );
}
