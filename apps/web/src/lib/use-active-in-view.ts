import { useEffect, useRef } from 'react';

/**
 * Dải tab cuộn ngang trên màn hẹp: đưa mục đang chọn vào giữa dải, để mở thẳng một tab ở cuối vẫn thấy
 * tên của nó. Chỉ cuộn dải, không cuộn trang.
 */
export function useActiveInView<T extends HTMLElement>(selected: string) {
  const strip = useRef<T>(null);
  useEffect(() => {
    const node = strip.current;
    const active = node?.querySelector<HTMLElement>(
      '[aria-current="page"], [aria-selected="true"]',
    );
    if (!node || !active || node.scrollWidth <= node.clientWidth) return;
    const box = node.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    node.scrollLeft += item.left + item.width / 2 - (box.left + box.width / 2);
  }, [selected]);
  return strip;
}
