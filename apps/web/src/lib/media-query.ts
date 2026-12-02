import { useCallback, useSyncExternalStore } from 'react';

const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

export function useMinWidth(minWidth: number): boolean {
  const query = `(min-width: ${minWidth}px)`;
  // Hàm đăng ký giữ nguyên giữa các lần vẽ để không gỡ rồi gắn lại listener.
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!supported()) return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener('change', onStoreChange);
      return () => list.removeEventListener('change', onStoreChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => (supported() ? window.matchMedia(query).matches : true),
    () => true,
  );
}
