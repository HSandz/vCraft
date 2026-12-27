import type { FetchQueryOptions, QueryClient, QueryKey } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Link,
  useLocation,
  useNavigationType,
  useResolvedPath,
  useViewTransitionState,
  type LinkProps,
} from 'react-router';
import './page-transition.css';

export type HeroTransition = 'product-hero' | 'farm-hero';

interface HeroRecord {
  transition: HeroTransition;
  pathname: string;
  index: number;
}

type ImageState = 'loading' | 'loaded';

const MAX_HERO_HISTORY = 80;
const MAX_PRELOADED_IMAGES = 64;
const heroHistory = new Map<string, HeroRecord>();
const imageCache = new Map<string, ImageState>();
let activeVtCount = 0;

function normalizeImageUrl(url: string | null | undefined): string | null {
  if (!url || typeof window === 'undefined') return null;
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

function touchImageCache(key: string, state: ImageState): void {
  imageCache.delete(key);
  imageCache.set(key, state);
  if (imageCache.size > MAX_PRELOADED_IMAGES) {
    imageCache.delete(imageCache.keys().next().value!);
  }
}

/** Ghi nhận một ảnh đã tải thành công vào bộ nhớ đệm LRU (giới hạn 64 mục). */
export function markHeroImageLoaded(url: string | null | undefined): void {
  const key = normalizeImageUrl(url);
  if (key) touchImageCache(key, 'loaded');
}

/**
 * Tải trước ảnh cỡ vừa vào bộ nhớ đệm (giới hạn 64 mục LRU, không tải bản large khi rê chuột).
 * Chỉ đánh dấu sẵn sàng khi `naturalWidth > 0`; ảnh lỗi bị gỡ khỏi cache để lần sau được thử lại.
 */
export function preloadHeroImage(url: string | null | undefined): void {
  if (typeof Image === 'undefined') return;
  const key = normalizeImageUrl(url);
  if (!key) return;
  const current = imageCache.get(key);
  if (current === 'loaded') {
    touchImageCache(key, 'loaded');
    return;
  }
  if (current === 'loading') return;

  touchImageCache(key, 'loading');
  const img = new Image();
  img.decoding = 'async';
  const settleOk = () => {
    if (img.naturalWidth > 0) touchImageCache(key, 'loaded');
    else imageCache.delete(key);
  };
  const settleFail = () => {
    imageCache.delete(key);
  };
  img.addEventListener('load', settleOk, { once: true });
  img.addEventListener('error', settleFail, { once: true });
  img.src = key;
  if (img.complete) {
    if (img.naturalWidth > 0) touchImageCache(key, 'loaded');
    else imageCache.delete(key);
  }
}

/** Chỉ trả `true` khi ảnh đích thực sự đã tải xong (không chỉ có URL trong JSON). */
export function isHeroImageReady(url: string | null | undefined): boolean {
  const key = normalizeImageUrl(url);
  return Boolean(key && imageCache.get(key) === 'loaded');
}

/** Bộ điều khiển tải trước dùng chung: nạp dữ liệu chi tiết rồi nạp trước đúng ảnh cỡ vừa. */
export function warmHeroQuery<T, K extends QueryKey = QueryKey>(
  client: QueryClient,
  options: FetchQueryOptions<T, Error, T, K>,
  pickHero: (data: T) => string | null | undefined,
): void {
  const cached = client.getQueryData<T>(options.queryKey);
  if (cached !== undefined) {
    preloadHeroImage(pickHero(cached));
    return;
  }
  void client
    .prefetchQuery(options)
    .then(() => {
      const loaded = client.getQueryData<T>(options.queryKey);
      if (loaded !== undefined) preloadHeroImage(pickHero(loaded));
    })
    .catch(() => undefined);
}

/** Chỉ sẵn sàng chuyển cảnh khi cả dữ liệu chi tiết và ảnh cỡ vừa đích đều đã tải xong. */
export function isHeroQueryReady<T>(
  client: QueryClient,
  queryKey: QueryKey,
  pickHero: (data: T) => string | null | undefined,
): boolean {
  const data = client.getQueryData<T>(queryKey);
  if (data === undefined) return false;
  return isHeroImageReady(pickHero(data));
}

function markViewTransitionActive(): () => void {
  activeVtCount += 1;
  document.documentElement.dataset.vt = '1';
  return () => {
    activeVtCount = Math.max(0, activeVtCount - 1);
    if (activeVtCount === 0) delete document.documentElement.dataset.vt;
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isKeyboardInput(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.input === 'keyboard';
}

function canAnimateHero(): boolean {
  return !prefersReducedMotion() && !isKeyboardInput();
}

/** Chỉ chọn phần tử `<img>` thuần trong khung ảnh để chữ, giá, nhãn quy cách hay nút phóng to không bị kéo theo. */
function findCardImage(link: HTMLElement | null): HTMLImageElement | null {
  if (!link) return null;
  return link.querySelector<HTMLImageElement>(':scope > img, :scope > picture > img');
}

function findDetailImage(container: HTMLElement | null): HTMLImageElement | null {
  if (!container) return null;
  return container.querySelector<HTMLImageElement>('img');
}

function isVisibleInViewport(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return (
    rect.width > 1 &&
    rect.height > 1 &&
    rect.bottom > 0 &&
    rect.top < window.innerHeight &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  );
}

function matchingHeroLinks(transition: HeroTransition, pathname: string): HTMLAnchorElement[] {
  return Array.from(
    document.querySelectorAll<HTMLAnchorElement>(`a[data-hero-transition="${transition}"]`),
  ).filter((anchor) => {
    try {
      return new URL(anchor.href, window.location.href).pathname === pathname;
    } catch {
      return false;
    }
  });
}

function rememberHeroSource(key: string, record: HeroRecord) {
  heroHistory.delete(key);
  heroHistory.set(key, record);
  if (heroHistory.size > MAX_HERO_HISTORY) heroHistory.delete(heroHistory.keys().next().value!);
}

/**
 * Liên kết ảnh thẻ: chỉ nối phần tử `<img>` sang ảnh mở đầu trang chi tiết khi cả hai đầu (dữ liệu và ảnh đích)
 * đã tải xong, đang dùng con trỏ và không bật giảm chuyển động. Bàn phím và ảnh chưa kịp nạp sẽ chuyển ngay.
 * Việc tải trước khi rê chuột/chạm/focus do bộ nghe ý định duy nhất tại `app.tsx` đảm nhiệm.
 */
export function CardPhotoLink({
  to,
  transition,
  warm,
  isReady,
  children,
  style,
  onPointerDown,
  onKeyDown,
  onClick,
  onFocus,
  ...rest
}: Omit<LinkProps, 'to' | 'viewTransition' | 'state'> & {
  to: string;
  transition: HeroTransition;
  warm?: () => void;
  isReady?: () => boolean;
}) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const [animate, setAnimate] = useState(false);
  const location = useLocation();
  const action = useNavigationType();
  const resolved = useResolvedPath(to);
  const moving = useViewTransitionState(to);

  const chosen = chosenKey === location.key;
  const saved = action === 'POP' ? heroHistory.get(location.key) : undefined;
  const returningToHere = Boolean(
    moving &&
    saved &&
    saved.transition === transition &&
    saved.pathname === resolved.pathname &&
    canAnimateHero(),
  );
  const activeHero = moving && canAnimateHero() && (chosen || returningToHere);

  useLayoutEffect(() => {
    if (!activeHero) return;
    const link = linkRef.current;
    const img = findCardImage(link);
    if (!link || !img) return;
    if (returningToHere && saved) {
      const index = matchingHeroLinks(transition, resolved.pathname).indexOf(link);
      if (index !== saved.index) return;
    }
    if (!returningToHere && !isVisibleInViewport(img)) return;
    const unmark = markViewTransitionActive();
    img.style.viewTransitionName = transition;
    return () => {
      if (img.style.viewTransitionName === transition) img.style.viewTransitionName = '';
      unmark();
    };
  }, [activeHero, returningToHere, saved, transition, resolved.pathname]);

  // Chạy sau `usePagePosition` (đã phục hồi cuộn khi Back) và trước khi React Router chốt khung hình mới.
  useEffect(() => {
    if (!activeHero || !returningToHere) return;
    const img = findCardImage(linkRef.current);
    if (!img) return;
    if (!isVisibleInViewport(img) || !canAnimateHero()) {
      if (img.style.viewTransitionName === transition) img.style.viewTransitionName = '';
    }
  }, [activeHero, returningToHere, transition]);

  return (
    <Link
      {...rest}
      ref={linkRef}
      to={to}
      data-hero-transition={transition}
      viewTransition={animate}
      state={{ focusHeading: true }}
      style={style}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        const img = findCardImage(linkRef.current);
        const sourceReady = Boolean(
          img && img.complete && img.naturalWidth > 0 && isVisibleInViewport(img),
        );
        if (sourceReady && img?.currentSrc) markHeroImageLoaded(img.currentSrc);
        const destReady = isReady ? isReady() : true;
        if (!destReady) warm?.();
        const canRun = !prefersReducedMotion() && sourceReady && destReady;
        setAnimate(canRun);
        if (!canRun) setChosenKey(null);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        setAnimate(false);
        setChosenKey(null);
      }}
      onClick={(event) => {
        onClick?.(event);
        if (!animate || isKeyboardInput() || prefersReducedMotion()) {
          setChosenKey(null);
          return;
        }
        const link = linkRef.current;
        const index = link ? matchingHeroLinks(transition, resolved.pathname).indexOf(link) : 0;
        rememberHeroSource(location.key, {
          transition,
          pathname: resolved.pathname,
          index: Math.max(0, index),
        });
        setChosenKey(location.key);
      }}
      onFocus={(event) => {
        onFocus?.(event);
        if (isKeyboardInput()) setAnimate(false);
      }}
    >
      {children}
    </Link>
  );
}

/** Gắn `viewTransitionName` lên đúng phần tử `<img>` mở đầu trang chi tiết khi đang chuyển cảnh. */
export function useHeroTransition<T extends HTMLElement = HTMLDivElement>(
  path: string,
  transition: HeroTransition,
) {
  const ref = useRef<T>(null);
  const settled = useRef(false);
  const moving = useViewTransitionState(path);

  useLayoutEffect(() => {
    if (!moving || !canAnimateHero()) return;
    const img = findDetailImage(ref.current);
    // Khi trang chi tiết mới dựng (chiều đi vào), `useLayoutEffect` con chạy trước `usePagePosition`
    // ở `Layout` (đang sắp cuộn về đầu trang), nên chỉ loại ảnh ngoài khung nhìn khi trang đã ổn định (chiều quay lại).
    if (!img || (settled.current && !isVisibleInViewport(img))) return;
    const unmark = markViewTransitionActive();
    img.style.viewTransitionName = transition;
    return () => {
      if (img.style.viewTransitionName === transition) img.style.viewTransitionName = '';
      unmark();
    };
  }, [moving, transition]);

  useEffect(() => {
    settled.current = true;
    if (!moving) return;
    const img = findDetailImage(ref.current);
    if (!img) return;
    if (!isVisibleInViewport(img) || !canAnimateHero()) {
      if (img.style.viewTransitionName === transition) img.style.viewTransitionName = '';
    }
  }, [moving, transition]);

  return ref;
}

/**
 * Đưa tiêu điểm tới tiêu đề trang chi tiết (`tabIndex={-1}`) khi đi mới từ mọi lối vào (ảnh, tên sản phẩm,
 * spotlight hay thẻ vườn), kể cả khi trang đi qua trạng thái giữ chỗ rồi mới tải xong dữ liệu thật.
 * Không kéo tiêu điểm khi tải thẳng URL, khi Back (`POP`) hoặc khi chỉ đổi tham số trên cùng trang.
 */
export function useArrivalFocus<T extends HTMLElement>(active = true) {
  const ref = useRef<T>(null);
  const { pathname, state } = useLocation();
  const action = useNavigationType();
  const lastFocusedPath = useRef<string | null>(null);
  const shouldFocus =
    active &&
    action !== 'POP' &&
    (action === 'PUSH' || Boolean((state as { focusHeading?: boolean } | null)?.focusHeading));

  useEffect(() => {
    if (!shouldFocus) return;
    const heading = ref.current;
    if (!heading) return;
    const currentFocus = document.activeElement;
    const safeToMove =
      lastFocusedPath.current !== pathname ||
      currentFocus === null ||
      currentFocus === document.body ||
      currentFocus.tagName === 'H1';
    if (!safeToMove) return;
    heading.focus({ preventScroll: true });
    lastFocusedPath.current = pathname;
  }, [shouldFocus, pathname]);

  return ref;
}
