import {
  Children,
  isValidElement,
  useContext,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/icons';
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
  // Thao tác nguy hiểm luôn ở cuối, sau đường kẻ.
  const isDanger = (child: ReactNode) =>
    isValidElement<{ danger?: boolean }>(child) && Boolean(child.props.danger);
  const items = Children.toArray(children).sort(
    (a, b) => Number(isDanger(a)) - Number(isDanger(b)),
  );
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
          {/* Chọn xong một mục thì menu tự đóng. Hộp thoại mở qua portal nằm ngoài DOM của menu. */}
          <ul
            onClick={(event) => {
              const target = event.target as HTMLElement;
              if (!event.currentTarget.contains(target)) return;
              const item = target.closest('a, button');
              // Nút gửi của form còn ô nhập thì giữ menu mở để điền.
              if (!item) return;
              if (item instanceof HTMLButtonElement && item.type === 'submit')
                if (item.form?.querySelector('input, select, textarea')) return;
              panel.current?.hidePopover();
            }}
          >
            {items.map((child, index) => (
              <li
                key={isValidElement(child) ? child.key : index}
                data-danger={isDanger(child) || undefined}
              >
                {child}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </MenuContext.Provider>
  );
}

/** Một mục của {@link ActionMenu} không phải thao tác ghi: mở trang khác, mở ngăn sửa… */
export function MenuItem({
  icon,
  children,
  danger,
  to,
  onSelect,
}: {
  icon: IconName;
  children: ReactNode;
  danger?: boolean;
  to?: string;
  onSelect?: () => void;
}) {
  const menu = useContext(MenuContext);
  const content = (
    <>
      <Icon name={icon} />
      {children}
    </>
  );
  if (to) return <Link to={to}>{content}</Link>;
  return (
    <Button
      type="button"
      tone={danger ? 'dangerQuiet' : 'quiet'}
      onClick={() => {
        menu?.dismiss();
        onSelect?.();
      }}
    >
      {content}
    </Button>
  );
}
