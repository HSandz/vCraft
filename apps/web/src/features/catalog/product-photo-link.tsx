import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { CardPhotoLink } from '../../components/card-transition';
import { productQuery } from './api';

/** Ảnh thẻ hoa dẫn tới trang sản phẩm, có chuyển cảnh ảnh. */
export function ProductPhotoLink({
  slug,
  variantId,
  className,
  'aria-label': label,
  style,
  children,
}: {
  slug: string;
  variantId?: string;
  className?: string;
  'aria-label'?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  const client = useQueryClient();
  return (
    <CardPhotoLink
      to={`/hoa/${slug}` + (variantId ? '?quy-cach=' + variantId : '')}
      transition="product-hero"
      warm={() => void client.prefetchQuery(productQuery(slug))}
      className={className}
      aria-label={label}
      style={style}
    >
      {children}
    </CardPhotoLink>
  );
}
