import { useEffect, useState } from 'react';

/**
 * Trả `true` khi `active` đã giữ nguyên `true` lâu hơn `delayMs`. Dùng cho chỉ báo đang mở trang:
 * lần chuyển nhanh (mã trang đã có sẵn) không làm nháy vòng xoay, lần chậm mới hiện chỉ báo.
 */
export function useDelayedFlag(active: boolean, delayMs = 160): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setShown(true), delayMs);
    return () => {
      window.clearTimeout(timer);
      setShown(false);
    };
  }, [active, delayMs]);
  return active && shown;
}
