import { useRef, useState } from 'react';
import type { Media } from '../lib/types';
import { dismissOnBackdrop } from './light-dismiss';
import styles from './photo-lightbox.module.css';
import { Button, Photo } from './ui';
import uiStyles from './ui.module.css';

/** Ảnh nhỏ bấm vào mở xem lớn ngay trên trang; đóng bằng nút, phím Esc hoặc bấm ra ngoài. */
export function PhotoLightbox({ photos, label }: { photos: Media[]; label: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  if (!photos.length) return null;
  const current = index === null ? undefined : photos[index];
  const open = (next: number) => {
    setIndex(next);
    dialog.current?.showModal();
  };
  return (
    <>
      <ul className={styles.thumbs}>
        {photos.map((photo, position) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-label={`Xem lớn: ${label} ${position + 1}`}
              onClick={() => open(position)}
            >
              <Photo media={photo} alt="" />
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        {...{ closedby: 'any' }}
        className={`${uiStyles.dialog} ${styles.viewer}`}
        aria-label={label}
        onClick={dismissOnBackdrop}
        onClose={() => setIndex(null)}
      >
        {current && (
          <>
            <img src={current.large} alt={current.alt || `${label} ${index! + 1}`} />
            <div className={styles.bar}>
              <p aria-live="polite">
                {label} {index! + 1}/{photos.length}
              </p>
              {photos.length > 1 && (
                <>
                  <Button
                    type="button"
                    tone="secondary"
                    onClick={() => setIndex((index! + photos.length - 1) % photos.length)}
                  >
                    Ảnh trước
                  </Button>
                  <Button
                    type="button"
                    tone="secondary"
                    onClick={() => setIndex((index! + 1) % photos.length)}
                  >
                    Ảnh sau
                  </Button>
                </>
              )}
              <Button type="button" onClick={() => dialog.current?.close()}>
                Đóng
              </Button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
