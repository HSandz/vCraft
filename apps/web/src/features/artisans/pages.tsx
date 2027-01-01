import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BrandImage } from '../../components/brand-image';
import { Modal } from '../../components/drawer';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { ThreadAction } from '../messaging/thread-action';
import { activityNames, googleMapsDirectionsUrl } from '../village-map/api';
import { CornerFrame, PaperTexture, Seal } from '../../components/ornament';
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useDelayedFlag } from '../../lib/use-delayed-flag';
import { Link, useLocation, useNavigationType, useParams } from 'react-router';
import { useHeroHeader } from '../../lib/header-mode';
import { useTabStrip } from '../../lib/use-active-in-view';
import { TabIndicator } from '../../components/tabs';
import {
  CardPhotoLink,
  isHeroQueryReady,
  useArrivalFocus,
  useHeroTransition,
  warmHeroQuery,
} from '../../components/card-transition';
import { date, unitName, decimal, responseTime, vnd } from '../../lib/format';
import {
  ActionLink,
  Button,
  Empty,
  ErrorState,
  Field,
  Loading,
  Pagination,
  Photo,
  Skeleton,
  SkeletonText,
  StatusDot,
  StatusPill,
  LinkRow,
} from '../../components/ui';
import type { Media, Page } from '../../lib/types';
import { Select } from '../../components/controls';
import {
  CatalogFilters,
  FilterSearch,
  PageIntro,
  ProductCard,
  useFilters,
} from '../catalog/components';
import { getCategories, type Home } from '../catalog/api';
import { OwnFarmNote, useFarmRelation } from '../retail/own-farm';
import { StorefrontReviews } from '../reviews/components';
import { getArtisanReviews } from '../reviews/api';
import { ProductQuickView } from '../catalog/quick-view';
import {
  artisanQuery,
  getArtisans,
  getFarmProducts,
  type Artisan,
  type ArtisanDetail,
} from './api';
import {
  buildStoreSectionHref,
  resolveStoreSection,
  STORE_SECTIONS,
  type StoreSection,
} from './storefront';
import common from '../catalog/catalog.module.css';
import styles from './artisans.module.css';
const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

interface ArtisanPreview {
  slug: string;
  name: string;
  address: string;
  cover: Media | null;
  avatar: Media | null;
}

const pickArtisanHero = (detail: ArtisanDetail) =>
  (detail.gardenPhotos[0] ?? detail.avatar)?.medium;

function warmArtisanDetail(client: QueryClient, slug: string) {
  warmHeroQuery(client, artisanQuery(slug), pickArtisanHero);
}

function isArtisanDetailReady(client: QueryClient, slug: string): boolean {
  return isHeroQueryReady(client, artisanQuery(slug).queryKey, pickArtisanHero);
}

function findCachedArtisanPreview(client: QueryClient, slug: string): ArtisanPreview | null {
  for (const [, page] of client.getQueriesData<Page<Artisan>>({ queryKey: ['artisans'] })) {
    const found = page?.items?.find((item) => item.slug === slug);
    if (found) {
      return {
        slug: found.slug,
        name: found.name,
        address: found.address,
        cover: found.cover,
        avatar: found.avatar,
      };
    }
  }
  const home = client.getQueryData<Home>(['home']);
  if (home?.featuredArtisan?.slug === slug) {
    return {
      slug: home.featuredArtisan.slug,
      name: home.featuredArtisan.name,
      address: home.featuredArtisan.address,
      cover: null,
      avatar: home.featuredArtisan.avatar,
    };
  }
  const fromHome = home?.artisans.find((item) => item.slug === slug);
  if (fromHome) {
    return {
      slug: fromHome.slug,
      name: fromHome.name,
      address: fromHome.address,
      cover: fromHome.cover,
      avatar: null,
    };
  }
  return null;
}

function ArtisanPlaceholder({ preview }: { preview: ArtisanPreview | null }) {
  const headingRef = useArrivalFocus<HTMLHeadingElement>(Boolean(preview));
  return (
    <div aria-busy="true">
      <title>{preview ? `${preview.name} · vBloom` : 'Đang mở cửa nhà vườn · vBloom'}</title>
      <header className={styles.hero} data-theme="dark">
        {preview?.cover && (
          <div className={styles.heroPhoto}>
            <Photo media={preview.cover} alt={preview.name} eager sizes="100vw" />
          </div>
        )}
        <div className={`${styles.shell} ${styles.heroTitle}`}>
          <div className={styles.heroTitleGrid}>
            {preview?.avatar && (
              <CornerFrame tone="lamp" className={styles.heroArchFrame}>
                <div className={styles.heroArch}>
                  <Photo
                    media={preview.avatar}
                    alt={`Chân dung chủ vườn ${preview.name}`}
                    ratio="4/5"
                    sizes="180px"
                  />
                </div>
              </CornerFrame>
            )}
            <div>
              <nav className={styles.heroNav} aria-label="Đường dẫn">
                <Link to="/nha-vuon">Nhà vườn</Link>
              </nav>
              {preview ? (
                <>
                  <h1 ref={headingRef} tabIndex={-1}>
                    {preview.name}
                  </h1>
                  <p className={styles.heroMeta}>
                    <span>{preview.address}</span>
                  </p>
                </>
              ) : (
                <div className={styles.heroPlaceholderCopy} aria-hidden="true">
                  <Skeleton width="18rem" height={42} />
                  <Skeleton width="14rem" height={16} />
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <div className={styles.shell}>
        <p className="vbloom-sr-only" role="status">
          Đang mở cửa nhà vườn…
        </p>
        <div className={styles.sectionPanel} aria-hidden="true">
          <div className="vbloom-placeholder-panel">
            <Skeleton width="32%" height={22} />
            <SkeletonText lines={4} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ArtisansPage() {
  const { params, page, update, setParams } = useFilters();
  const client = useQueryClient();
  const warmFarm = (slug: string) => warmArtisanDetail(client, slug);
  function mapLink(slug?: string) {
    const next = new URLSearchParams();
    if (slug) next.set('vuon', slug);
    for (const key of ['thang', 'phan-loai', 'tim']) {
      const value = params.get(key);
      if (value) next.set(key, value);
    }
    return next.size ? '/ban-do?' + next : '/ban-do';
  }
  const query = useQuery({
    queryKey: ['artisans', params.toString()],
    queryFn: ({ signal }) => getArtisans(params, signal),
    placeholderData: keepPreviousData,
  });
  const updating = query.isPlaceholderData;
  const slowUpdating = useDelayedFlag(updating, 120);
  return (
    <>
      <title>Nhà vườn · vBloom</title>
      <div className={common.catalogBanner} data-theme="dark">
        <BrandImage
          name="village-greenhouse"
          alt="Nhà lưới Tây Tựu"
          className={common.bannerBg}
          priority
        />
        <PageIntro title="Nhà vườn Tây Tựu">Tìm người trồng hoa và xem giờ đón khách.</PageIntro>
        <Link className={styles.mapAction} to={mapLink()}>
          <Icon name="mapPin" />
          Khám phá bản đồ
        </Link>
      </div>
      <CatalogFilters artisan>
        {params.get('thang') && (
          <p className={common.count}>
            Vườn có hoa thường vào mùa tháng {params.get('thang')} ·{' '}
            <Button type="button" tone="quiet" onClick={() => update('thang', '')}>
              Bỏ lọc tháng
            </Button>
          </p>
        )}
        {query.isPending ? (
          <Loading label="Đang tìm nhà vườn…" />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <p className={common.count} role="status">
              {slowUpdating ? (
                <span className={styles.updatingStatus}>
                  <span className={styles.updatingSpinner} data-spinner="" aria-hidden="true" />
                  Đang cập nhật nhà vườn…
                </span>
              ) : (
                `${query.data.total} nhà vườn · Trang ${page}`
              )}
            </p>
            {query.data.items.length ? (
              <div
                className={styles.gardens}
                data-updating={updating ? 'true' : undefined}
                data-slow-updating={slowUpdating ? 'true' : undefined}
                aria-busy={updating || undefined}
                inert={updating || undefined}
              >
                {query.data.items.map((a) => (
                  <article key={a.slug}>
                    <div className={styles.gardenMedia}>
                      <CardPhotoLink
                        to={`/nha-vuon/${a.slug}`}
                        transition="farm-hero"
                        warm={() => warmFarm(a.slug)}
                        isReady={() => isArtisanDetailReady(client, a.slug)}
                        className={styles.gardenPhoto}
                        aria-label={`Xem ${a.name}`}
                      >
                        <Photo media={a.cover} alt={a.name} />
                      </CardPhotoLink>
                      {a.avatar && a.avatar.id !== a.cover?.id && (
                        <div className={styles.gardenAvatar}>
                          <Photo media={a.avatar} alt={`Ảnh đại diện ${a.name}`} />
                        </div>
                      )}
                    </div>
                    <div className={styles.gardenBody}>
                      <div className={styles.gardenTitleRow}>
                        <h2>
                          <Link state={{ focusHeading: true }} to={`/nha-vuon/${a.slug}`}>
                            {a.name}
                          </Link>
                        </h2>
                        <Seal size="sm" />
                      </div>
                      <p className={styles.gardenAddress} title={a.address}>
                        <Icon name="mapPin" />
                        <span>{a.address}</span>
                      </p>
                      <div className={styles.gardenMetrics}>
                        {a.metrics && a.metrics.reviewCount > 0 ? (
                          <span
                            className={styles.metricRating}
                            aria-label={`${decimal(a.metrics.averageRating)} trên 5 từ ${a.metrics.reviewCount} đánh giá`}
                          >
                            <Icon name="star" />
                            <strong>{decimal(a.metrics.averageRating)}</strong>
                            <span className={styles.metricSub}>({a.metrics.reviewCount})</span>
                          </span>
                        ) : (
                          <span className={styles.metricMuted}>Chưa có đánh giá</span>
                        )}
                        {a.metrics && a.metrics.completedOrdersCount > 0 && (
                          <span className={styles.metricOrders}>
                            <Icon name="shoppingBag" />
                            <strong>
                              {a.metrics.completedOrdersCount.toLocaleString('vi-VN')}
                            </strong>
                            <span className={styles.metricSub}>đơn hoàn tất</span>
                          </span>
                        )}
                      </div>
                      <div className={styles.gardenFoot}>
                        <StatusDot state={a.visit.state}>{a.visit.label}</StatusDot>
                        <Link
                          className={styles.cardMapLink}
                          to={mapLink(a.slug)}
                          aria-label="Xem trên bản đồ"
                          title="Xem trên bản đồ"
                        >
                          <Icon name="mapPin" />
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty title="Chưa tìm thấy nhà vườn">
                Thử một tên khác hoặc <button onClick={() => setParams({})}>xóa bộ lọc</button>.
              </Empty>
            )}
            <div className={styles.pagerWrap} inert={updating || undefined}>
              <Pagination
                total={query.data.total}
                page={page}
                size={12}
                onPage={(value) => update('trang', String(value))}
              />
            </div>
          </>
        )}
      </CatalogFilters>
    </>
  );
}
export function ArtisanPage() {
  const { slug = '' } = useParams();
  const client = useQueryClient();
  const query = useQuery(artisanQuery(slug));
  // Giữ header đè ảnh cả lúc đang tải (khung chờ nền tối) để nội dung không bị đẩy khi dữ liệu về.
  useHeroHeader(!query.isError);
  if (query.isPending) {
    return <ArtisanPlaceholder preview={findCachedArtisanPreview(client, slug)} />;
  }
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <ArtisanContent artisan={query.data} />;
}
function ArtisanContent({ artisan: a }: { artisan: ArtisanDetail }) {
  const { params, page, update, setParams } = useFilters();
  const client = useQueryClient();
  const location = useLocation();
  const navigationType = useNavigationType();
  const heroRef = useHeroTransition<HTMLDivElement>(`/nha-vuon/${a.slug}`, 'farm-hero');
  const headingRef = useArrivalFocus<HTMLHeadingElement>();
  const [storyExpanded, setStoryExpanded] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const sectionTopRef = useRef<HTMLDivElement>(null);

  const activeSection = resolveStoreSection(params, {
    hash: location.hash,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    fromMap: (location.state as { from?: string } | null)?.from === 'map',
  });
  const { stripRef: shortcutsRef, indicatorRef } = useTabStrip<HTMLElement>(activeSection);

  const storeQuery = params.get('q') ?? '';
  const storeCategory = params.get('loai') ?? '';
  const storeForm = params.get('hinh-thuc') ?? '';
  const storeChannel = params.get('kenh') ?? '';
  const storeSort = params.get('sap-xep') ?? 'newest';
  const hasActiveFilters = Boolean(
    storeQuery || storeCategory || storeForm || storeChannel || storeSort !== 'newest',
  );
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const relation = useFarmRelation(a.slug);
  const canQuote = relation === 'none';
  const products = useQuery({
    queryKey: [
      'artisan-products',
      a.slug,
      page,
      storeQuery,
      storeCategory,
      storeForm,
      storeChannel,
      storeSort,
    ],
    queryFn: ({ signal }) =>
      getFarmProducts(
        a.slug,
        page,
        {
          q: storeQuery,
          category: storeCategory,
          form: storeForm,
          channel: storeChannel,
          sort: storeSort,
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const productsUpdating = products.isPlaceholderData;
  const slowProductsUpdating = useDelayedFlag(productsUpdating, 120);
  const formLabels: Record<string, string> = {
    cut: 'Cắt cành',
    pot: 'Chậu',
    seedling: 'Cây giống',
    arrangement: 'Bó, lẵng',
  };
  const channelLabels: Record<string, string> = {
    wholesale: 'Bán sỉ',
    retail: 'Bán lẻ',
    sample: 'Hộp mẫu',
  };
  const sortLabels: Record<string, string> = {
    newest: 'Mới nhất',
    best_selling: 'Bán chạy',
    price_asc: 'Giá tăng dần',
    price_desc: 'Giá giảm dần',
  };
  const activeFilterChips = [
    storeCategory
      ? {
          key: 'loai',
          label: categories?.find((c) => c.slug === storeCategory)?.name ?? storeCategory,
        }
      : null,
    storeForm ? { key: 'hinh-thuc', label: formLabels[storeForm] ?? storeForm } : null,
    storeChannel ? { key: 'kenh', label: channelLabels[storeChannel] ?? storeChannel } : null,
    storeSort !== 'newest' ? { key: 'sap-xep', label: sortLabels[storeSort] ?? storeSort } : null,
  ].filter((item): item is { key: string; label: string } => item !== null);
  const filterBadgeCount = [
    storeCategory,
    storeForm,
    storeChannel,
    storeSort !== 'newest' ? storeSort : '',
  ].filter(Boolean).length;
  const [lead, ...paragraphs] = a.story.split(/\n\s*\n/);
  const quote = /^“[^”]+”$/.test(lead) ? lead.slice(1, -1) : null;
  const storyParagraphs = quote ? paragraphs : [lead, ...paragraphs].filter(Boolean);
  const storyIsLong = storyParagraphs.length > 2 || storyParagraphs.join('\n\n').length > 420;
  const visibleStory =
    storyIsLong && !storyExpanded
      ? storyParagraphs.slice(0, 2).join('\n\n').slice(0, 420).trimEnd() + '…'
      : storyParagraphs.join('\n\n');

  // Ảnh đại diện đã nằm trong khung vòm ở đầu trang nên không lặp lại trong thư viện ảnh vườn.
  const gallery = a.gardenPhotos.slice(1).filter((photo) => photo.id !== a.avatar?.id);
  const metrics = a.metrics;
  const allBatches = a.activeBatches ?? [];
  const storeItems = products.data?.items ?? [];

  const clearFlowerFilters = () => {
    const next = new URLSearchParams(params);
    for (const key of ['q', 'loai', 'hinh-thuc', 'kenh', 'sap-xep', 'trang']) {
      next.delete(key);
    }
    setParams(next, { preventScrollReset: true });
  };

  const sectionCount = (key: StoreSection): number | undefined => {
    if (key === 'hoa') return products.data?.total;
    if (key === 'nhat-ky') return allBatches.length;
    if (key === 'danh-gia') return metrics?.reviewCount;
    return undefined;
  };

  const previousSection = useRef<StoreSection>(activeSection);

  // Khi đang cuộn sâu (thanh mục đã dính đầu màn hình) và bấm sang mục mới: đặt đầu nội dung mới ngay dưới thanh mục.
  // Không tự kéo trang lúc mới mở, khi đang ở gần đầu gian hàng hoặc khi quay lại bằng nút Back (POP).
  useLayoutEffect(() => {
    if (previousSection.current === activeSection) return;
    previousSection.current = activeSection;
    if (navigationType === 'POP') return;
    const nav = shortcutsRef.current;
    const anchor = sectionTopRef.current;
    if (!nav || !anchor) return;
    const stickyTop = parseFloat(getComputedStyle(nav).top) || 64;
    const anchorBottom = anchor.getBoundingClientRect().bottom;
    if (anchorBottom <= stickyTop + 2) {
      const targetY = Math.max(0, Math.round(window.scrollY + anchorBottom - stickyTop));
      if (Math.abs(window.scrollY - targetY) > 1) {
        window.scrollTo({ top: targetY, behavior: 'instant' });
      }
    }
  }, [activeSection, navigationType, shortcutsRef]);

  const warmSection = (key: StoreSection) => {
    if (key === 'danh-gia') {
      void client.prefetchQuery({
        queryKey: ['artisan-reviews', a.slug, null, false, 1],
        queryFn: ({ signal }) =>
          getArtisanReviews(a.slug, { rating: null, withPhotos: false, page: 1 }, signal),
        staleTime: 30_000,
      });
    }
  };

  const onSectionKeyDown = (event: KeyboardEvent<HTMLAnchorElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % STORE_SECTIONS.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + STORE_SECTIONS.length) % STORE_SECTIONS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = STORE_SECTIONS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    tabRefs.current[nextIndex]?.click();
  };

  return (
    <>
      <title>{`${a.name} · vBloom`}</title>
      <header className={styles.hero} data-theme="dark">
        <div ref={heroRef} className={styles.heroPhoto}>
          <Photo
            media={a.gardenPhotos[0] ?? a.avatar}
            alt={a.name}
            large
            mobileMedium
            priority
            sizes="100vw"
          />
        </div>
        <div className={`${styles.shell} ${styles.heroTitle}`}>
          <div className={styles.heroTitleGrid}>
            {a.avatar && (
              <CornerFrame tone="lamp" className={styles.heroArchFrame}>
                <div className={styles.heroArch}>
                  <Photo
                    media={a.avatar}
                    alt={`Chân dung chủ vườn ${a.name}`}
                    ratio="4/5"
                    sizes="180px"
                  />
                </div>
              </CornerFrame>
            )}
            <div className={styles.heroBody}>
              <div className={styles.heroKickerRow}>
                <nav className={styles.heroNav} aria-label="Đường dẫn">
                  <Link to="/nha-vuon">Nhà vườn</Link>
                </nav>
                {a.badges?.verified && (
                  <span className={styles.heroVerified}>
                    <Icon name="shieldCheck" />
                    Nhà vườn đã xác minh
                  </span>
                )}
              </div>
              <h1 ref={headingRef} tabIndex={-1}>
                {a.name}
              </h1>
              <p className={styles.heroMeta}>
                <span className={styles.heroAddress}>{a.address}</span>
                {metrics && metrics.reviewCount > 0 && (
                  <span className={styles.heroMetaRating}>
                    <strong>{decimal(metrics.averageRating)} / 5</strong>
                    <span aria-hidden="true">·</span>
                    <span>{metrics.reviewCount} đánh giá</span>
                  </span>
                )}
                {metrics && metrics.completedOrdersCount > 0 && (
                  <span className={styles.heroMetaWide}>
                    {metrics.completedOrdersCount.toLocaleString('vi-VN')} đơn hoàn tất
                  </span>
                )}
                <span className={styles.heroMetaWide}>{a.visit.status.label}</span>
              </p>
              <div className={styles.heroActionRow}>
                {canQuote && (
                  <ActionLink to={`/yeu-cau-bao-gia/tao?nha-vuon=${a.slug}`}>
                    <span>
                      Yêu cầu báo giá<span className={styles.wideOnly}> nhà vườn</span>
                    </span>
                  </ActionLink>
                )}
                <ThreadAction
                  context={{ contextType: 'farm_inquiry', contextId: a.id }}
                  label={
                    <span>
                      Nhắn tin<span className={styles.wideOnly}> với nhà vườn</span>
                    </span>
                  }
                />
                {a.location.lat !== null && activeSection !== 'lich-don' && (
                  <Link className={styles.heroMapLink} to={`/ban-do?vuon=${a.slug}`}>
                    <Icon name="mapPin" />
                    Bản đồ
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>
      <div className={styles.shell}>
        <div ref={sectionTopRef} className={styles.shortcutsAnchor} aria-hidden="true" />
        <nav ref={shortcutsRef} className={styles.shortcuts} aria-label="Khám phá nhà vườn">
          {STORE_SECTIONS.map((section, idx) => {
            const active = activeSection === section.key;
            const count = sectionCount(section.key);
            return (
              <Link
                key={section.key}
                ref={(node) => {
                  tabRefs.current[idx] = node;
                }}
                to={buildStoreSectionHref(a.slug, params, section.key)}
                preventScrollReset
                aria-current={active ? 'page' : undefined}
                onKeyDown={(event) => onSectionKeyDown(event, idx)}
                onPointerEnter={(event) =>
                  event.pointerType === 'mouse' && warmSection(section.key)
                }
                onTouchStart={() => warmSection(section.key)}
                onFocus={() => warmSection(section.key)}
              >
                <span>{section.label}</span>
                {count !== undefined && (
                  <span className={styles.shortcutCount}>
                    <span aria-hidden="true">·</span> {count}
                  </span>
                )}
              </Link>
            );
          })}
          <TabIndicator ref={indicatorRef} />
        </nav>

        {activeSection === 'hoa' && (
          <section className={styles.sectionPanel} aria-labelledby="hoa-vuon">
            <div className={styles.storeSectionHead}>
              <h2 id="hoa-vuon">Hoa đang bán tại vườn</h2>
              <Link className={styles.catalogSubLink} to={`/hoa?nha-vuon=${a.slug}`}>
                <span>Danh mục</span>
                <span className={styles.wideOnly}> đầy đủ</span>
                <Icon name="arrowRight" />
              </Link>
            </div>
            <div className={styles.storeToolbar}>
              <FilterSearch
                label="Tìm hoa trong vườn"
                name="tim-gian-hang"
                value={storeQuery}
                submit={(value) => update('q', value)}
                placeholder="Tìm hoa…"
              />
              <Button
                type="button"
                tone="secondary"
                className={styles.storeFilterBtn}
                aria-haspopup="dialog"
                onClick={() => setFilterOpen(true)}
              >
                <Icon name="filter" />
                <span>Lọc{filterBadgeCount > 0 ? ` (${filterBadgeCount})` : ''}</span>
              </Button>
              <select
                aria-label="Sắp xếp hoa trong vườn"
                className={styles.storeSortDesktop}
                value={storeSort}
                onChange={(e) =>
                  update('sap-xep', e.target.value === 'newest' ? '' : e.target.value)
                }
              >
                <option value="newest">Mới nhất</option>
                <option value="best_selling">Bán chạy</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
              </select>
            </div>
            {activeFilterChips.length > 0 && (
              <div className={styles.storeActiveChips} aria-label="Bộ lọc đang áp dụng">
                {activeFilterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className={styles.storeActiveChip}
                    onClick={() => update(chip.key, '')}
                    aria-label={`Bỏ lọc ${chip.label}`}
                  >
                    <span>{chip.label}</span>
                    <Icon name="close" />
                  </button>
                ))}
                <button
                  type="button"
                  className={styles.storeClearLink}
                  onClick={clearFlowerFilters}
                >
                  Xóa lọc
                </button>
              </div>
            )}
            <Modal
              open={filterOpen}
              title="Lọc hoa trong vườn"
              closeLabel="Đóng bộ lọc gian hàng"
              onClose={() => setFilterOpen(false)}
              footer={
                <>
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      tone="quiet"
                      onClick={() => {
                        clearFlowerFilters();
                        setFilterOpen(false);
                      }}
                    >
                      Xóa bộ lọc
                    </Button>
                  )}
                  <Button type="button" onClick={() => setFilterOpen(false)}>
                    {products.data
                      ? `Xem ${products.data.total.toLocaleString('vi-VN')} sản phẩm`
                      : 'Áp dụng'}
                  </Button>
                </>
              }
            >
              <div className={styles.storeFilterFields}>
                <Field name="store-category" label="Loại hoa">
                  <Select
                    id="store-category"
                    value={storeCategory}
                    onChange={(e) => update('loai', e.target.value)}
                  >
                    <option value="">Tất cả loại hoa</option>
                    {categories?.map((category) => (
                      <option key={category.slug} value={category.slug}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field name="store-form" label="Dạng sản phẩm">
                  <Select
                    id="store-form"
                    value={storeForm}
                    onChange={(e) => update('hinh-thuc', e.target.value)}
                  >
                    <option value="">Tất cả dạng</option>
                    <option value="cut">Cắt cành</option>
                    <option value="pot">Chậu</option>
                    <option value="seedling">Cây giống</option>
                    <option value="arrangement">Bó, lẵng</option>
                  </Select>
                </Field>
                <Field name="store-channel" label="Kênh mua">
                  <Select
                    id="store-channel"
                    value={storeChannel}
                    onChange={(e) => update('kenh', e.target.value)}
                  >
                    <option value="">Tất cả kênh</option>
                    <option value="wholesale">Bán sỉ</option>
                    <option value="retail">Bán lẻ</option>
                    <option value="sample">Hộp mẫu</option>
                  </Select>
                </Field>
                <Field name="store-sort" label="Sắp xếp">
                  <Select
                    id="store-sort"
                    value={storeSort}
                    onChange={(e) =>
                      update('sap-xep', e.target.value === 'newest' ? '' : e.target.value)
                    }
                  >
                    <option value="newest">Mới nhất</option>
                    <option value="best_selling">Bán chạy</option>
                    <option value="price_asc">Giá tăng dần</option>
                    <option value="price_desc">Giá giảm dần</option>
                  </Select>
                </Field>
              </div>
            </Modal>
            {products.isPending ? (
              <Loading label="Đang tải hoa của nhà vườn…" />
            ) : products.isError ? (
              <ErrorState error={products.error} retry={() => void products.refetch()} />
            ) : storeItems.length ? (
              <>
                <div
                  className={styles.storeGrid}
                  data-updating={productsUpdating ? 'true' : undefined}
                  aria-busy={productsUpdating || undefined}
                >
                  {storeItems.map((p) => (
                    <ProductCard
                      onQuickView={setQuickViewSlug}
                      key={p.id}
                      product={p}
                      channel={storeChannel}
                      seasonMonths={p.seasonMonths}
                      headingLevel={3}
                      hideArtisan
                      stale={slowProductsUpdating}
                    />
                  ))}
                </div>
                <Pagination
                  total={products.data.total}
                  page={page}
                  size={24}
                  onPage={(p) => update('trang', String(p))}
                />
              </>
            ) : (
              <Empty title="Chưa có sản phẩm phù hợp">
                {hasActiveFilters ? (
                  <>
                    Thử đổi từ khóa hoặc kênh mua, hoặc{' '}
                    <button type="button" onClick={clearFlowerFilters}>
                      xóa bộ lọc
                    </button>
                    .
                  </>
                ) : (
                  'Nhà vườn hiện chưa mở bán hoa công khai.'
                )}
              </Empty>
            )}
            {relation === 'own' && (
              <div className={styles.ownNotice}>
                <OwnFarmNote
                  text="Nhà vườn của bạn"
                  to="/quan-ly/ho-so"
                  linkLabel="Quản lý hồ sơ"
                />
              </div>
            )}
          </section>
        )}

        {activeSection === 'lich-don' && (
          <div className={`${styles.sectionPanel} ${styles.content}`}>
            <aside className={styles.visit}>
              <h2 id="den-vuon" className={styles.sectionAnchor}>
                Giờ đón khách
              </h2>
              <StatusDot state={a.visit.status.state}>{a.visit.status.label}</StatusDot>
              <FactList
                layout="rows"
                items={[
                  {
                    label: 'Hôm nay',
                    value:
                      a.visit.status.state !== 'paused' && a.visit.status.todayHours
                        ? a.visit.status.todayHours
                        : null,
                  },
                  { label: 'Lý do tạm ngưng', value: a.visit.pausedReason },
                  {
                    label: 'Phí tham quan',
                    value: a.visit.enabled ? a.visit.fee : null,
                    wide: true,
                  },
                  {
                    label: 'Điện thoại',
                    value: a.phone ? (
                      /^\d+$/.test(a.phone) ? (
                        <a href={`tel:${a.phone}`}>{a.phone}</a>
                      ) : (
                        a.phone
                      )
                    ) : null,
                  },
                ]}
              />
              {a.visit.enabled && a.visit.activities.length > 0 && (
                <>
                  <h3>Trải nghiệm tại vườn</h3>
                  <ul>
                    {a.visit.activities.map((activity) => (
                      <li key={activity}>{activityNames[activity] ?? activity}</li>
                    ))}
                  </ul>
                </>
              )}
              {a.visit.enabled && (
                <details className={styles.weekHours}>
                  <summary>Giờ mở cửa cả tuần</summary>
                  <dl>
                    {a.visit.schedule.map((day, i) => (
                      <div key={i}>
                        <dt>{days[i]}</dt>
                        <dd>{day ? `${day.open}–${day.close}` : 'Nghỉ'}</dd>
                      </div>
                    ))}
                  </dl>
                  <small>Lịch theo giờ Việt Nam. Nên kiểm tra lại trước khi đến.</small>
                </details>
              )}
              {a.visit.notes && (
                <blockquote className={styles.note}>
                  <strong>Lưu ý của chủ vườn</strong>
                  <p>{a.visit.notes}</p>
                </blockquote>
              )}
              {a.location.lat !== null && (
                <div className={styles.visitActions}>
                  <ActionLink to={`/ban-do?vuon=${a.slug}`}>Xem trên bản đồ</ActionLink>
                  {a.location.lng !== null && (
                    <a
                      className={styles.directionsBtn}
                      href={googleMapsDirectionsUrl(a.location.lat, a.location.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Chỉ đường (Google Maps)
                    </a>
                  )}
                </div>
              )}
              {relation === 'own' && (
                <div className={styles.quoteAction}>
                  <OwnFarmNote
                    text="Nhà vườn của bạn"
                    to="/quan-ly/ho-so"
                    linkLabel="Quản lý hồ sơ"
                  />
                </div>
              )}
              {a.experiences && a.experiences.length > 0 && (
                <div className={styles.quoteAction}>
                  <h3>Đặt lịch tham quan vườn</h3>
                  {a.experiences.map((exp) => (
                    <LinkRow
                      key={exp.id}
                      to={`/trai-nghiem/${exp.slug}`}
                      icon="ticket"
                      title={exp.title}
                      meta={`${vnd(String(exp.pricePerGuestVnd))} mỗi khách`}
                    />
                  ))}
                  <ActionLink to={`/trai-nghiem/${a.experiences[0]!.slug}`}>
                    Đặt lịch tham quan
                  </ActionLink>
                </div>
              )}
            </aside>

            <div className={styles.storyColumn}>
              {metrics &&
                (metrics.reviewCount > 0 ||
                  metrics.completedOrdersCount > 0 ||
                  metrics.totalUnitsSold > 0 ||
                  metrics.onTimeDeliveryRate !== null ||
                  metrics.medianResponseMinutes !== null) && (
                  <section className={styles.metricsStrip} aria-label="Chỉ số uy tín và giao dịch">
                    {metrics.reviewCount > 0 && (
                      <div className={styles.metricItem}>
                        <strong>{decimal(metrics.averageRating)}★</strong>
                        <span>{metrics.reviewCount} đánh giá xác minh</span>
                      </div>
                    )}
                    {metrics.completedOrdersCount > 0 && (
                      <div className={styles.metricItem}>
                        <strong>{metrics.completedOrdersCount.toLocaleString('vi-VN')}</strong>
                        <span>Đơn hoàn tất</span>
                      </div>
                    )}
                    {metrics.totalUnitsSold > 0 && (
                      <div className={styles.metricItem}>
                        <strong>{metrics.totalUnitsSold.toLocaleString('vi-VN')}</strong>
                        <span>Sản lượng đã giao</span>
                      </div>
                    )}
                    {metrics.onTimeDeliveryRate !== null && (
                      <div className={styles.metricItem}>
                        <strong>{metrics.onTimeDeliveryRate.toLocaleString('vi-VN')}%</strong>
                        <span>Tỷ lệ giao đúng hẹn</span>
                      </div>
                    )}
                    {metrics.medianResponseMinutes !== null && (
                      <div className={styles.metricItem}>
                        <strong>{responseTime(metrics.medianResponseMinutes)}</strong>
                        <span>Trung vị phản hồi báo giá</span>
                      </div>
                    )}
                  </section>
                )}
              <PaperTexture variant="giay-do" as="section" className={styles.story}>
                <h2>Chuyện của vườn</h2>
                {a.foundedYear && (
                  <p className={common.muted}>Gắn bó với nghề từ năm {a.foundedYear}</p>
                )}
                {quote && <blockquote>“{quote}”</blockquote>}
                <p>{visibleStory}</p>
                {storyIsLong && (
                  <Button
                    type="button"
                    tone="quiet"
                    onClick={() => setStoryExpanded((open) => !open)}
                  >
                    {storyExpanded ? 'Thu gọn chuyện vườn' : 'Đọc thêm chuyện vườn'}
                  </Button>
                )}
              </PaperTexture>
              <div className={styles.photos} data-count={gallery.length}>
                {gallery.map((image, idx) => (
                  <button
                    key={image.id}
                    type="button"
                    className={styles.photoBtn}
                    aria-label={`Xem lớn ảnh không gian ${a.name} (${idx + 1})`}
                    onClick={() => setGalleryIndex(idx)}
                  >
                    <Photo media={image} alt={`Không gian ${a.name}`} large />
                  </button>
                ))}
              </div>
              <PhotoViewer
                photos={gallery}
                label={`Không gian ${a.name}`}
                index={galleryIndex}
                onClose={() => setGalleryIndex(null)}
              />
              {a.certificates.length > 0 && (
                <section className={styles.certificates}>
                  <h2>Chứng nhận</h2>
                  {a.certificates.map((c) => (
                    <article key={c.id} data-has-image={c.image ? '' : undefined}>
                      {c.image && (
                        <a href={c.image.large} target="_blank" rel="noreferrer">
                          <Photo media={c.image} alt={c.name} />
                        </a>
                      )}
                      <div className={styles.certHead}>
                        <h3>{c.name}</h3>
                        <StatusPill
                          status={c.verified ? 'verified' : 'self'}
                          label={c.verified ? 'Đã xác minh bởi BQL' : 'Nhà vườn tự cung cấp'}
                          tone={c.verified ? 'success' : 'neutral'}
                        />
                      </div>
                      <FactList
                        min="8.5rem"
                        items={[
                          { label: 'Đơn vị cấp', value: c.issuer },
                          { label: 'Ngày cấp', value: date(c.issuedOn) },
                          {
                            label: 'Hết hạn',
                            value: c.expired
                              ? 'Đã hết hạn'
                              : c.expiresOn
                                ? date(c.expiresOn)
                                : 'Không thời hạn',
                          },
                        ]}
                      />
                      {!c.verified && (
                        <small className={styles.certNote}>Chưa được BQL xác minh.</small>
                      )}
                    </article>
                  ))}
                </section>
              )}
            </div>
          </div>
        )}

        {activeSection === 'nhat-ky' && (
          <section className={styles.sectionPanel} aria-labelledby="batches-heading">
            <h2 id="batches-heading">Các lứa hoa đang mở truy xuất</h2>
            {allBatches.length > 0 ? (
              <div className={styles.batchGrid}>
                {allBatches.map((batch) => (
                  <article key={batch.code} className={styles.batchCard}>
                    <Link to={`/lo/${batch.code}`}>
                      <Photo media={batch.cover} alt={batch.name} />
                    </Link>
                    <h3>
                      <Link to={`/lo/${batch.code}`}>{batch.name}</Link>
                    </h3>
                    <p className={styles.batchCode}>
                      <StatusPill status="lot" label={batch.code} />
                      <span>{batch.productName}</span>
                    </p>
                    {batch.availableQty !== null || batch.expectedHarvestOn ? (
                      <FactList
                        layout="rows"
                        items={[
                          {
                            label: 'Còn lại',
                            value:
                              batch.availableQty !== null
                                ? `${batch.availableQty.toLocaleString('vi-VN')} ${unitName[batch.expectedUnit ?? ''] ?? ''}`.trim()
                                : null,
                          },
                          {
                            label: 'Dự kiến thu',
                            value: batch.expectedHarvestOn ? date(batch.expectedHarvestOn) : null,
                          },
                        ]}
                      />
                    ) : (
                      <p>Đang theo dõi nhật ký</p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <Empty title="Chưa có lứa hoa đang mở truy xuất">
                Nhà vườn sẽ cập nhật nhật ký canh tác khi mở lứa hoa mới.
              </Empty>
            )}
          </section>
        )}

        {activeSection === 'danh-gia' && (
          <div id="danh-gia-vuon" className={styles.sectionPanel}>
            <StorefrontReviews slug={a.slug} />
          </div>
        )}
      </div>
      <ProductQuickView slug={quickViewSlug} onClose={() => setQuickViewSlug(null)} />
    </>
  );
}
