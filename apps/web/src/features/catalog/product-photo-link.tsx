import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { CardPhotoLink, isHeroQueryReady, warmHeroQuery } from '../../components/card-transition';
import { productQuery, type ProductDetail } from './api';

const pickProductHero = (detail: ProductDetail) => (detail.images[0] ?? detail.cover)?.medium;

/** Tải trước chi tiết sản phẩm và ảnh cỡ vừa cho trang đích (không tải ảnh large khi rê chuột). */
export function warmProductDetail(client: QueryClient, slug: string) {
  warmHeroQuery(client, productQuery(slug), pickProductHero);
}

/** Chỉ bật chuyển cảnh nối ảnh khi cả chi tiết sản phẩm và ảnh cỡ vừa đích đều đã tải xong. */
export function isProductDetailReady(client: QueryClient, slug: string): boolean {
  return isHeroQueryReady(client, productQuery(slug).queryKey, pickProductHero);
}

/** Ảnh thẻ hoa dẫn tới trang sản phẩm, có chuyển cảnh ảnh khi cả hai đầu sẵn sàng. */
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
      warm={() => warmProductDetail(client, slug)}
      isReady={() => isProductDetailReady(client, slug)}
      className={className}
      aria-label={label}
      style={style}
    >
      {children}
    </CardPhotoLink>
  );
}
