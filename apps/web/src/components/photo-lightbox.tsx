import { useEffect, useRef, useState } from 'react';
import Lightbox from 'yet-another-react-lightbox';
import Captions from 'yet-another-react-lightbox/plugins/captions';
import Counter from 'yet-another-react-lightbox/plugins/counter';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import 'yet-another-react-lightbox/plugins/captions.css';
import 'yet-another-react-lightbox/plugins/counter.css';
import type { Media } from '../lib/types';
import styles from './photo-lightbox.module.css';
import { Photo } from './ui';

const LABELS = {
  Previous: 'Ảnh trước',
  Next: 'Ảnh sau',
  Close: 'Đóng',
  Lightbox: 'Xem ảnh',
  Carousel: 'Bộ ảnh',
  Slide: 'Ảnh',
  'Photo gallery': 'Bộ ảnh',
  '{index} of {total}': '{index}/{total}',
  'Zoom in': 'Phóng to',
  'Zoom out': 'Thu nhỏ',
};

/**
 * Trình xem ảnh toàn màn hình có điều khiển ngoài (thư viện Yet Another React Lightbox):
 * vuốt/phím mũi tên đổi ảnh, chụm hoặc bấm đúp để phóng to, Esc để đóng và trả tiêu điểm về nút mở.
 * `index = null` là đang đóng.
 * Dùng cho thư viện ảnh tự vẽ (ảnh sản phẩm, ảnh nhật ký lô, ảnh giao hàng).
 */
export function PhotoViewer({
  photos,
  label,
  index,
  onClose,
  captions,
}: {
  photos: Media[];
  label: string;
  index: number | null;
  onClose: () => void;
  /** Chú thích từng ảnh, cùng thứ tự với `photos`. */
  captions?: (string | undefined)[];
}) {
  const isOpen = index !== null;
  const [activeIndex, setActiveIndex] = useState(index ?? 0);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  // Ghi nhận phần tử đang có tiêu điểm khi mở và trả tiêu điểm về đó sau khi đóng.
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setActiveIndex(index);
    } else if (!isOpen && wasOpenRef.current) {
      const target = openerRef.current;
      openerRef.current = null;
      if (target) requestAnimationFrame(() => target.focus());
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, index]);

  const currentIdx = isOpen ? activeIndex : (index ?? 0);
  const currentPhoto = photos[currentIdx];
  const dialogLabel = captions?.[currentIdx] || currentPhoto?.alt || label;

  return (
    <Lightbox
      open={isOpen}
      index={index ?? 0}
      close={onClose}
      on={{ view: ({ index: viewed }) => setActiveIndex(viewed) }}
      plugins={[Zoom, Counter, ...(captions ? [Captions] : [])]}
      labels={{ ...LABELS, Lightbox: dialogLabel }}
      carousel={{ finite: photos.length <= 1 }}
      render={photos.length <= 1 ? { buttonPrev: () => null, buttonNext: () => null } : undefined}
      controller={{ closeOnBackdropClick: true }}
      styles={{ container: { backgroundColor: 'rgb(27 20 46 / 0.94)' } }}
      slides={photos.map((photo, position) => ({
        src: photo.large,
        alt: photo.alt || `${label} ${position + 1}`,
        width: photo.width,
        height: photo.height,
        ...(captions?.[position] && { description: captions[position] }),
      }))}
    />
  );
}

/** Hàng ảnh nhỏ, bấm vào mở xem lớn (vuốt, phóng to, Esc để đóng). */
export function PhotoLightbox({ photos, label }: { photos: Media[]; label: string }) {
  const [index, setIndex] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <ul className={styles.thumbs}>
        {photos.map((photo, position) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-label={`Xem lớn: ${label} ${position + 1}`}
              onClick={() => setIndex(position)}
            >
              <Photo media={photo} alt="" />
            </button>
          </li>
        ))}
      </ul>
      <PhotoViewer photos={photos} label={label} index={index} onClose={() => setIndex(null)} />
    </>
  );
}
