import { useLayoutEffect, useRef } from 'react';

export type ChoiceHighlightAxis = 'horizontal' | 'vertical' | 'auto';

/**
 * Đo ô thật rồi cắt một lớp màu có chữ tương phản ở đúng vị trí đó. Chỉ có các nút
 * hoặc radio thật nhận tương tác. Hỗ trợ hàng ngang, cột dọc hoặc tự nhận biết một trục;
 * khi lưới chia nhiều hàng và nhiều cột thì giữ màu trên từng ô như bình thường.
 */
export function useChoiceHighlight(
  options: readonly { value: string }[],
  value: string,
  onChange: (value: string) => void,
  axis: ChoiceHighlightAxis = 'horizontal',
) {
  const trackRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const requested = useRef<string | null>(null);
  const index = options.findIndex((item) => item.value === value);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const overlay = overlayRef.current;
    if (!track || !overlay) return;
    const items = Array.from(track.querySelectorAll<HTMLElement>('[data-choice]'));
    const item = items[index];
    const label = overlay.children[index];
    const animate = requested.current === value && !!track.dataset.sliding;
    requested.current = null;
    let previous = '';

    const sync = (slide: boolean) => {
      const box = overlay.getBoundingClientRect();
      const target = item?.getBoundingClientRect();
      const copy = label?.getBoundingClientRect();
      if (!target || !copy || !target.width || !target.height) {
        delete track.dataset.sliding;
        previous = '';
        return;
      }
      const sameRow = items.every(
        (el) => Math.abs(el.getBoundingClientRect().top - target.top) <= 2,
      );
      const sameCol = items.every(
        (el) => Math.abs(el.getBoundingClientRect().left - target.left) <= 2,
      );
      const singleAxis =
        axis === 'horizontal' ? sameRow : axis === 'vertical' ? sameCol : sameRow || sameCol;
      if (
        !singleAxis ||
        Math.abs(copy.left - target.left) > 1 ||
        Math.abs(copy.width - target.width) > 1 ||
        Math.abs(copy.top - target.top) > 1 ||
        Math.abs(copy.height - target.height) > 1
      ) {
        delete track.dataset.sliding;
        previous = '';
        return;
      }
      const inset = [
        target.top - box.top,
        box.right - target.right,
        box.bottom - target.bottom,
        target.left - box.left,
      ]
        .map((d) => Math.max(0, d).toFixed(2) + 'px')
        .join(' ');
      // ResizeObserver báo cả lần đo đầu tiên. Không ngắt chuyển động nếu hình học vẫn như cũ.
      if (inset === previous) return;
      previous = inset;
      overlay.toggleAttribute('data-glide', slide);
      overlay.style.clipPath = `inset(${inset} round var(--seg-clip-radius, 999px))`;
      track.dataset.sliding = 'true';
    };

    sync(animate);
    const observer = new ResizeObserver(() => sync(false));
    observer.observe(track);
    for (const el of items) observer.observe(el);
    return () => observer.disconnect();
  }, [axis, index, options.length, value]);

  function select(next: string) {
    if (value === next) return;
    requested.current = document.documentElement.dataset.input === 'pointer' ? next : null;
    onChange(next);
  }
  return { trackRef, overlayRef, select };
}
