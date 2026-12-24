import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';
import styles from './carousel.module.css';

/**
 * Băng chuyền dùng `scroll-snap` thuần CSS (không thêm thư viện),
 * hỗ trợ nút Trước/Sau, chấm chỉ mục có vùng chạm >= 24 px và thông báo polite cho screen reader.
 */
export function Carousel({
  label,
  layout = 'peek',
  className = '',
  header,
  children,
}: {
  /** Tiêu đề mục đặt cùng hàng với hai nút mũi tên. */
  header?: ReactNode;
  label: string;
  layout?: 'full' | 'peek';
  className?: string;
  children: ReactNode;
}) {
  const slides = Children.toArray(children);
  const total = slides.length;
  const trackRef = useRef<HTMLDivElement>(null);
  const prevBtnRef = useRef<HTMLButtonElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const interactedRef = useRef(false);
  const settleTimerRef = useRef<number | undefined>(undefined);

  const measureNearest = useCallback(() => {
    const track = trackRef.current;
    if (!track || total === 0) return 0;
    const center = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    const childrenEls = Array.from(track.children) as HTMLElement[];
    childrenEls.forEach((child, idx) => {
      const childCenter = child.offsetLeft + child.offsetWidth / 2;
      const dist = Math.abs(childCenter - center);
      if (dist < bestDist) {
        bestDist = dist;
        best = idx;
      }
    });
    return best;
  }, [total]);

  const settle = useCallback(() => {
    const idx = measureNearest();
    setActive((prev) => {
      if (interactedRef.current && idx !== prev) {
        setAnnouncement(`Mục ${idx + 1} trên ${total}`);
      }
      return idx;
    });
  }, [measureNearest, total]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let rafId = 0;
    const hasScrollEnd = 'onscrollend' in track;

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          setActive(measureNearest());
        });
      }
      if (!hasScrollEnd) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = window.setTimeout(settle, 120);
      }
    };

    const onScrollEnd = () => settle();

    track.addEventListener('scroll', onScroll, { passive: true });
    if (hasScrollEnd) track.addEventListener('scrollend', onScrollEnd);
    return () => {
      track.removeEventListener('scroll', onScroll);
      if (hasScrollEnd) track.removeEventListener('scrollend', onScrollEnd);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimerRef.current);
    };
  }, [measureNearest, settle]);

  const goTo = (index: number) => {
    const track = trackRef.current;
    if (!track || total === 0) return;
    const clamped = Math.max(0, Math.min(total - 1, index));
    const slide = track.children[clamped] as HTMLElement | undefined;
    if (!slide) return;
    interactedRef.current = true;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const targetLeft =
      layout === 'full'
        ? slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2
        : slide.offsetLeft;
    track.scrollTo({
      left: Math.max(0, targetLeft),
      behavior:
        reduced || document.documentElement.dataset.input === 'keyboard' ? 'instant' : 'smooth',
    });
    setActive(clamped);
    setAnnouncement(`Mục ${clamped + 1} trên ${total}`);
    if (clamped === 0 && document.activeElement === prevBtnRef.current) {
      nextBtnRef.current?.focus();
    } else if (clamped === total - 1 && document.activeElement === nextBtnRef.current) {
      prevBtnRef.current?.focus();
    }
  };

  if (total === 0) return null;

  return (
    <section
      className={`${styles.carousel} ${layout === 'peek' ? styles.peek : ''} ${className}`.trim()}
      aria-roledescription="carousel"
      aria-label={label}
    >
      {(header || total > 1) && (
        <div className={`${styles.controls} ${header ? styles.withHeader : ''}`}>
          {header}
          {total > 1 && (
            <>
              <button
                ref={prevBtnRef}
                type="button"
                className={styles.navButton}
                aria-label="Mục trước"
                disabled={active === 0}
                onClick={() => goTo(active - 1)}
              >
                <Icon name="arrowLeft" />
              </button>
              <button
                ref={nextBtnRef}
                type="button"
                className={`${styles.navButton} ${styles.navButtonNext}`}
                aria-label="Mục tiếp theo"
                disabled={active === total - 1}
                onClick={() => goTo(active + 1)}
              >
                <Icon name="arrowLeft" />
              </button>
            </>
          )}
        </div>
      )}

      <div
        ref={trackRef}
        className={styles.track}
        tabIndex={0}
        role="group"
        aria-label={`Danh sách ${total} mục`}
      >
        {slides.map((slide, i) => (
          <div
            key={i}
            className={styles.slide}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} trên ${total}`}
          >
            {slide}
          </div>
        ))}
      </div>

      <p className={styles.srOnly} role="status" aria-live="polite">
        {announcement}
      </p>

      {total > 1 && (
        <nav className={styles.markers} aria-label={`Chọn mục: ${label}`}>
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              className={styles.marker}
              aria-label={`Đi tới mục ${i + 1}`}
              aria-current={i === active ? 'true' : undefined}
              onClick={() => goTo(i)}
            >
              <span className={styles.markerDot} aria-hidden="true" />
            </button>
          ))}
        </nav>
      )}
    </section>
  );
}
