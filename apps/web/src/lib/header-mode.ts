import { useEffect, useSyncExternalStore } from 'react';

/**
 * Trang có ảnh mở đầu toàn khổ (trang chủ, trang lô) báo cho khung trang để header nằm trong suốt đè
 * lên ảnh khi chưa cuộn (TK-29). Trang không có ảnh (lỗi, đang tải) không gọi nên header đặc.
 */
let hero = false;
const listeners = new Set<() => void>();
const set = (value: boolean) => {
  if (hero === value) return;
  hero = value;
  listeners.forEach((listener) => listener());
};

export function useHeroHeader(active = true) {
  useEffect(() => {
    if (!active) return;
    set(true);
    return () => set(false);
  }, [active]);
}

export function useHeroHeaderState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => hero,
    () => false,
  );
}
