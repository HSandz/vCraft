import { useLayoutEffect, useSyncExternalStore } from 'react';

/**
 * Trang có ảnh mở đầu toàn khổ báo cho khung trang để header nằm trong suốt đè lên ảnh khi chưa cuộn
 * (TK-29). `null` nghĩa là trang chưa báo (mã trang còn đang tải): khung trang dùng `handle.hero`
 * khai trên route để nội dung không bị đẩy khi trang xuất hiện. Trang lỗi báo `false` để header đặc lại.
 */
let hero: boolean | null = null;
const listeners = new Set<() => void>();
// Hàm cố định để useSyncExternalStore không đăng ký lại ở mỗi lần vẽ.
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const set = (value: boolean | null) => {
  if (hero === value) return;
  hero = value;
  listeners.forEach((listener) => listener());
};

export function useHeroHeader(active = true) {
  // Layout effect: đổi header trước khi trình duyệt vẽ khung đầu tiên của trang.
  useLayoutEffect(() => {
    set(active);
    return () => set(null);
  }, [active]);
}

export function useHeroHeaderState(expected: boolean) {
  const reported = useSyncExternalStore(
    subscribe,
    () => hero,
    () => null,
  );
  return reported ?? expected;
}
