import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './icons';
import styles from './drawer.module.css';

function isOutsideRect(clientX: number, clientY: number, rect: DOMRect) {
  return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
}

function ModalPanel({
  open,
  title,
  onClose,
  variantClass,
  closeLabel = 'Đóng',
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  variantClass: string;
  closeLabel?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Fallback light-dismiss cho trình duyệt chưa hỗ trợ `closedby="any"` (Safari).
  const handlePointerDown = (event: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = ref.current;
    if (!dialog) return;
    pressedOutsideRef.current = isOutsideRect(
      event.clientX,
      event.clientY,
      dialog.getBoundingClientRect(),
    );
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = ref.current;
    if (!dialog) return;
    const wasOutside = pressedOutsideRef.current;
    pressedOutsideRef.current = false;
    if (wasOutside && isOutsideRect(event.clientX, event.clientY, dialog.getBoundingClientRect())) {
      dialog.close();
    }
  };

  const dialogProps = { closedby: 'any' } as Record<string, string>;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`${styles.panel} ${variantClass}`}
      onClose={onClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...dialogProps}
    >
      <div className={styles.header}>
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          autoFocus
          className={styles.closeButton}
          aria-label={closeLabel}
          onClick={() => ref.current?.close()}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className={styles.body}>{children}</div>
    </dialog>
  );
}

/** Ngăn trượt từ cạnh phải/trái dùng `<dialog>` native (top layer, Esc, inert tự động). */
export function Drawer({
  open,
  title,
  side = 'right',
  onClose,
  closeLabel,
  children,
}: {
  open: boolean;
  title: string;
  side?: 'right' | 'left';
  onClose: () => void;
  closeLabel?: string;
  children: ReactNode;
}) {
  return (
    <ModalPanel
      open={open}
      title={title}
      onClose={onClose}
      closeLabel={closeLabel}
      variantClass={side === 'left' ? styles.drawerLeft : styles.drawerRight}
    >
      {children}
    </ModalPanel>
  );
}

/** Bảng trượt từ đáy màn hình (bộ lọc, chi tiết vườn trên điện thoại). */
export function BottomSheet({
  open,
  title,
  onClose,
  closeLabel,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeLabel?: string;
  children: ReactNode;
}) {
  return (
    <ModalPanel
      open={open}
      title={title}
      onClose={onClose}
      closeLabel={closeLabel}
      variantClass={styles.bottomSheet}
    >
      {children}
    </ModalPanel>
  );
}
