import { useCallback } from 'react';
import { useNavigate, type NavigateOptions, type To } from 'react-router';

/**
 * Điều hướng có View Transitions API khi trình duyệt hỗ trợ và người dùng không bật giảm chuyển động.
 */
export function useTransitionNavigate() {
  const navigate = useNavigate();
  return useCallback(
    (to: To, options?: NavigateOptions) => {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void | Promise<void>) => unknown;
      };
      if (!reduced && typeof doc.startViewTransition === 'function') {
        doc.startViewTransition(() => {
          void navigate(to, options);
        });
        return;
      }
      void navigate(to, options);
    },
    [navigate],
  );
}
