import { useState, type ReactNode } from 'react';
import { Toaster as SonnerToaster, toast } from 'sonner';
import { useMinWidth } from '../lib/media-query';
import { Icon, type IconName } from './icons';
import styles from './toaster.module.css';

/**
 * Nơi hiện mọi thông báo nổi (toast) của ứng dụng; gắn một lần trong khung trang.
 * Máy tính: góc dưới phải. Điện thoại: giữa, ngay dưới header, để không che thanh thao tác dưới cùng.
 * Sonner lo vị trí, xếp chồng, vuốt để đóng và hẹn giờ; nội dung là `ToastCard` bên dưới.
 */
export function Toaster() {
  const wide = useMinWidth(720);
  return (
    <SonnerToaster
      position={wide ? 'bottom-right' : 'top-center'}
      offset={24}
      mobileOffset={{ top: 'calc(var(--header-h) + 8px)', left: 12, right: 12 }}
      visibleToasts={4}
      gap={10}
      duration={4500}
      containerAriaLabel="Thông báo"
    />
  );
}

export type ToastTone = 'success' | 'info' | 'warning' | 'error' | 'neutral';
export type ToastAction = { label: string; onClick: () => void };

const TONE_ICON: Record<ToastTone, IconName | null> = {
  success: 'checkCircle',
  info: 'info',
  warning: 'alertTriangle',
  error: 'xCircle',
  neutral: null,
};

/** Ảnh nhỏ bên trái toast; ẩn hẳn nếu ảnh không tải được thay vì hiện biểu tượng ảnh hỏng. */
function Thumb({ src, fallback }: { src: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return fallback;
  return <img className={styles.thumb} src={src} alt="" onError={() => setFailed(true)} />;
}

export function ToastCard({
  id,
  tone,
  title,
  description,
  image,
  action,
  cancel,
}: {
  id: string | number;
  tone: ToastTone;
  title: ReactNode;
  description?: ReactNode;
  image?: string;
  action?: ToastAction;
  cancel?: ToastAction;
}) {
  const iconName = TONE_ICON[tone];
  const icon = iconName && (
    <span className={styles.icon}>
      <Icon name={iconName} />
    </span>
  );
  const run = (handler: () => void) => () => {
    handler();
    toast.dismiss(id);
  };
  return (
    <div className={styles.card} data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      {image ? <Thumb src={image} fallback={icon} /> : icon}
      <div className={styles.body}>
        <p className={styles.title}>{title}</p>
        {description && <p className={styles.description}>{description}</p>}
        {(action || cancel) && (
          <div className={styles.actions}>
            {cancel && (
              <button type="button" className={styles.secondary} onClick={run(cancel.onClick)}>
                {cancel.label}
              </button>
            )}
            {action && (
              <button type="button" className={styles.primary} onClick={run(action.onClick)}>
                {action.label}
              </button>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        className={styles.close}
        aria-label="Đóng thông báo"
        onClick={() => toast.dismiss(id)}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}
