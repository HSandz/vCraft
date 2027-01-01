import { useEffect } from 'react';

/** Nạp lại quyền thanh toán, soát vé và báo không được đón tại mốc tiếp theo do API tính. */
export function useTicketRefresh(
  items: { refreshAfterMs?: number | null }[] | undefined,
  { dataUpdatedAt, refetch }: { dataUpdatedAt: number; refetch: () => Promise<unknown> },
) {
  const next = items?.reduce(
    (min, item) => Math.min(min, item.refreshAfterMs ?? Infinity),
    Infinity,
  );
  useEffect(() => {
    if (next == null || !Number.isFinite(next) || !dataUpdatedAt) return;
    const deadline = dataUpdatedAt + next + 100;
    let timer: number;
    const schedule = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) void refetch();
      else timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [next, dataUpdatedAt, refetch]);
}
