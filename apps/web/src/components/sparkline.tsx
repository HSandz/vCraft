import styles from './sparkline.module.css';

export type SparklineTone = 'night' | 'leaf' | 'son';

/**
 * Biểu đồ đường nhỏ 30 ngày dùng trong StatCard.
 * Theo quy tắc UI (§1.8 ui-ux-review), không vẽ khi có ít hơn 2 điểm hoặc toàn bộ giá trị <= 0.
 */
export function Sparkline({
  values,
  tone = 'night',
  className = '',
}: {
  values: readonly number[];
  tone?: SparklineTone;
  className?: string;
}) {
  if (values.length < 2 || values.every((value) => value <= 0)) {
    return null;
  }

  const width = 120;
  const height = 32;
  const padX = 3;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const points = values.map((val, index) => {
    const x = padX + (index * innerW) / (values.length - 1);
    const y = padY + innerH - ((val - min) / span) * innerH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const first = points[0]!;
  const last = points.at(-1)!;
  const areaPath = `${linePath} L ${last.x} ${height} L ${first.x} ${height} Z`;
  const toneClass = tone === 'leaf' ? styles.leaf : tone === 'son' ? styles.son : styles.night;

  return (
    <svg
      className={`${styles.sparkline} ${toneClass} ${className}`.trim()}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d={areaPath} className={styles.area} />
      <path d={linePath} className={styles.line} />
      <circle cx={last.x} cy={last.y} r="2.4" className={styles.dot} />
    </svg>
  );
}
