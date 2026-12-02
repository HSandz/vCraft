export type SeasonKey = 'dong' | 'xuan' | 'he' | 'thu';

export function seasonKeyForMonth(month: number): SeasonKey {
  if (month === 12 || month <= 2) return 'dong';
  if (month <= 5) return 'xuan';
  if (month <= 8) return 'he';
  return 'thu';
}

export function seasonLabel(season: SeasonKey): string {
  switch (season) {
    case 'dong':
      return 'Mùa đông · cúc thắp đèn';
    case 'xuan':
      return 'Mùa xuân · hồng và ly trong sương';
    case 'he':
      return 'Mùa hè · hướng dương và đồng tiền';
    case 'thu':
      return 'Mùa thu · lay ơn và họa mi';
  }
}

export function nextMonthFromKey(current: number, key: string): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (current % 12) + 1;
    case 'ArrowLeft':
    case 'ArrowUp':
      return ((current + 10) % 12) + 1;
    case 'Home':
      return 1;
    case 'End':
      return 12;
    default:
      return null;
  }
}

/** Góc (rad) cho tâm của tháng 1..12, đặt tháng 12 ở đỉnh (-90°) hoặc tháng 1 ở đỉnh (-90°). */
export function monthAngleDeg(month: number): number {
  return (month - 1) * 30 - 90;
}

export function polarPoint(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.cos(rad)).toFixed(2)),
    y: Number((cy + radius * Math.sin(rad)).toFixed(2)),
  };
}

/** Đường dẫn SVG cung tròn từ góc bắt đầu đến kết thúc (chiều kim đồng hồ). */
export function arcPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarPoint(cx, cy, radius, startDeg);
  const end = polarPoint(cx, cy, radius, endDeg);
  const span = (((endDeg - startDeg) % 360) + 360) % 360;
  const largeArc = span > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}
