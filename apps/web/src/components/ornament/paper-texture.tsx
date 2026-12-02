import type { ReactNode } from 'react';
import { BrandImage, hasBrandImage } from '../brand-image';
import styles from './ornament.module.css';

export type PaperVariant = 'giay-do' | 'kraft';

/**
 * Bề mặt giấy dó hoặc giấy kraft (TK-48 / TK-09), chỉ dùng cho khối câu chuyện,
 * nền form đăng nhập và tem. Nâng cấp bằng ảnh kết cấu thật khi việc 1B đã gộp.
 */
export function PaperTexture({
  variant = 'giay-do',
  as: Tag = 'div',
  className = '',
  children,
}: {
  variant?: PaperVariant;
  as?: 'div' | 'section' | 'aside' | 'article';
  className?: string;
  children: ReactNode;
}) {
  const brandKey = `texture-${variant}`;
  return (
    <Tag
      className={`${styles.paper} ${variant === 'kraft' ? styles.paperKraft : ''} ${className}`.trim()}
    >
      {hasBrandImage(brandKey) ? (
        <BrandImage
          name={brandKey}
          alt=""
          sizes="(max-width: 767px) 100vw, 512px"
          className={styles.paperImage}
        />
      ) : (
        <span className={styles.paperFiber} aria-hidden="true" />
      )}
      {children}
    </Tag>
  );
}
