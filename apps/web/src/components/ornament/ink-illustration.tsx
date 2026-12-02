import type { ReactNode } from 'react';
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

/**
 * Minh họa nét mực dự phòng dùng `currentColor` trên lưới 120×120 khi tệp vector của việc 1B chưa gộp.
 * Khi `./ink/<name>.svg` tồn tại sẽ tự động ưu tiên dùng bản 1B.
 */
const FALLBACK_INK: Record<Exclude<InkName, 'chrysanthemum-8'>, () => ReactNode> = {
  bicycle: () => (
    <>
      <circle cx="32" cy="84" r="18" />
      <circle cx="88" cy="84" r="18" />
      <path d="M32 84l18-32h24l14 32M50 52l-6-12h-10M74 52l4-16h10M48 84l12-22" />
      <path d="M22 44c6-12 22-14 30-4-10 4-20 6-30 4Z" />
      <path d="M24 38c3-9 12-14 19-10M34 33c4-7 12-9 17-4" />
    </>
  ),
  'carry-pole': () => (
    <>
      <path d="M16 44q44-16 88 0" />
      <path d="M26 44l-6 28h16l-6-28M94 44l-6 28h16l-6-28" />
      <path d="M16 72c6 12 18 12 24 0M84 72c6 12 18 12 24 0" />
      <circle cx="28" cy="64" r="4" />
      <circle cx="96" cy="64" r="4" />
    </>
  ),
  greenhouse: () => (
    <>
      <path d="M16 94V52c0-20 20-34 44-34s44 14 44 34v42H16Z" />
      <path d="M60 18v76M36 28v66M84 28v66M16 58h88M48 94V68h24v26" />
    </>
  ),
  'lamp-post': () => (
    <>
      <path d="M60 98V28M44 98h32M60 28c0-8 14-8 14 0" />
      <path d="M66 32h16l-4 10H70l-4-10Z" />
      <path d="M74 48v8M62 46l-6 6M86 46l6 6M22 98h76" />
    </>
  ),
  'night-market': () => (
    <>
      <path d="M18 46l10-20h64l10 20H18Z" />
      <path d="M26 46v48M94 46v48M18 72h84M40 72l-4-16h12l-4 16M68 72l-4-16h12l-4 16" />
      <circle cx="60" cy="34" r="4" />
    </>
  ),
  'watering-can': () => (
    <>
      <path d="M40 50h36v38H40zM76 54c14 0 14 26 0 26M40 74l-20-16" />
      <path d="M14 54l8-8 6 6-8 8-6-6ZM48 50c0-10 20-10 20 0" />
    </>
  ),
  shears: () => (
    <>
      <path d="M34 86L76 28M86 86L44 28" />
      <circle cx="32" cy="88" r="10" />
      <circle cx="88" cy="88" r="10" />
      <circle cx="60" cy="54" r="3" />
    </>
  ),
  'kraft-bunch': () => (
    <>
      <path d="M40 52l20 46 20-46H40Z" />
      <path d="M44 74h32M48 44c-6-10 4-20 12-12 8-8 18 2 12 12" />
      <circle cx="48" cy="36" r="7" />
      <circle cx="60" cy="30" r="8" />
      <circle cx="72" cy="36" r="7" />
    </>
  ),
  'seedling-tray': () => (
    <>
      <path d="M18 72h84l-8 20H26l-8-20Z" />
      <path d="M36 72V54m0 0c-8-4-10-12-2-14 4 4 4 10 2 14Zm0 0c8-4 10-12 2-14-4 4-4 10-2 14Z" />
      <path d="M60 72V48m0 0c-8-4-10-12-2-14 4 4 4 10 2 14Zm0 0c8-4 10-12 2-14-4 4-4 10-2 14Z" />
      <path d="M84 72V54m0 0c-8-4-10-12-2-14 4 4 4 10 2 14Zm0 0c8-4 10-12 2-14-4 4-4 10-2 14Z" />
    </>
  ),
  'map-cartouche': () => (
    <>
      <rect x="14" y="26" width="92" height="68" rx="8" />
      <path d="M22 34h76v52H22zM14 40c8 0 8-14 0-14M106 40c-8 0-8-14 0-14M14 80c8 0 8 14 0 14M106 80c-8 0-8 14 0 14" />
    </>
  ),
  'map-compass': () => (
    <>
      <circle cx="60" cy="60" r="38" />
      <path d="M60 16v88M16 60h88M60 28l10 32-10 32-10-32 10-32Z" />
      <circle cx="60" cy="60" r="5" />
    </>
  ),
  'map-greenhouse-cluster': () => (
    <>
      <path d="M14 86V56c0-12 12-22 24-22s24 10 24 22v30H14Z" />
      <path d="M56 86V48c0-14 12-24 25-24s25 10 25 24v38H56Z" />
      <path d="M38 34v52M81 24v62M14 66h48M56 60h50" />
    </>
  ),
  'map-market': () => (
    <>
      <path d="M16 50l14-22h60l14 22H16Z" />
      <path d="M24 50v40h72V50M48 90V66h24v24" />
    </>
  ),
  'map-lamp-field': () => (
    <>
      <path d="M14 90l28-36h36l28 36M28 74h64M38 62h44" />
      <path d="M34 54V32m26 22V28m26 26V32" />
      <circle cx="34" cy="28" r="3" />
      <circle cx="60" cy="24" r="3" />
      <circle cx="86" cy="28" r="3" />
    </>
  ),
  'map-lane': () => (
    <>
      <path d="M24 96C38 66 82 54 96 24M44 96C56 72 88 60 104 34" />
      <path d="M18 46h28M70 84h30" />
    </>
  ),
};

export function hasInkIllustration(name: InkName): boolean {
  return (
    Boolean(INK_FILES[`./ink/${name}.svg`]) || name === 'chrysanthemum-8' || name in FALLBACK_INK
  );
}

/**
 * Hiển thị minh họa nét mực SVG từ việc 1B theo tên, tô bằng `currentColor`.
 * Khi tệp SVG của việc 1B chưa gộp, tự động dùng nét mực đơn sắc dự phòng gọn nhẹ.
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
    const Fallback = FALLBACK_INK[name];
    return (
      <span
        className={`${styles.ink} ${className}`.trim()}
        style={{ width: size, height: size }}
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <svg
          viewBox="0 0 120 120"
          width={size}
          height={size}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <Fallback />
        </svg>
      </span>
    );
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
