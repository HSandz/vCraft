import { ChrysanthemumMark } from './flower-mark';
import styles from './ornament.module.css';

export type InkName =
  | 'bicycle'
  | 'carry-pole'
  | 'greenhouse'
  | 'lamp-post'
  | 'night-market'
  | 'watering-can'
  | 'shears'
  | 'kraft-bunch'
  | 'seedling-tray'
  | 'chrysanthemum-8'
  | 'map-cartouche'
  | 'map-compass'
  | 'map-greenhouse-cluster'
  | 'map-market'
  | 'map-lamp-field'
  | 'map-lane';

const INK_FILES = import.meta.glob<string>('./ink/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
});

function parseStaticSvg(raw: string): { viewBox: string; inner: string } | null {
  const match = raw.match(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/i);
  if (!match) return null;
  const attrs = match[1] ?? '';
  const viewBoxMatch = attrs.match(/viewBox=["']([^"']+)["']/i);
  const viewBox = viewBoxMatch?.[1] ?? '0 0 1024 1024';
  const cleaned = (match[2] ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
  return { viewBox, inner: cleaned };
}

export function hasInkIllustration(name: InkName): boolean {
  return Boolean(INK_FILES[`./ink/${name}.svg`]) || name === 'chrysanthemum-8';
}

/**
 * Hiển thị minh họa nét mực SVG từ việc 1B theo tên, tô bằng `currentColor`.
 * Không tự vẽ tạm hình giả cho các tên chưa gộp từ 1B; riêng `chrysanthemum-8`
 * dùng được biểu tượng hoa cúc tám cánh từ logo hiện có cho tới khi có SVG 1B.
 */
export function InkIllustration({
  name,
  size = 120,
  label,
  className = '',
}: {
  name: InkName;
  size?: number;
  label?: string;
  className?: string;
}) {
  const raw = INK_FILES[`./ink/${name}.svg`];
  const parsed = raw ? parseStaticSvg(raw) : null;

  if (!parsed) {
    if (name === 'chrysanthemum-8') {
      return (
        <span
          className={`${styles.ink} ${className}`.trim()}
          style={{ width: size, height: size }}
          role={label ? 'img' : undefined}
          aria-label={label}
          aria-hidden={label ? undefined : true}
        >
          <ChrysanthemumMark size={size} />
        </span>
      );
    }
    return null;
  }

  return (
    <span
      className={`${styles.ink} ${className}`.trim()}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg
        viewBox={parsed.viewBox}
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
        focusable="false"
        dangerouslySetInnerHTML={{ __html: parsed.inner }}
      />
    </span>
  );
}
