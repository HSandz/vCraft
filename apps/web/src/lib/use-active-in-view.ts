import { useLayoutEffect, useRef } from 'react';

interface TabStripOptions {
  /** Nối hai dải cùng mục khi router dựng lại trang con. */
  persistKey?: string;
  scrollActive?: boolean;
}

interface Position {
  x: number;
  width: number;
}

interface SavedStrip extends Position {
  key: string;
  scrollLeft: number;
  time: number;
}

const savedStrips = new Map<string, SavedStrip>();
const ACTIVE =
  '[aria-current="page"], [aria-selected="true"], :scope > button[aria-pressed="true"]';
const ITEMS = '[role="tab"], a, :scope > button[aria-pressed]';

function instant() {
  return (
    document.documentElement.dataset.input === 'keyboard' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Chỉ cuộn chính dải tab khi nhãn bị cắt hoặc nằm trong phần đệm mờ ở mép. */
function reveal(strip: HTMLElement, target: DOMRect, smooth: boolean) {
  const max = strip.scrollWidth - strip.clientWidth;
  if (max <= 1 || !target.width) return;
  const box = strip.getBoundingClientRect();
  const style = getComputedStyle(strip);
  const left = parseFloat(style.paddingLeft) || 0;
  const right = parseFloat(style.paddingRight) || 0;
  const gapLeft = Math.max(16, left);
  const gapRight = Math.max(16, right);
  let distance = 0;
  if (target.width >= box.width - gapLeft - gapRight) {
    distance = target.left - box.left - 8;
  } else if (target.left < box.left + (strip.scrollLeft > 1 ? left : 0) - 0.5) {
    distance = target.left - box.left - gapLeft;
  } else if (target.right > box.right - right + 0.5) {
    distance = target.right - box.right + gapRight;
  }
  const next = Math.max(0, Math.min(max, strip.scrollLeft + distance));
  if (Math.abs(next - strip.scrollLeft) > 1) {
    strip.scrollTo({ left: next, behavior: smooth ? 'smooth' : 'instant' });
  } else if (smooth) {
    // Đổi ý khi dải vẫn đang cuộn về tab cũ. Giữ vị trí hiện tại nếu tab mới đã nhìn trọn.
    strip.scrollTo({ left: strip.scrollLeft, behavior: 'instant' });
  }
}

function place(line: HTMLElement, position: Position | null, snap: boolean) {
  if (snap) line.style.transition = 'none';
  if (position) {
    line.style.transform = `translate3d(${position.x}px, 0, 0) scaleX(${position.width})`;
  }
  line.style.opacity = position ? '1' : '0';
  if (snap) {
    // Chốt điểm xuất phát trước khi bật lại transition cho lần chọn tới.
    void line.offsetWidth;
    line.style.transition = '';
  }
}

/** Dùng chung cho tab và liên kết. Dải nhiều hàng dùng vạch dưới tĩnh của mục được chọn. */
export function useTabStrip<T extends HTMLElement>(
  activeKey: string,
  { persistKey, scrollActive = true }: TabStripOptions = {},
) {
  const stripRef = useRef<T>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    const strip = stripRef.current;
    const line = indicatorRef.current;
    if (!strip || !line) return;

    const initial = !mounted.current;
    mounted.current = true;
    const saved = initial && persistKey ? savedStrips.get(persistKey) : undefined;
    const start = saved && Date.now() - saved.time < 2500 ? saved : undefined;
    if (scrollActive && start) strip.scrollLeft = start.scrollLeft;
    let userScrolled = false;
    const markScroll = () => {
      userScrolled = true;
    };
    let last: Position | null = null;
    let lastWidth = strip.clientWidth;

    const sync = (resizing: boolean) => {
      const target = strip.querySelector<HTMLElement>(ACTIVE)?.getBoundingClientRect();
      if (!target?.width) {
        delete strip.dataset.indicator;
        place(line, null, resizing || instant());
        last = null;
        return;
      }
      const box = strip.getBoundingClientRect();
      const widthChanged = lastWidth !== strip.clientWidth;
      lastWidth = strip.clientWidth;
      const position = {
        x: target.left - box.left + strip.scrollLeft - strip.clientLeft,
        width: target.width,
      };
      const multiRow = Array.from(strip.querySelectorAll(ITEMS)).some((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width && Math.abs(rect.top - target.top) > 4;
      });
      // ResizeObserver báo cả lần đo đầu. Đổi riêng chiều rộng dải vẫn có thể làm khuất nhãn.
      const same =
        last &&
        !multiRow &&
        Math.abs(last.x - position.x) < 0.5 &&
        Math.abs(last.width - position.width) < 0.5;
      if (resizing && same && !widthChanged) return;
      const snap = resizing || (initial && !start) || instant();
      if (scrollActive && !multiRow && (!userScrolled || widthChanged))
        reveal(strip, target, !snap);
      if (same) return;

      if (multiRow) {
        delete strip.dataset.indicator;
        place(line, null, true);
        last = null;
        return;
      }
      if (!snap && start && start.key !== activeKey) place(line, start, true);
      const firstLine = !strip.dataset.indicator && (!start || start.key === activeKey);
      strip.dataset.indicator = 'sliding';
      place(line, position, snap || firstLine);
      last = position;
    };

    sync(false);
    const observer = new ResizeObserver(() => sync(true));
    observer.observe(strip);
    for (const el of strip.querySelectorAll(ITEMS)) observer.observe(el);
    strip.addEventListener('wheel', markScroll, { passive: true });
    strip.addEventListener('touchmove', markScroll, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener('wheel', markScroll);
      strip.removeEventListener('touchmove', markScroll);
      if (!persistKey || !last) return;
      // Nếu bấm tiếp giữa chừng, nối từ vị trí đang nhìn thấy, không nhảy đến đích cũ.
      const rect = line.getBoundingClientRect();
      savedStrips.set(persistKey, {
        key: activeKey,
        x: rect.width
          ? rect.left - strip.getBoundingClientRect().left + strip.scrollLeft - strip.clientLeft
          : last.x,
        width: rect.width || last.width,
        scrollLeft: strip.scrollLeft,
        time: Date.now(),
      });
    };
  }, [activeKey, persistKey, scrollActive]);

  return { stripRef, indicatorRef };
}
