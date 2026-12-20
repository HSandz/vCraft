import type { CSSProperties, ReactNode } from 'react';
import styles from './fact-list.module.css';

export interface FactItem {
  label: string;
  /** Giá trị rỗng (`null`, `undefined`, `''`, `false`) thì bỏ cả dòng, không hiện “—” vô nghĩa. */
  value: ReactNode;
  /** Dòng phụ nhỏ dưới giá trị (đơn vị, ghi chú ngắn, thời điểm cập nhật). */
  hint?: ReactNode;
  /** Chiếm trọn hàng: địa chỉ, ghi chú dài, danh sách. */
  wide?: boolean;
}

/**
 * Danh sách dữ kiện nhãn → giá trị dùng chung (thẻ `<dl>`). Thay cho các dòng chữ ghép nhiều dữ kiện
 * bằng dấu “·” hay chuỗi “Nhãn: giá trị” liền nhau: mỗi dữ kiện có nhãn nhỏ màu nhạt ở trên và giá trị
 * đậm ở dưới, nên đọc lướt được.
 *
 * - `grid` (mặc định): lưới tự chia cột theo bề rộng, hợp với phần thông tin trong thẻ hay bảng điều khiển.
 * - `rows`: nhãn trái, giá trị phải, mỗi dữ kiện một hàng có đường kẻ; hợp với cột phụ hẹp, bảng tiền.
 */
export function FactList({
  items,
  layout = 'grid',
  min = '10rem',
  className = '',
}: {
  items: FactItem[];
  layout?: 'grid' | 'rows';
  /** Bề rộng tối thiểu một cột ở bố cục `grid`. */
  min?: string;
  className?: string;
}) {
  const shown = items.filter(
    (item) =>
      item.value !== null && item.value !== undefined && item.value !== '' && item.value !== false,
  );
  if (!shown.length) return null;
  return (
    <dl
      className={`${styles.facts} ${layout === 'rows' ? styles.rows : styles.grid} ${className}`.trim()}
      style={layout === 'grid' ? ({ '--fact-min': min } as CSSProperties) : undefined}
    >
      {shown.map((item) => (
        <div key={item.label} className={item.wide ? styles.wide : undefined}>
          <dt>{item.label}</dt>
          <dd>
            {item.value}
            {item.hint && <small>{item.hint}</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
