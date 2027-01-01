import { AddToCart, BuyBar, retailPriceOf } from '../retail/add-to-cart';
import { OwnProductNote, useFarmRelation } from '../retail/own-farm';
import { StorefrontReviews } from '../reviews/components';
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { Fragment, useState, useRef, useEffect, useMemo, type KeyboardEvent } from 'react';
import { keepUnits } from '../../lib/text';
import { lotNameParts } from '../traceability/lot-name';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { PriceTag } from '../../components/design';
import { Disclosure } from '../../components/disclosure';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { useArrivalFocus, useHeroTransition } from '../../components/card-transition';
import { TabIndicator } from '../../components/tabs';
import { useTabStrip } from '../../lib/use-active-in-view';
import { PaperTexture, Seal } from '../../components/ornament';
import { ProductQuickView } from './quick-view';
import {
  ActionLink,
  Empty,
  ErrorState,
  Pagination,
  Photo,
  Skeleton,
  SkeletonText,
  VisitBadge,
  MoreLink,
} from '../../components/ui';
import type { Page } from '../../lib/types';
import { bundleNote, date, money, unitName, decimal } from '../../lib/format';
import {
  getCategories,
  getProducts,
  initialVariant,
  productQuery,
  type CatalogProduct,
  type Home,
  type Product,
  type ProductDetail,
} from './api';
import { sanitizeCatalogParams } from './filters';
import { formatProductSeason } from './season';
import { normalizeWholesaleTiers } from './tiers';
import { vnToday } from '../traceability/lot-phase';
import { CatalogFilters, CatalogSkeleton, ProductCard, useFilters } from './components';
import { ChannelTabs } from './channel-tabs';
import { useDelayedFlag } from '../../lib/use-delayed-flag';
import { BatchJournal } from '../traceability/pages';
import styles from './catalog.module.css';
import market from './market.module.css';

const BATCH_STATUS_LABEL: Record<string, string> = {
  growing: 'Đang trồng trên luống',
  harvest_soon: 'Sắp thu hoạch',
  harvested: 'Đã thu hoạch',
  closed: 'Đã khép lứa',
};

export function CatalogPage() {
  const { params, update, setParams } = useFilters();
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const sanitized = useMemo(() => sanitizeCatalogParams(params), [params]);
  const cleanParams = sanitized.params;
  const page = Math.max(1, Number(cleanParams.get('trang')) || 1);

  useEffect(() => {
    if (sanitized.changed) {
      setParams(cleanParams, { replace: true, preventScrollReset: true });
    }
  }, [sanitized.changed, cleanParams, setParams]);

  const channel = cleanParams.get('kenh') ?? '';
  const query = useQuery({
    queryKey: ['products', cleanParams.toString()],
    queryFn: ({ signal }) => getProducts(cleanParams, signal),
    placeholderData: keepPreviousData,
  });
  const isStaleResults = query.isPlaceholderData;
  const showUpdating = useDelayedFlag(isStaleResults, 120);
  const showInitialLoading = useDelayedFlag(query.isPending && !query.data, 120);
  const results = useRef<HTMLParagraphElement>(null);
  const requestedPage = useRef<number | null>(null);
  useEffect(() => {
    if (requestedPage.current !== page || !query.isSuccess || query.isPlaceholderData) return;
    requestedPage.current = null;
    results.current?.focus({ preventScroll: true });
    results.current?.scrollIntoView({ block: 'start' });
  }, [page, query.isSuccess, query.isPlaceholderData]);
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const stills =
    categories.data?.flatMap((category) => {
      const still = `${category.slug}-still`;
      return hasBrandImage(still) ? [{ ...category, still }] : [];
    }) ?? [];
  const month = Number(cleanParams.get('thang')) || Number(vnToday().slice(5, 7));
  const filtered = [
    'tim',
    'phan-loai',
    'nha-vuon',
    'dang',
    'kenh',
    'danh-gia',
    'con-hang',
    'thang',
    'thu-hoach',
    'sap-xep',
  ].some((key) => Boolean(cleanParams.get(key)));
  const [settledMeta, setSettledMeta] = useState({ page, channel, filtered });
  if (
    query.isSuccess &&
    !query.isPlaceholderData &&
    (settledMeta.page !== page ||
      settledMeta.channel !== channel ||
      settledMeta.filtered !== filtered)
  ) {
    setSettledMeta({ page, channel, filtered });
  }
  const displayPage = isStaleResults ? settledMeta.page : page;
  const displayChannel = isStaleResults ? settledMeta.channel : channel;
  const displayFiltered = isStaleResults ? settledMeta.filtered : filtered;
  const strip =
    !displayFiltered && stills.length && (query.data?.items.length ?? 0) > 12
      ? stills[(displayPage - 1) % stills.length]
      : undefined;
  return (
    <>
      <title>Danh mục hoa · vBloom</title>
      <div className={market.heading}>
        <h1>
          Chợ hoa{' '}
          <svg viewBox="0 0 64 64" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <ellipse
                key={i}
                cx="32"
                cy="15.5"
                rx="6.2"
                ry="15.5"
                transform={`rotate(${i * 30} 32 32)`}
              />
            ))}
            <circle cx="32" cy="32" r="7" fill="#fff4b9" />
          </svg>
        </h1>
        <span className={market.date}>
          <strong>Tháng {month}</strong> Tây Tựu
        </span>
        <ChannelTabs value={channel} onChange={(value) => update('kenh', value)} />
      </div>
      <CatalogFilters total={isStaleResults ? undefined : query.data?.total}>
        {query.isPending && !query.data ? (
          <>
            <div className={market.resultsHead}>
              <p className={market.count} role="status">
                {showInitialLoading ? (
                  <span className={market.updatingStatus}>
                    <span className={market.updatingSpinner} data-spinner="" aria-hidden="true" />
                    Đang tìm hoa…
                  </span>
                ) : (
                  <span className={market.srOnly}>Đang tìm hoa…</span>
                )}
              </p>
            </div>
            <CatalogSkeleton />
          </>
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <div className={market.resultsHead}>
              <p ref={results} tabIndex={-1} className={market.count} role="status">
                {isStaleResults ? (
                  showUpdating ? (
                    <span className={market.updatingStatus}>
                      <span className={market.updatingSpinner} data-spinner="" aria-hidden="true" />
                      Đang cập nhật danh sách hoa…
                    </span>
                  ) : (
                    <span className={market.countMuted}>
                      {query.data.total.toLocaleString('vi-VN')} sản phẩm hoa · Trang {displayPage}
                    </span>
                  )
                ) : (
                  `${query.data.total.toLocaleString('vi-VN')} sản phẩm hoa · Trang ${page}`
                )}
              </p>
            </div>
            {query.data.items.length ? (
              <div
                className={market.collection}
                data-channel={displayChannel || undefined}
                data-updating={isStaleResults || undefined}
                data-slow-updating={showUpdating || undefined}
                aria-busy={isStaleResults || undefined}
                inert={isStaleResults}
              >
                {query.data.items.map((p, index) => {
                  return (
                    <Fragment key={p.id}>
                      <ProductCard
                        product={p}
                        channel={displayChannel}
                        seasonMonths={p.seasonMonths}
                        priority={index === 0}
                        stale={isStaleResults}
                        onQuickView={setQuickViewSlug}
                      />
                      {index === 11 && strip && (
                        <Link className={styles.still} to={`/hoa?phan-loai=${strip.slug}`}>
                          <BrandImage
                            name={strip.still}
                            alt={`Tĩnh vật ${strip.name.toLocaleLowerCase('vi')}`}
                            sizes="(max-width: 767px) 100vw, 1392px"
                          />
                          <span>{strip.name}</span>
                        </Link>
                      )}
                    </Fragment>
                  );
                })}
              </div>
            ) : isStaleResults ? (
              <CatalogSkeleton />
            ) : (
              <Empty title="Chưa tìm thấy hoa phù hợp">
                <span>Thử tên hoa khác hoặc xem lại tất cả các loại hoa.</span>
                <button type="button" className={styles.reset} onClick={() => setParams({})}>
                  Xóa bộ lọc
                </button>
              </Empty>
            )}
            <div className={market.pagerWrap} inert={isStaleResults}>
              <Pagination
                total={query.data.total}
                size={24}
                page={displayPage}
                onPage={(p) => {
                  requestedPage.current = p;
                  update('trang', String(p));
                }}
              />
            </div>
            <ProductQuickView
              variantId={query.data.items.find((p) => p.slug === quickViewSlug)?.retailOffer?.id}
              slug={quickViewSlug}
              onClose={() => setQuickViewSlug(null)}
            />
          </>
        )}
      </CatalogFilters>
    </>
  );
}
function findCachedProductPreview(client: QueryClient, slug: string): Product | null {
  for (const [, page] of client.getQueriesData<Page<CatalogProduct>>({ queryKey: ['products'] })) {
    const found = page?.items?.find((item) => item.slug === slug);
    if (found) return found;
  }
  for (const [, page] of client.getQueriesData<Page<CatalogProduct>>({
    queryKey: ['artisan-products'],
  })) {
    const found = page?.items?.find((item) => item.slug === slug);
    if (found) return found;
  }
  const home = client.getQueryData<Home>(['home']);
  return home?.seasonal.products.find((item) => item.slug === slug) ?? null;
}

function ProductPlaceholder({ preview }: { preview: Product | null }) {
  const headingRef = useArrivalFocus<HTMLHeadingElement>(Boolean(preview));
  return (
    <div className="vbloom-product-placeholder" aria-busy="true">
      <title>{preview ? `${preview.name} · vBloom` : 'Đang mở sản phẩm hoa · vBloom'}</title>
      <nav className={styles.breadcrumbs} aria-label="Đường dẫn">
        <Link to="/hoa">Danh mục hoa</Link>
        {preview?.category && (
          <>
            <span>/</span>
            <Link to={`/hoa?phan-loai=${encodeURIComponent(preview.category.slug)}`}>
              {preview.category.name}
            </Link>
          </>
        )}
      </nav>
      <section className={styles.detail}>
        <div className={styles.mediaColumn}>
          <div className={styles.mainPhoto}>
            {preview?.cover ? (
              <Photo media={preview.cover} alt={preview.name} eager />
            ) : (
              <div className="vbloom-photo-placeholder" aria-hidden="true" />
            )}
          </div>
        </div>
        <div className={styles.detailInfo}>
          {preview ? (
            <>
              <div className={styles.artisanHeader}>
                <Link className={styles.artisanTitleLink} to={`/nha-vuon/${preview.artisan.slug}`}>
                  {preview.artisan.name}
                </Link>
              </div>
              <h1 ref={headingRef} tabIndex={-1}>
                {keepUnits(preview.name)}
              </h1>
            </>
          ) : (
            <div className="vbloom-placeholder-stack" aria-hidden="true">
              <Skeleton width="38%" height={16} />
              <Skeleton width="76%" height={40} />
            </div>
          )}
          <p className="vbloom-sr-only" role="status">
            Đang mở sản phẩm hoa…
          </p>
          <div className="vbloom-placeholder-panel" aria-hidden="true">
            <Skeleton width="44%" height={20} />
            <SkeletonText lines={3} />
            <Skeleton width="100%" height={46} radius="var(--radius-control)" />
          </div>
          <div className="vbloom-placeholder-panel" aria-hidden="true">
            <Skeleton width="36%" height={20} />
            <SkeletonText lines={2} />
          </div>
        </div>
      </section>
    </div>
  );
}

export function ProductPage() {
  const { slug = '' } = useParams();
  const client = useQueryClient();
  const query = useQuery(productQuery(slug));
  if (query.isPending) {
    return <ProductPlaceholder preview={findCachedProductPreview(client, slug)} />;
  }
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <ProductContent key={query.data.id} product={query.data} />;
}
function ProductContent({ product: p }: { product: ProductDetail }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const heroRef = useHeroTransition<HTMLDivElement>(`/hoa/${p.slug}`, 'product-hero');
  const headingRef = useArrivalFocus<HTMLHeadingElement>();
  const retailBoxRef = useRef<HTMLElement>(null);
  const wholesaleBoxRef = useRef<HTMLElement>(null);
  const [primaryBuyVisible, setPrimaryBuyVisible] = useState(true);

  const [params, setParams] = useSearchParams();
  const relation = useFarmRelation(p.artisan.slug);
  const canQuote = relation === 'none';
  const requested = params.get('lo');
  const batchCode = p.batches.find((b) => b.code === requested)?.code ?? p.batches[0]?.code;
  const { stripRef: batchStripRef, indicatorRef: batchIndicatorRef } = useTabStrip<HTMLDivElement>(
    batchCode ?? '',
  );
  const activeVariant = initialVariant(p, params.get('quy-cach'));
  function setSelectedVariantId(id: string) {
    const next = new URLSearchParams(params);
    next.set('quy-cach', id);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const photos = p.images.length ? p.images : p.cover ? [p.cover] : [];
  const safePhotoIndex = Math.min(photoIndex, Math.max(0, photos.length - 1));
  const currentPhoto = photos[safePhotoIndex];
  const displayedPrice = activeVariant?.wholesalePrice ?? p.referencePrice;
  const displayedUnit = activeVariant?.unit ?? p.unit;
  const retailPrice = activeVariant ? retailPriceOf(p, activeVariant) : null;
  const sellsRetail = Boolean(p.variants?.some((v) => retailPriceOf(p, v) !== null));
  const sellsWholesale = p.wholesaleEnabled !== false;
  const normalizedTiers = useMemo(
    () => normalizeWholesaleTiers(p.wholesaleTiers, p.minWholesaleQty),
    [p.wholesaleTiers, p.minWholesaleQty],
  );
  const retailAvailable = p.retailAvailable ?? p.canTransact;
  const retailSelected = activeVariant && retailPrice !== null;
  const showStickyBar =
    relation === 'none' &&
    (retailSelected
      ? retailAvailable !== false && activeVariant.farmCanTransact !== false
      : sellsWholesale);

  // Chỉ lặp thao tác khi khung đang chọn đã đi qua cạnh trên.
  useEffect(() => {
    const target = retailSelected ? retailBoxRef.current : wholesaleBoxRef.current;
    if (!showStickyBar || !target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setPrimaryBuyVisible(entry.isIntersecting || entry.boundingClientRect.bottom > 0);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [showStickyBar, retailSelected, activeVariant?.id]);

  function selectBatch(code: string) {
    if (batchCode === code) return;
    const next = new URLSearchParams(params);
    next.set('lo', code);
    setParams(next, { preventScrollReset: true });
  }
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = p.batches.length;
    const positions: Record<string, number> = {
      ArrowLeft: (index + total - 1) % total,
      ArrowRight: (index + 1) % total,
      Home: 0,
      End: total - 1,
    };
    const target = positions[event.key];
    if (target === undefined) return;
    event.preventDefault();
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
  }
  const quoteParams = new URLSearchParams({
    ...(activeVariant && { 'quy-cach': activeVariant.id }),
    'san-pham': p.id,
    'mat-hang': p.slug,
    'nha-vuon': p.artisan.slug,
  });
  return (
    <div className={showStickyBar ? styles.productPageWithBar : undefined}>
      <title>{`${p.name} · vBloom`}</title>
      <nav className={styles.breadcrumbs} aria-label="Đường dẫn">
        <Link to="/hoa">Danh mục hoa</Link>
        {p.category && (
          <>
            <span>/</span>
            <Link to={`/hoa?phan-loai=${encodeURIComponent(p.category.slug)}`}>
              {p.category.name}
            </Link>
          </>
        )}
      </nav>
      <section className={styles.detail}>
        <div className={styles.mediaColumn}>
          <div ref={heroRef} className={styles.mainPhoto}>
            {currentPhoto ? (
              <button
                type="button"
                className={styles.mainPhotoBtn}
                aria-label={`Phóng to ảnh ${safePhotoIndex + 1} của ${p.name}`}
                onClick={() => setLightboxIndex(safePhotoIndex)}
              >
                <span key={currentPhoto.id} className={photoChanged ? styles.photoFade : undefined}>
                  <Photo media={currentPhoto} alt={p.name} large eager />
                </span>
                <span className={styles.zoomHint} aria-hidden="true">
                  <Icon name="eye" />
                  Phóng to{photos.length > 1 ? ` (${safePhotoIndex + 1}/${photos.length})` : ''}
                </span>
              </button>
            ) : (
              <Photo media={null} alt={p.name} large eager />
            )}
          </div>
          {photos.length > 1 && (
            <div className={styles.thumbnails} aria-label="Ảnh sản phẩm">
              {photos.map((image, i) => (
                <button
                  key={image.id}
                  type="button"
                  aria-pressed={i === safePhotoIndex}
                  aria-label={`Xem ảnh ${i + 1}`}
                  onClick={() => {
                    setPhotoChanged(true);
                    setPhotoIndex(i);
                  }}
                >
                  <Photo media={image} alt={`Ảnh ${i + 1} của ${p.name}`} />
                </button>
              ))}
            </div>
          )}
          <PhotoViewer
            photos={photos}
            label={p.name}
            index={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        </div>
        <div className={styles.detailInfo}>
          <div className={styles.artisanHeader}>
            <Link className={styles.artisanTitleLink} to={`/nha-vuon/${p.artisan.slug}`}>
              {p.artisan.name}
            </Link>
            {p.artisan.metrics && p.artisan.metrics.reviewCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <a href="#danh-gia-san-pham" className={styles.ratingJump}>
                  ★ {decimal(p.artisan.metrics.averageRating)} ({p.artisan.metrics.reviewCount} đánh
                  giá)
                </a>
              </>
            )}
          </div>
          <h1 ref={headingRef} tabIndex={-1}>
            {keepUnits(p.name)}
          </h1>
          {p.isSampleBox && (
            <div className={styles.cardMeta}>
              <span className={styles.channelTag}>Có hộp mẫu thử</span>
            </div>
          )}
          {p.variants && p.variants.length > 0 && (
            <div>
              <h2>Phân loại &amp; quy cách</h2>
              <div className={styles.variantGrid} role="group" aria-label="Chọn quy cách sản phẩm">
                {p.variants.map((variant) => (
                  <button
                    key={variant.id}
                    type="button"
                    className={styles.variantBtn}
                    aria-pressed={activeVariant?.id === variant.id}
                    onClick={() => setSelectedVariantId(variant.id)}
                  >
                    <strong>{variant.label}</strong>
                    {retailPriceOf(p, variant) !== null && (
                      <span>
                        {money(retailPriceOf(p, variant)!)} / {unitName[variant.unit]}
                        {bundleNote(variant.unit, variant.bundleSize)}
                      </span>
                    )}
                    <small>
                      {variant.stockQty > 0
                        ? `Còn ${variant.stockQty.toLocaleString('vi-VN')} ${unitName[variant.unit] ?? variant.unit}`
                        : 'Tạm hết'}
                    </small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {sellsRetail && activeVariant && (
            <section ref={retailBoxRef} className={styles.buyPanel} aria-labelledby="buy-retail">
              <h2 id="buy-retail" className={styles.headPrice}>
                Mua lẻ{' '}
                {retailPrice !== null && (
                  <strong aria-live="polite">
                    {money(retailPrice)} / {unitName[activeVariant.unit] ?? activeVariant.unit}
                  </strong>
                )}
              </h2>
              {retailPrice !== null && (
                <p>
                  Vườn chọn lứa phù hợp.{' '}
                  {sellsWholesale && <a href="#buy-wholesale">Xem giá sỉ và gửi yêu cầu</a>}
                </p>
              )}
              {retailPrice === null ? (
                <p>Quy cách này chưa bán lẻ. Chọn quy cách khác để mua lẻ.</p>
              ) : (
                <AddToCart
                  variant={activeVariant}
                  artisanSlug={p.artisan.slug}
                  retailAvailable={retailAvailable}
                  stickyPrice={showStickyBar && !primaryBuyVisible ? retailPrice : undefined}
                />
              )}
            </section>
          )}
          {sellsWholesale && (
            <section
              ref={wholesaleBoxRef}
              className={styles.buyPanel}
              aria-labelledby="buy-wholesale"
            >
              <h2 id="buy-wholesale">Mua sỉ</h2>
              <PriceTag
                subdued={retailPrice !== null}
                caption="Giá sỉ tham khảo"
                price={displayedPrice}
                unit={unitName[displayedUnit] ?? displayedUnit}
                updatedAt={p.priceUpdatedAt}
              />
              <FactList
                layout="rows"
                items={[
                  {
                    label: 'Đặt sỉ tối thiểu',
                    value: p.minWholesaleQty
                      ? `${p.minWholesaleQty.toLocaleString('vi-VN')} ${unitName[p.unit] ?? p.unit}`
                      : null,
                  },
                ]}
              />
              {normalizedTiers.length > 0 && (
                <table className={styles.tierTable}>
                  <caption>Giá sỉ theo bậc số lượng</caption>
                  <thead>
                    <tr>
                      <th scope="col">Số lượng</th>
                      <th scope="col">Đơn giá tham khảo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {normalizedTiers.map((tier) => (
                      <tr key={tier.minQty}>
                        <td>
                          Từ {tier.minQty.toLocaleString('vi-VN')} {unitName[p.unit] ?? p.unit}
                        </td>
                        <td>{money(tier.unitPrice)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <Disclosure summary="Giá thực tế được xác định thế nào?">
                <p className={styles.panelNote}>
                  Giá thực tế được nhà vườn xác nhận trong chào giá theo số lượng và ngày giao bạn
                  cần.
                </p>
              </Disclosure>
              {canQuote && (
                <ActionLink
                  to={`/yeu-cau-bao-gia/tao?${quoteParams}`}
                  tone={sellsRetail ? 'secondary' : 'primary'}
                >
                  Yêu cầu báo giá
                </ActionLink>
              )}
              {/* Khối mua lẻ đã hiện ghi chú này thì không lặp lại. */}
              {relation === 'own' && !(sellsRetail && activeVariant && retailPrice !== null) && (
                <OwnProductNote />
              )}
            </section>
          )}
        </div>
        <div className={styles.detailExtra}>
          <dl>
            <dt>Quy cách</dt>
            <dd>
              {/* Ghi chú quy cách đã nêu số cành thì không ghép thêm lần nữa. */}
              {displayedUnit === 'bo' &&
              (activeVariant?.bundleSize ?? p.bundleSize) &&
              !/cành/i.test(p.specNote ?? '')
                ? `${activeVariant?.bundleSize ?? p.bundleSize} cành / bó. `
                : ''}
              {p.specNote || 'Liên hệ nhà vườn khi yêu cầu báo giá.'}
            </dd>
            <dt>Mùa hoa</dt>
            <dd>
              {p.seasonMonths.length
                ? formatProductSeason(p.seasonMonths, Number(vnToday().slice(5, 7)))
                : 'Vườn chưa khai mùa hoa'}
              . Lịch tham khảo, lượng bán phụ thuộc từng lứa.
            </dd>
          </dl>
          <p>{p.description}</p>
          <PaperTexture variant="giay-do" className={styles.fromFarmCard}>
            <div className={styles.fromFarmTop}>
              <span>Từ vườn Tây Tựu</span>
              <Seal size="sm" />
            </div>
            <strong>{p.artisan.name}</strong>
            {p.artisan.visit && <VisitBadge visit={p.artisan.visit} />}
            <div className={styles.actions}>
              <ActionLink to={`/nha-vuon/${p.artisan.slug}`} tone="secondary">
                Gặp nhà vườn
              </ActionLink>
              <ActionLink to={`/ban-do?vuon=${p.artisan.slug}`} tone="secondary">
                Xem vị trí vườn
              </ActionLink>
            </div>
          </PaperTexture>
        </div>
      </section>
      <section className={styles.batchSection}>
        <div className={styles.sectionHeading}>
          <h2 id="batch-heading">Các lứa gần đây</h2>
        </div>
        {batchCode ? (
          <div className={p.batches.length === 1 ? styles.singleBatch : undefined}>
            <div
              ref={p.batches.length > 1 ? batchStripRef : undefined}
              className={styles.batchTabs}
              role="tablist"
              aria-labelledby="batch-heading"
            >
              {p.batches.map((batch, index) => {
                const parts = lotNameParts(batch.name);
                return (
                  <button
                    key={batch.code}
                    id={`tab-${batch.code}`}
                    type="button"
                    role="tab"
                    aria-selected={batch.code === batchCode}
                    aria-controls={`panel-${batch.code}`}
                    tabIndex={batch.code === batchCode ? 0 : -1}
                    onKeyDown={(event) => moveTab(event, index)}
                    onClick={() => selectBatch(batch.code)}
                  >
                    <span className={styles.batchCode}>{batch.code}</span>
                    <span className={styles.batchCardTitle}>
                      {parts.cycle ?? keepUnits(batch.name)}
                    </span>
                    <span className={styles.batchCardFacts}>
                      <span>{BATCH_STATUS_LABEL[batch.status] ?? 'Đang theo dõi'}</span>
                      <span>Gieo trồng {date(batch.startDate)}</span>
                    </span>
                  </button>
                );
              })}
              {p.batches.length > 1 && <TabIndicator ref={batchIndicatorRef} />}
            </div>
            {p.batches.map((batch) => (
              <div
                key={batch.code}
                id={`panel-${batch.code}`}
                role="tabpanel"
                aria-labelledby={`tab-${batch.code}`}
                hidden={batch.code !== batchCode}
                tabIndex={batch.code === batchCode ? 0 : undefined}
              >
                {batch.code === batchCode && (
                  <BatchJournal
                    code={batch.code}
                    retailUnits={
                      relation === 'none' && retailAvailable !== false
                        ? (p.variants ?? [])
                            .filter((v) => v.stockQty > 0 && retailPriceOf(p, v) !== null)
                            .map((v) => v.unit)
                        : []
                    }
                  />
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Chưa có lô công khai">Hãy quay lại khi nhà vườn công bố lứa hoa mới.</Empty>
        )}
      </section>
      <div id="danh-gia-san-pham" className={styles.reviewsAnchor}>
        <StorefrontReviews slug={p.artisan.slug} preview />
      </div>
      <RelatedProducts product={p} />
      {showStickyBar && !retailSelected && !primaryBuyVisible && (
        <BuyBar
          label="Giá sỉ tham khảo"
          price={`${money(displayedPrice)} / ${unitName[displayedUnit] ?? displayedUnit}`}
        >
          <ActionLink
            to={`/yeu-cau-bao-gia/tao?${quoteParams}`}
            aria-label="Mua nhanh: Yêu cầu báo giá"
          >
            Yêu cầu báo giá
          </ActionLink>
        </BuyBar>
      )}
    </div>
  );
}

function RelatedProducts({ product }: { product: ProductDetail }) {
  const sameFarm = useQuery({
    queryKey: ['products', 'related-farm', product.artisan.slug],
    queryFn: ({ signal }) =>
      getProducts(new URLSearchParams({ 'nha-vuon': product.artisan.slug }), signal),
    staleTime: 60_000,
  });
  const sameCategory = useQuery({
    queryKey: ['products', 'related-category', product.category?.slug ?? ''],
    queryFn: ({ signal }) =>
      getProducts(new URLSearchParams({ 'phan-loai': product.category!.slug }), signal),
    enabled: Boolean(product.category?.slug),
    staleTime: 60_000,
  });

  const farmItems = (sameFarm.data?.items ?? []).filter((item) => item.id !== product.id);
  const categoryItems = (sameCategory.data?.items ?? []).filter(
    (item) => item.id !== product.id && !farmItems.some((f) => f.id === item.id),
  );
  const items = [...farmItems, ...categoryItems].slice(0, 4);
  if (!items.length) return null;

  const onlySameFarm = farmItems.length >= 2;
  return (
    <section className={styles.relatedSection} aria-labelledby="related-heading">
      <div className={styles.sectionHeading}>
        <h2 id="related-heading">
          {onlySameFarm ? `Cùng nhà vườn ${product.artisan.name}` : 'Hoa tương tự tại Tây Tựu'}
        </h2>
        <MoreLink
          to={
            onlySameFarm
              ? `/nha-vuon/${product.artisan.slug}`
              : product.category
                ? `/hoa?phan-loai=${encodeURIComponent(product.category.slug)}`
                : '/hoa'
          }
        >
          Xem thêm
        </MoreLink>
      </div>
      <div className={styles.grid}>
        {items.map((item) => (
          <ProductCard
            key={item.id}
            product={item}
            seasonMonths={item.seasonMonths}
            headingLevel={3}
          />
        ))}
      </div>
    </section>
  );
}
