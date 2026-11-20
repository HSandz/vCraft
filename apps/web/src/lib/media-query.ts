import { useSyncExternalStore } from 'react';

export function useMinWidth(minWidth: number): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => undefined;
      }
      const query = window.matchMedia(`(min-width: ${minWidth}px)`);
      query.addEventListener('change', onStoreChange);
      return () => query.removeEventListener('change', onStoreChange);
    },
    () =>
      typeof window === 'undefined' || typeof window.matchMedia !== 'function'
        ? true
        : window.matchMedia(`(min-width: ${minWidth}px)`).matches,
    () => true,
  );
}
