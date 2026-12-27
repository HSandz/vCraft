import type { ReactNode } from 'react';
import styles from './detail-layout.module.css';

/**
 * Bố cục trang chi tiết (R3): cột chính và cột phải 340–380 px dính khi cuộn, chia hai cột từ 960 px
 * bề ngang nội dung. Khi một cột, `asideFirst` đưa trạng thái và việc cần làm lên trước.
 * Phần phụ ít cần hơn (ví dụ lịch sử) có thể đưa vào `asideEnd` để xếp sau nội dung.
 */
export function DetailLayout({
  aside,
  asideFirst = false,
  asideEnd,
  children,
}: {
  aside: ReactNode;
  asideFirst?: boolean;
  asideEnd?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <div className={styles.grid}>
        <div className={styles.main}>{children}</div>
        <div
          className={`${styles.aside} ${asideFirst ? styles.first : ''}`.trim()}
          data-detail-column
        >
          {aside}
          {asideEnd && <div className={styles.afterMain}>{asideEnd}</div>}
        </div>
      </div>
    </div>
  );
}

/**
 * Bố cục trang tạo/sửa (R4): form ở cột chính, xem trước hoặc ghi chú ở cột phải, thanh lưu dính đáy.
 * Nút lưu nằm ngoài thẻ `form` thì nối bằng thuộc tính `form`.
 */
export function FormLayout({
  aside,
  actions,
  children,
}: {
  aside?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <div className={aside ? styles.grid : undefined}>
        <div className={styles.main}>
          {children}
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
        {aside && <div className={styles.aside}>{aside}</div>}
      </div>
    </div>
  );
}
