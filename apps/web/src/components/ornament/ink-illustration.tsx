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

// Mỗi tệp là một đường nét đơn sắc. Chỉ lấy địa chỉ tệp, không nhúng nội dung SVG vào gói chính.
const INK_FILES = import.meta.glob<string>('./ink/*.svg', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

/**
 * Minh họa nét mực: SVG làm mặt nạ, màu lấy từ `currentColor` của nơi đặt. Trình duyệt chỉ tải tệp
 * khi minh họa thật sự được vẽ và giữ riêng trong bộ nhớ đệm.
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
  return (
    <span
      className={`${styles.ink} ${className}`.trim()}
      style={{
        width: size,
        height: size,
        maskImage: `url("${INK_FILES[`./ink/${name}.svg`]}")`,
      }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
