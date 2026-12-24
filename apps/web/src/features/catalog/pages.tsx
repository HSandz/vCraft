import { AddToCart, retailPriceOf } from '../retail/add-to-cart';
import { OwnProductNote, useFarmRelation } from '../retail/own-farm';
import { StorefrontReviews } from '../reviews/components';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { Fragment, useState, useRef, useEffect, useMemo, type KeyboardEvent } from 'react';
import { keepUnits } from '../../lib/text';
import { lotNameParts } from '../traceability/lot-name';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { LotStamp, PriceTag } from '../../components/design';
import { Disclosure } from '../../components/disclosure';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { useArrivalFocus, useHeroTransition } from '../../components/card-transition';
import { PaperTexture, Seal, seasonKeyForMonth, seasonLabel } from '../../components/ornament';
import { ProductQuickView } from './quick-view';
import {
  ActionLink,
  Empty,
  ErrorState,
  Loading,
  Pagination,
  Photo,
  VisitBadge,
  MoreLink,
} from '../../components/ui';
import { date, money, unitName, decimal } from '../../lib/format';
import {
  getCategories,
  getProducts,
  initialVariant,
  productQuery,
  type ProductDetail,
} from './api';
import { sanitizeCatalogParams } from './filters';
import { formatProductSeason } from './season';
import { normalizeWholesaleTiers } from './tiers';
import { vnToday } from '../traceability/lot-phase';
import { CatalogFilters, PageIntro, ProductCard, useFilters } from './components';
import { BatchJournal } from '../traceability/pages';
import styles from './catalog.module.css';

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

  const query = useQuery({
    queryKey: ['products', cleanParams.toString()],
    queryFn: ({ signal }) => getProducts(cleanParams, signal),
  });
  const results = useRef<HTMLParagraphElement>(null);
  const requestedPage = useRef<number | null>(null);
  useEffect(() => {
    if (requestedPage.current !== page || !query.isSuccess) return;
    requestedPage.current = null;
    results.current?.focus({ preventScroll: true });
    results.current?.scrollIntoView({ block: 'start' });
  }, [page, query.isSuccess]);
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const stills =
    categories.data?.flatMap((category) => {
      const still = `${category.slug}-still`;
      return hasBrandImage(still) ? [{ ...category, still }] : [];
    }) ?? [];
  const month = Number(cleanParams.get('thang')) || Number(vnToday().slice(5, 7));
  const season = seasonKeyForMonth(month);
  const seasonHeroId = `hero-season-${season}` as const;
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
  const strip =
    !filtered && stills.length && (query.data?.items.length ?? 0) > 12
      ? stills[(page - 1) % stills.length]
      : undefined;
  return (
    <>
      <title>Danh mục hoa · vBloom</title>
      <div className={styles.catalogBanner} data-theme="dark">
        <BrandImage
          name={seasonHeroId}
          alt={`Mùa hoa ${seasonLabel(season)} ở Tây Tựu`}
          className={styles.bannerBg}
          sizes="(max-width: 767px) 50vw, 1392px"
          priority
        />
        <PageIntro title="Những sắc hoa Tây Tựu">
          Sắc {seasonLabel(season).toLocaleLowerCase('vi')} · Xem hoa đang mùa và nhật ký từng lứa.
        </PageIntro>
        <div className={styles.channelNav} role="group" aria-label="Chọn nhanh kênh mua">
          {Object.entries({
            '': 'Tất cả',
            retail: 'Mua lẻ',
            wholesale: 'Mua sỉ',
            sample: 'Hộp mẫu',
          }).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={(cleanParams.get('kenh') ?? '') === value}
              onClick={() => update('kenh', value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <CatalogFilters>
        {query.isPending ? (
          <Loading label="Đang tìm hoa…" />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <p ref={results} tabIndex={-1} className={styles.count} role="status">
              {query.data.total.toLocaleString('vi-VN')} sản phẩm hoa · Trang {page}
            </p>
            {query.data.items.length ? (
              <div className={styles.grid}>
                {query.data.items.map((p, index) => {
                  return (
                    <Fragment key={p.id}>
                      <ProductCard
                        product={p}
                        channel={cleanParams.get('kenh') ?? ''}
                        seasonMonths={p.seasonMonths}
                        priority={index === 0}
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
            ) : (
              <Empty title="Chưa tìm thấy hoa phù hợp">
                <span>Thử tên hoa khác hoặc xem lại tất cả các loại hoa.</span>
                <button type="button" className={styles.reset} onClick={() => setParams({})}>
                  Xóa bộ lọc
                </button>
              </Empty>
            )}
            <Pagination
              total={query.data.total}
              size={24}
              page={page}
              onPage={(p) => {
                requestedPage.current = p;
                update('trang', String(p));
              }}
            />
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
export function ProductPage() {
  const { slug = '' } = useParams();
  const query = useQuery(productQuery(slug));
  if (query.isPending) return <Loading label="Đang mở sản phẩm hoa…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <ProductContent key={query.data.id} product={query.data} />;
}
function ProductContent({ product: p }: { product: ProductDetail }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const heroStyle = useHeroTransition(`/hoa/${p.slug}`, 'product-hero');
  const headingRef = useArrivalFocus<HTMLHeadingElement>();
  const retailBoxRef = useRef<HTMLElement>(null);
  const wholesaleBoxRef = useRef<HTMLElement>(null);
  const [primaryBuyVisible, setPrimaryBuyVisible] = useState(true);

  const [params, setParams] = useSearchParams();
  const relation = useFarmRelation(p.artisan.slug);
  const canQuote = relation === 'none';
  const requested = params.get('lo');
  const batchCode = p.batches.find((b) => b.code === requested)?.code ?? p.batches[0]?.code;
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
  const showStickyBar =
    relation === 'none' && ((sellsRetail && retailPrice !== null) || (sellsWholesale && canQuote));

  // Chỉ hiện thanh mua nhanh dưới đáy khi khung mua chính đã cuộn khỏi màn hình.
  useEffect(() => {
    const target = sellsRetail ? retailBoxRef.current : wholesaleBoxRef.current;
    if (!showStickyBar || !target || typeof IntersectionObserver === 'undefined') {
      setPrimaryBuyVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setPrimaryBuyVisible(Boolean(entry?.isIntersecting)),
      { threshold: 0.1 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [showStickyBar, sellsRetail, activeVariant?.id]);

  function scrollToBuyBox() {
    const box = retailBoxRef.current;
    if (!box) return;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const focusable = box.querySelector<HTMLElement>('button[type="submit"], input, button');
    window.setTimeout(() => focusable?.focus({ preventScroll: true }), 350);
  }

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
          <div className={styles.mainPhoto} style={heroStyle}>
            {currentPhoto ? (
              <button
                type="button"
                className={styles.mainPhotoBtn}
                aria-label={`Phóng to ảnh ${safePhotoIndex + 1} của ${p.name}`}
                onClick={() => setLightboxIndex(safePhotoIndex)}
              >
                <Photo key={currentPhoto.id} media={currentPhoto} alt={p.name} large eager />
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
                  onClick={() => setPhotoIndex(i)}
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
              {retailPrice === null ? (
                <p>Quy cách này chưa bán lẻ. Chọn quy cách khác để mua lẻ.</p>
              ) : (
                <>
                  <AddToCart variant={activeVariant} artisanSlug={p.artisan.slug} />
                </>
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
              {(activeVariant?.bundleSize ?? p.bundleSize) && !/cành/i.test(p.specNote ?? '')
                ? `${activeVariant?.bundleSize ?? p.bundleSize} cành / bó. `
                : ''}
              {p.specNote || 'Liên hệ nhà vườn khi yêu cầu báo giá.'}
            </dd>
            <dt>Mùa hoa</dt>
            <dd>
              {p.seasonMonths.length
                ? formatProductSeason(p.seasonMonths, Number(vnToday().slice(5, 7)))
                : 'Liên hệ nhà vườn'}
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
            <div className={styles.batchTabs} role="tablist" aria-labelledby="batch-heading">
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
                    <LotStamp code={batch.code} startDate={batch.startDate} />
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
                {batch.code === batchCode && <BatchJournal code={batch.code} />}
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Chưa có lô công khai">Hãy quay lại khi nhà vườn công bố lứa hoa mới.</Empty>
        )}
      </section>
      <div id="danh-gia-san-pham" className={styles.reviewsAnchor}>
        <StorefrontReviews slug={p.artisan.slug} />
      </div>
      <RelatedProducts product={p} />
      {showStickyBar && !primaryBuyVisible && (
        <div className={styles.stickyBuyBar} role="region" aria-label="Mua nhanh">
          <div className={styles.stickyBuyPrice}>
            <span>{sellsRetail && retailPrice !== null ? 'Bán lẻ' : 'Giá sỉ tham khảo'}</span>
            <strong>
              {money(sellsRetail && retailPrice !== null ? retailPrice : displayedPrice)} /{' '}
              {unitName[
                sellsRetail && retailPrice !== null && activeVariant
                  ? activeVariant.unit
                  : displayedUnit
              ] ?? displayedUnit}
            </strong>
          </div>
          {sellsRetail && retailPrice !== null ? (
            <button
              type="button"
              className={styles.stickyBuyBtn}
              aria-label="Mua nhanh: Thêm vào giỏ"
              onClick={scrollToBuyBox}
            >
              <Icon name="shoppingBag" />
              Thêm vào giỏ
            </button>
          ) : (
            <ActionLink
              to={`/yeu-cau-bao-gia/tao?${quoteParams}`}
              tone="primary"
              aria-label="Mua nhanh: Yêu cầu báo giá"
            >
              Yêu cầu báo giá
            </ActionLink>
          )}
        </div>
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
