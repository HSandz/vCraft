import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Drawer } from '../../components/drawer';
import { PriceTag } from '../../components/design';
import { ActionLink, ErrorState, Loading, Photo } from '../../components/ui';
import { money, unitName } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import { useSession } from '../auth/api';
import { AddToCart, retailPriceOf } from '../retail/add-to-cart';
import { getProduct, type ProductDetail } from './api';
import styles from './quick-view.module.css';

export function ProductQuickView({
  slug,
  onClose,
}: {
  slug: string | null;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: ['product', 'quick-view', slug],
    queryFn: ({ signal }) => getProduct(slug!, signal),
    enabled: Boolean(slug),
  });

  return (
    <Drawer
      open={Boolean(slug)}
      title={query.data ? keepUnits(query.data.name) : 'Xem nhanh sản phẩm'}
      onClose={onClose}
      closeLabel="Đóng xem nhanh"
    >
      {query.isPending ? (
        <Loading label="Đang mở thông tin sản phẩm…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <QuickViewContent key={query.data.id} product={query.data} onNavigate={onClose} />
      )}
    </Drawer>
  );
}

function QuickViewContent({
  product: p,
  onNavigate,
}: {
  product: ProductDetail;
  onNavigate: () => void;
}) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    () => (p.variants?.find((v) => retailPriceOf(p, v) !== null) ?? p.variants?.[0])?.id ?? null,
  );
  const role = useSession().data?.user?.role;
  const canQuote = !role || role === 'buyer';
  const activeVariant = p.variants?.find((v) => v.id === selectedVariantId) ?? null;
  const retailPrice = activeVariant ? retailPriceOf(p, activeVariant) : null;
  const displayedPrice = activeVariant?.wholesalePrice ?? p.referencePrice;
  const displayedUnit = activeVariant?.unit ?? p.unit;
  const sellsWholesale = p.wholesaleEnabled !== false;

  const quoteParams = new URLSearchParams({
    'san-pham': p.id,
    'mat-hang': p.slug,
    'nha-vuon': p.artisan.slug,
  });

  return (
    <div className={styles.body}>
      <div className={styles.media}>
        <div className={styles.mainPhoto}>
          <Photo
            media={p.images[photoIndex] ?? p.cover}
            alt={p.name}
            large
            eager
            sizes="(max-width: 767px) 92vw, 440px"
          />
        </div>
        {p.images.length > 1 && (
          <div className={styles.thumbs} aria-label="Ảnh sản phẩm">
            {p.images.map((image, i) => (
              <button
                key={image.id}
                type="button"
                aria-pressed={i === photoIndex}
                aria-label={`Xem ảnh ${i + 1}`}
                onClick={() => setPhotoIndex(i)}
              >
                <Photo media={image} alt={`Ảnh ${i + 1} của ${p.name}`} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={styles.meta}>
        {p.category && <span>{p.category.name}</span>}
        <span aria-hidden="true">·</span>
        <Link to={`/nha-vuon/${p.artisan.slug}`} onClick={onNavigate}>
          {p.artisan.name}
        </Link>
        {p.artisan.metrics && p.artisan.metrics.reviewCount > 0 && (
          <span>
            ★ {p.artisan.metrics.averageRating.toFixed(1)} ({p.artisan.metrics.reviewCount})
          </span>
        )}
      </div>

      <h3 className={styles.title}>{keepUnits(p.name)}</h3>
      {p.description && <p className={styles.desc}>{p.description}</p>}

      {p.variants && p.variants.length > 0 && (
        <div className={styles.variants} role="group" aria-label="Chọn quy cách sản phẩm">
          {p.variants.map((variant) => (
            <button
              key={variant.id}
              type="button"
              className={styles.variantBtn}
              aria-pressed={activeVariant?.id === variant.id}
              onClick={() => setSelectedVariantId(variant.id)}
            >
              <strong>{variant.label}</strong>
              <small>
                {variant.stockQty > 0
                  ? `Còn ${variant.stockQty.toLocaleString('vi-VN')} ${unitName[variant.unit] ?? variant.unit}`
                  : 'Tạm hết'}
              </small>
            </button>
          ))}
        </div>
      )}

      {retailPrice !== null && activeVariant && (
        <div className={styles.buyBox}>
          <p className={styles.retailPrice}>
            <strong>{money(retailPrice)}</strong> /{' '}
            {unitName[activeVariant.unit] ?? activeVariant.unit}
          </p>
          <AddToCart variant={activeVariant} />
        </div>
      )}

      {sellsWholesale && (
        <div className={styles.buyBox}>
          <PriceTag
            price={displayedPrice}
            unit={unitName[displayedUnit] ?? displayedUnit}
            updatedAt={p.priceUpdatedAt}
          />
          {canQuote && (
            <ActionLink
              to={`/yeu-cau-bao-gia/tao?${quoteParams}`}
              tone={retailPrice !== null ? 'secondary' : 'primary'}
            >
              Yêu cầu báo giá sỉ
            </ActionLink>
          )}
        </div>
      )}

      <div className={styles.footerLinks}>
        <Link className={styles.detailLink} to={`/hoa/${p.slug}`} onClick={onNavigate}>
          Xem chi tiết sản phẩm →
        </Link>
        {p.batches[0] && (
          <Link className={styles.detailLink} to={`/lo/${p.batches[0].code}`} onClick={onNavigate}>
            Nhật ký lô {p.batches[0].code}
          </Link>
        )}
      </div>
    </div>
  );
}
