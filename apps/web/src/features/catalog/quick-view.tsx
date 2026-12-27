import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { MediaDialog } from '../../components/drawer';
import { PanelPresence } from '../../components/panel-presence';
import { ActionLink, ErrorState, LinkRow, Loading, Photo } from '../../components/ui';
import { date, decimal, money, unitName } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import { vnToday } from '../traceability/lot-phase';
import { AddToCart, retailPriceOf } from '../retail/add-to-cart';
import { OwnProductNote, useFarmRelation } from '../retail/own-farm';
import { getProduct, initialVariant, type ProductDetail } from './api';
import { formatProductSeason } from './season';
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
  return (
    <PanelPresence>
      {slug && <QuickViewContent key={slug} slug={slug} variantId={variantId} onClose={onClose} />}
    </PanelPresence>
  );
}

function Gallery({ product: p }: { product: ProductDetail }) {
  const photos = p.images.length ? p.images.slice(0, 4) : [p.cover];
  const [index, setIndex] = useState(0);
  const [changed, setChanged] = useState(false);
  return (
    <>
      <div className={styles.mainPhoto}>
        <span key={index} className={changed ? styles.photoFade : undefined}>
          <Photo
            media={photos[index] ?? p.cover}
            alt={p.name}
            eager
            sizes="(max-width: 699px) 100vw, 420px"
          />
        </span>
      </div>
      {photos.length > 1 && (
        <div className={styles.thumbs} role="group" aria-label="Chọn ảnh">
          {photos.map((photo, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Ảnh ${i + 1}`}
              aria-pressed={i === index}
              onClick={() => {
                setChanged(true);
                setIndex(i);
              }}
            >
              <Photo media={photo} alt="" sizes="64px" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

// Giữ nguyên dialog từ lúc chờ đến khi có dữ liệu để Esc trả focus về đúng thẻ mở.
function QuickViewContent({
  slug,
  variantId,
  onClose,
}: {
  slug: string;
  variantId?: string;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: ['product', 'quick-view', slug],
    queryFn: ({ signal }) => getProduct(slug, signal),
  });
  const [selection, setSelectedVariantId] = useState<string | null>(null);
  const relation = useFarmRelation(query.data?.artisan.slug);
  const p = query.data;
  if (!p) {
    return (
      <MediaDialog
        open
        title="Xem nhanh sản phẩm"
        onClose={onClose}
        closeLabel="Đóng xem nhanh"
        media={<span className={styles.photoSkeleton} aria-hidden="true" />}
      >
        {query.isError ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : (
          <Loading label="Đang mở thông tin sản phẩm…" />
        )}
      </MediaDialog>
    );
  }
  const selectedVariantId = selection ?? initialVariant(p, variantId)?.id;
  const variant = p.variants?.find((v) => v.id === selectedVariantId) ?? null;
  const retailPrice = variant ? retailPriceOf(p, variant) : null;
  const sellsRetail = Boolean(p.variants?.some((v) => retailPriceOf(p, v) !== null));
  const sellsWholesale = p.wholesaleEnabled !== false;
  const canQuote = sellsWholesale && relation === 'none';
  const wholesalePrice = variant?.wholesalePrice ?? p.referencePrice;
  const wholesaleUnit = unitName[variant?.unit ?? p.unit] ?? variant?.unit ?? p.unit;
  const unit = unitName[variant?.unit ?? p.unit] ?? variant?.unit ?? p.unit;
  const bundleSize = variant?.bundleSize ?? p.bundleSize;
  const batch = p.batches[0];

  const quoteParams = new URLSearchParams({
    ...(variant && { 'quy-cach': variant.id }),
    'san-pham': p.id,
    'mat-hang': p.slug,
    'nha-vuon': p.artisan.slug,
  });
  const quoteLink = (tone: 'primary' | 'secondary') => (
    <ActionLink to={`/yeu-cau-bao-gia/tao?${quoteParams}`} tone={tone}>
      Yêu cầu báo giá sỉ
    </ActionLink>
  );
  const lotLink = (className: string | undefined): ReactNode =>
    batch && (
      <LinkRow
        to={`/lo/${batch.code}`}
        icon="sprout"
        title="Nhật ký lô"
        meta={batch.code}
        onClick={onClose}
        className={className}
      />
    );

  const detailLink = (
    <ActionLink to={`/hoa/${p.slug}${variant ? '?quy-cach=' + variant.id : ''}`} tone="secondary">
      Xem chi tiết sản phẩm
    </ActionLink>
  );

  const facts: [string, string][] = [];
  if (p.seasonMonths.length)
    facts.push(['Mùa hoa', formatProductSeason(p.seasonMonths, Number(vnToday().slice(5, 7)))]);
  facts.push(['Quy cách bó', bundleSize ? `${bundleSize} cành một bó` : `Bán theo ${unit}`]);
  if (sellsWholesale && p.minWholesaleQty)
    facts.push([
      'Đặt sỉ tối thiểu',
      `${p.minWholesaleQty.toLocaleString('vi-VN')} ${unitName[p.unit] ?? p.unit}`,
    ]);

  const addable = relation === 'none' && variant && retailPrice !== null;
  const rating = p.artisan.metrics;

  return (
    <MediaDialog
      open
      title={keepUnits(p.name)}
      onClose={onClose}
      closeLabel="Đóng xem nhanh"
      media={<Gallery product={p} />}
      footer={
        <div className={styles.footer}>
          {addable ? (
            <AddToCart
              variant={variant}
              artisanSlug={p.artisan.slug}
              retailAvailable={p.retailAvailable ?? p.canTransact}
            />
          ) : relation === 'own' ? (
            <OwnProductNote />
          ) : canQuote ? (
            quoteLink('primary')
          ) : null}
          <div className={styles.footerRow}>
            {lotLink(undefined)}
            {detailLink}
          </div>
        </div>
      }
    >
      <div className={styles.body}>
        <p className={styles.farm}>
          <Link to={`/nha-vuon/${p.artisan.slug}`} onClick={onClose}>
            {p.artisan.name}
          </Link>
          {rating && rating.reviewCount > 0 && (
            <span>
              ★ {decimal(rating.averageRating)} ({rating.reviewCount} đánh giá)
            </span>
          )}
        </p>

        <div className={styles.price} aria-live="polite">
          <p>
            <strong>{money(retailPrice ?? wholesalePrice)}</strong> /{' '}
            {retailPrice !== null ? unit : wholesaleUnit}
          </p>
          <small>
            {retailPrice !== null
              ? 'Giá bán lẻ'
              : `Giá sỉ tham khảo, cập nhật ${date(p.priceUpdatedAt)}`}
          </small>
        </div>

        {p.variants && p.variants.length > 0 && (
          <div className={styles.variants} role="group" aria-label="Chọn quy cách sản phẩm">
            {p.variants.map((item) => (
              <button
                key={item.id}
                type="button"
                className={styles.variantBtn}
                aria-pressed={variant?.id === item.id}
                onClick={() => setSelectedVariantId(item.id)}
              >
                <strong>{item.label}</strong>
                <small>
                  {item.stockQty > 0
                    ? `Còn ${item.stockQty.toLocaleString('vi-VN')} ${unitName[item.unit] ?? item.unit}`
                    : 'Tạm hết'}
                </small>
              </button>
            ))}
          </div>
        )}
        {sellsRetail && retailPrice === null && (
          <p className={styles.note}>Quy cách này chưa bán lẻ. Chọn quy cách khác để mua lẻ.</p>
        )}

        <dl className={styles.facts}>
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {canQuote && addable && (
          <div className={styles.wholesale}>
            <p>
              <strong>Mua sỉ</strong>
              <span>
                Tham khảo {money(wholesalePrice)} / {wholesaleUnit}
              </span>
            </p>
            {quoteLink('secondary')}
          </div>
        )}
        {/* Trên điện thoại chân chỉ giữ nút chính; hai lối xem thêm nằm cuối thân. */}
        <div className={styles.bodyLinks}>
          {lotLink(undefined)}
          {detailLink}
        </div>
      </div>
    </MediaDialog>
  );
}
