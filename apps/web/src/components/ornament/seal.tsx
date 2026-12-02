import styles from './ornament.module.css';

/**
 * Triện son vuông (TK-47 / TK-08) chỉ dành cho xác nhận của Ban quản lý
 * (nhà vườn đã duyệt, bảng giá chính thức, đánh giá đã xác thực).
 */
export function Seal({
  label = 'BQL xác nhận',
  size = 'md',
  className = '',
}: {
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <span
      className={`${styles.seal} ${size === 'sm' ? styles.sealSm : styles.sealMd} ${className}`.trim()}
    >
      {label}
    </span>
  );
}
