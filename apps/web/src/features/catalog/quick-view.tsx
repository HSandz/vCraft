import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Drawer } from '../../components/drawer';
import { PriceTag } from '../../components/design';
import { ActionLink, ErrorState, Loading, Photo } from '../../components/ui';
import { money, unitName, decimal } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import { AddToCart, retailPriceOf } from '../retail/add-to-cart';
import { OwnProductNote, useFarmRelation } from '../retail/own-farm';
import { getProduct, initialVariant, type ProductDetail } from './api';
import styles from './quick-view.module.css';

export function ProductQuickView({
  slug,
  onClose,
  variantId,
}: {
  variantId?: string;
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
        <QuickViewContent
          variantId={variantId}
          key={query.data.id}
          product={query.data}
          onNavigate={onClose}
        />
      )}
    </Drawer>
  );
}

function QuickViewContent({
  product: p,
  variantId,
  onNavigate,
}: {
  product: ProductDetail;
  variantId?: string;
  onNavigate: () => void;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    () => initialVariant(p, variantId)?.id ?? null,
  );
  const relation = useFarmRelation(p.artisan.slug);
  const canQuote = relation === 'none';
  const activeVariant = p.variants?.find((v) => v.id === selectedVariantId) ?? null;
  const retailPrice = activeVariant ? retailPriceOf(p, activeVariant) : null;
  const sellsRetail = Boolean(p.variants?.some((v) => retailPriceOf(p, v) !== null));
  const displayedPrice = activeVariant?.wholesalePrice ?? p.referencePrice;
  const displayedUnit = activeVariant?.unit ?? p.unit;
  const sellsWholesale = p.wholesaleEnabled !== false;

  const quoteParams = new URLSearchParams({
    ...(activeVariant && { 'quy-cach': activeVariant.id }),
    'san-pham': p.id,
    'mat-hang': p.slug,
    'nha-vuon': p.artisan.slug,
  });

  return (
    <div className={styles.body}>
      <div className={styles.mainPhoto}>
        <Photo media={p.images[0] ?? p.cover} alt={p.name} eager sizes="420px" />
      </div>
      <div className={styles.meta}>
        {p.category && <span>{p.category.name}</span>}
        <span aria-hidden="true">·</span>
        <Link to={`/nha-vuon/${p.artisan.slug}`} onClick={onNavigate}>
          {p.artisan.name}
        </Link>
        {p.artisan.metrics && p.artisan.metrics.reviewCount > 0 && (
          <span>
            ★ {decimal(p.artisan.metrics.averageRating)} ({p.artisan.metrics.reviewCount})
          </span>
        )}
      </div>

      {p.variants && p.variants.length > 0 && (
        <div className={styles.variantSection}>
          <p className={styles.sectionLabel}>Phân loại &amp; quy cách</p>
          <div className={styles.variants} role="group" aria-label="Chọn quy cách sản phẩm">
            {p.variants.map((variant) => {
              const vRetail = retailPriceOf(p, variant);
              return (
                <button
                  key={variant.id}
                  type="button"
                  className={styles.variantBtn}
                  aria-pressed={activeVariant?.id === variant.id}
                  onClick={() => setSelectedVariantId(variant.id)}
                >
                  <strong>{variant.label}</strong>
                  {vRetail !== null && (
                    <span className={styles.variantPrice}>
                      {money(vRetail)} / {unitName[variant.unit] ?? variant.unit}
                    </span>
                  )}
                  <small>
                    {variant.stockQty > 0
                      ? `Còn ${variant.stockQty.toLocaleString('vi-VN')} ${unitName[variant.unit] ?? variant.unit}`
                      : 'Tạm hết'}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {sellsRetail && activeVariant && (
        <div className={styles.buyBox}>
          <div className={styles.buyHead}>
            <strong>Mua lẻ</strong>
            {retailPrice !== null && (
              <p className={styles.retailPrice} aria-live="polite">
                <strong>{money(retailPrice)}</strong> /{' '}
                {unitName[activeVariant.unit] ?? activeVariant.unit}
              </p>
            )}
          </div>
          {retailPrice === null ? (
            <p className={styles.note}>Quy cách này chưa bán lẻ. Chọn quy cách khác để mua lẻ.</p>
          ) : (
            <AddToCart variant={activeVariant} artisanSlug={p.artisan.slug} />
          )}
        </div>
      )}

      {sellsWholesale && (
        <div className={styles.buyBox}>
          <PriceTag
            subdued={retailPrice !== null}
            caption="Giá sỉ tham khảo"
            price={displayedPrice}
            unit={unitName[displayedUnit] ?? displayedUnit}
            updatedAt={p.priceUpdatedAt}
          />
          {p.minWholesaleQty && (
            <p className={styles.note}>
              Đặt sỉ tối thiểu {p.minWholesaleQty.toLocaleString('vi-VN')}{' '}
              {unitName[p.unit] ?? p.unit}.
            </p>
          )}
          {canQuote && (
            <ActionLink
              to={`/yeu-cau-bao-gia/tao?${quoteParams}`}
              tone={retailPrice !== null ? 'secondary' : 'primary'}
            >
              Yêu cầu báo giá sỉ
            </ActionLink>
          )}
          {/* Khối mua lẻ đã hiện ghi chú này thì không lặp lại. */}
          {relation === 'own' && !(sellsRetail && activeVariant && retailPrice !== null) && (
            <OwnProductNote />
          )}
        </div>
      )}

      <div className={styles.footerLinks}>
        <Link
          className={styles.detailLink}
          to={`/hoa/${p.slug}${activeVariant ? '?quy-cach=' + activeVariant.id : ''}`}
          onClick={onNavigate}
        >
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
