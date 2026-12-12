import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useViewTransitionState, type LinkProps } from 'react-router';

export type HeroTransition = 'product-hero' | 'farm-hero';

/**
 * Liên kết ảnh thẻ: ảnh được bấm “bay” sang ảnh mở đầu của trang chi tiết bằng View Transitions.
 * Chỉ thẻ vừa bấm mới mang tên chuyển cảnh, vì hai phần tử trùng tên làm trình duyệt bỏ cả hiệu ứng.
 * `warm` tải trước dữ liệu khi rê chuột/chạm để trang đích có ảnh ngay khi chụp khung hình mới.
 * Trình duyệt không hỗ trợ thì chuyển trang như bình thường.
 */
export function CardPhotoLink({
  to,
  transition,
  warm,
  children,
  style,
  ...rest
}: Omit<LinkProps, 'to' | 'viewTransition' | 'state'> & {
  to: string;
  transition: HeroTransition;
  warm: () => void;
}) {
  const [chosen, setChosen] = useState(false);
  const [animate, setAnimate] = useState(false);
  const moving = useViewTransitionState(to);
  return (
    <Link
      {...rest}
      to={to}
      viewTransition={animate}
      onPointerDown={() =>
        setAnimate(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      }
      onKeyDown={() => setAnimate(false)}
      state={{ focusHeading: true }}
      style={chosen && moving ? { ...style, viewTransitionName: transition } : style}
      onClick={() => setChosen(true)}
      onPointerEnter={(event) => event.pointerType === 'mouse' && warm()}
      onTouchStart={warm}
      onFocus={warm}
    >
      {children}
    </Link>
  );
}

/** Tên chuyển cảnh cho ảnh mở đầu của trang chi tiết, chỉ đặt trong lúc đang chuyển. */
export function useHeroTransition(path: string, transition: HeroTransition) {
  return useViewTransitionState(path) ? { viewTransitionName: transition } : undefined;
}

/** Sau khi đi từ thẻ sang trang chi tiết, đưa focus tới tiêu đề trang mới (đặt `tabIndex={-1}`). */
export function useArrivalFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const arrived = Boolean((useLocation().state as { focusHeading?: boolean } | null)?.focusHeading);
  useEffect(() => {
    if (arrived) ref.current?.focus({ preventScroll: true });
  }, [arrived]);
  return ref;
}
