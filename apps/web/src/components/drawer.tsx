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
  footer,
  media,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  media?: ReactNode;
  variantClass: string;
  closeLabel?: string;
  footer?: ReactNode;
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

  const panel = (
    <>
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
      {footer && <div className={styles.footer}>{footer}</div>}
    </>
  );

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
      {media ? (
        <>
          <div className={styles.media}>{media}</div>
          <div className={styles.column}>{panel}</div>
        </>
      ) : (
        panel
      )}
    </dialog>
  );
}

/**
 * Ngăn trượt từ cạnh phải/trái dùng `<dialog>` native (top layer, Esc, inert tự động).
 * `size="wide"` (640px) cho biểu mẫu. `footer` là hàng nút dính đáy, nút chính đặt cuối (bên phải);
 * nút gửi nằm ở chân của một `<form id>` trong thân thì dùng `<Button form="id">`.
 */
export function Drawer({
  open,
  title,
  side = 'right',
  size = 'default',
  onClose,
  closeLabel,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  side?: 'right' | 'left';
  size?: 'default' | 'wide';
  onClose: () => void;
  closeLabel?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ModalPanel
      open={open}
      title={title}
      onClose={onClose}
      closeLabel={closeLabel}
      footer={footer}
      variantClass={`${side === 'left' ? styles.drawerLeft : styles.drawerRight} ${size === 'wide' ? styles.wide : ''}`}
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
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeLabel?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ModalPanel
      open={open}
      title={title}
      onClose={onClose}
      closeLabel={closeLabel}
      footer={footer}
      variantClass={styles.bottomSheet}
    >
      {children}
    </ModalPanel>
  );
}

/**
 * Hộp thoại giữa màn hình hai cột (ảnh trái, nội dung phải); trên điện thoại là tấm từ đáy lên,
 * cao theo nội dung, ảnh ở trên. `footer` luôn dính đáy.
 */
export function MediaDialog({
  open,
  title,
  onClose,
  closeLabel,
  media,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeLabel?: string;
  media: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ModalPanel
      open={open}
      title={title}
      onClose={onClose}
      closeLabel={closeLabel}
      media={media}
      footer={footer}
      variantClass={styles.mediaDialog}
    >
      {children}
    </ModalPanel>
  );
}

/** Hộp thoại giữa màn hình, cao theo nội dung; trên điện thoại là tấm từ đáy lên. Dùng khi nội dung ngắn. */
export function Modal({
  open,
  title,
  onClose,
  closeLabel,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeLabel?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ModalPanel
      open={open}
      title={title}
      onClose={onClose}
      closeLabel={closeLabel}
      footer={footer}
      variantClass={`${styles.bottomSheet} ${styles.modal}`}
    >
      {children}
    </ModalPanel>
  );
}
