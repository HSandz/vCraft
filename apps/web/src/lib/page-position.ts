import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

interface ReadingPosition {
  url: string;
  y: number;
  link?: { href: string; index: number; top: number };
}

function linksTo(href: string) {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href]')).filter(
    (link) => link.href === href && link.getClientRects().length > 0,
  );
}

// Đợi truy vấn hoặc phần trang tải muộn. Ngừng ngay khi người dùng tự di chuyển.
function whenReady(restore: () => boolean) {
  if (restore()) return;
  const observer = new MutationObserver(() => {
    if (restore()) stop();
  });
  const controller = new AbortController();
  const timeout = window.setTimeout(stop, 5000);
  function stop() {
    window.clearTimeout(timeout);
    observer.disconnect();
    controller.abort();
  }
  observer.observe(document.getElementById('main-content') ?? document.body, {
    childList: true,
    subtree: true,
  });
  for (const type of ['keydown', 'wheel', 'pointerdown', 'touchstart']) {
    window.addEventListener(type, stop, { signal: controller.signal, passive: true });
  }
  return stop;
}

function restoreReading(position: ReadingPosition, onPositionChange?: (y: number) => void) {
  const { link, y } = position;
  window.scrollTo({ top: y, behavior: 'instant' });
  // Báo ngay đích cuộn để header không lóe trạng thái sai (trong suốt trên nền sáng) trước khi DOM tải đủ chiều cao.
  onPositionChange?.(Math.max(window.scrollY, y));
  return whenReady(() => {
    if (!link) {
      window.scrollTo({ top: y, behavior: 'instant' });
      const reached = Math.abs(window.scrollY - y) < 2;
      if (reached) onPositionChange?.(window.scrollY);
      return reached;
    }
    const origin = linksTo(link.href)[link.index];
    if (!origin) return false;
    // Một liên kết ảnh và tên hoa có thể trỏ tới cùng URL. Trả đúng điểm kích hoạt.
    window.scrollBy({ top: origin.getBoundingClientRect().top - link.top, behavior: 'instant' });
    origin.focus({ preventScroll: true });
    onPositionChange?.(window.scrollY);
    return true;
  });
}

/** Theo từng lần mở trong lịch sử. Bộ lọc, hộp thoại và chọn quy cách không làm trang nhảy lên đầu. */
export function usePagePosition(onPositionChange?: (y: number) => void) {
  const location = useLocation();
  const action = useNavigationType();
  const previous = useRef<string | undefined>(undefined);
  const positions = useRef(new Map<string, ReadingPosition>());

  useLayoutEffect(() => {
    const original = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = original;
    };
  }, []);

  useLayoutEffect(() => {
    const { pathname, search, hash, key } = location;
    const url = pathname + search + hash;
    const history = positions.current;
    const comingBack = (location.state as { returnToList?: boolean } | null)?.returnToList;
    const saved =
      action === 'POP'
        ? history.get(key)
        : comingBack
          ? Array.from(history.values()).findLast((item) => item.url === url)
          : undefined;
    let stop: (() => void) | undefined;
    if (saved) {
      stop = restoreReading(saved, onPositionChange);
    } else if (hash) {
      let id = hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        /* Giữ nguyên phần neo chưa mã hóa đúng. */
      }
      stop = whenReady(() => {
        const target = document.getElementById(id);
        if (!target) return false;
        target.scrollIntoView({ block: 'start', behavior: 'instant' });
        onPositionChange?.(window.scrollY);
        return true;
      });
    } else if (previous.current !== pathname) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      onPositionChange?.(0);
    } else {
      onPositionChange?.(window.scrollY);
    }
    previous.current = pathname;

    const entry: ReadingPosition = { url, y: window.scrollY };
    const record = () => {
      entry.y = window.scrollY;
    };
    const rememberLink = (event: MouseEvent) => {
      // Ghi lại vị trí cuộn ngay lúc nhấp (pha capture, trước khi router đổi DOM và có thể nén chiều cao trang).
      record();
      if (!(event.target instanceof Element) || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      const link =
        event.target.closest<HTMLAnchorElement>('a[href]') ??
        event.target.closest('tr')?.querySelector<HTMLAnchorElement>('th a[href]');
      if (
        !link?.closest('main') ||
        link.origin !== window.location.origin ||
        link.pathname === pathname
      )
        return;
      const index = linksTo(link.href).indexOf(link);
      if (index < 0) return;
      record();
      entry.link = { href: link.href, index, top: link.getBoundingClientRect().top };
    };
    window.addEventListener('scroll', record, { passive: true });
    document.addEventListener('click', rememberLink, true);
    return () => {
      stop?.();
      window.removeEventListener('scroll', record);
      document.removeEventListener('click', rememberLink, true);
      history.delete(key);
      history.set(key, entry);
      if (history.size > 80) history.delete(history.keys().next().value!);
    };
  }, [location, action, onPositionChange]);
}
