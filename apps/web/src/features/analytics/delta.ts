/** Thay đổi doanh số so với kỳ liền trước; kỳ trước bằng 0 thì không có tỷ lệ để nói. */
export function revenueChange(current: string, previous: string) {
  const before = Number(previous);
  if (before <= 0) return { text: 'Kỳ trước chưa có doanh số', tone: 'flat' as const };
  const percent = ((Number(current) - before) / before) * 100;
  const rounded = Math.round(Math.abs(percent) * 10) / 10;
  if (rounded === 0) return { text: 'Không đổi', tone: 'flat' as const };
  const text = rounded.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  return percent > 0
    ? { text: `Tăng ${text}%`, tone: 'up' as const }
    : { text: `Giảm ${text}%`, tone: 'down' as const };
}

/** Chênh lệch số đếm so với kỳ trước: "+4", "−6"; không đổi hoặc chưa có kỳ trước thì bỏ trống. */
export function countChange(current: number, previous: number | undefined) {
  if (previous === undefined || current === previous) return null;
  const diff = current - previous;
  return diff > 0
    ? { text: `+${diff.toLocaleString('vi-VN')}`, tone: 'up' as const }
    : { text: `−${(-diff).toLocaleString('vi-VN')}`, tone: 'down' as const };
}
