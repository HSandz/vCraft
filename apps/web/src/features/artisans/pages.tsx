import { useEffect, useMemo, useState } from 'react';
import { BrandImage } from '../../components/brand-image';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { PhotoViewer } from '../../components/photo-lightbox';
import { ThreadAction } from '../messaging/thread-action';
import { activityNames, googleMapsDirectionsUrl } from '../village-map/api';
import { CornerFrame, PaperTexture, Seal } from '../../components/ornament';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useHeroHeader } from '../../lib/header-mode';
import {
  CardPhotoLink,
  useArrivalFocus,
  useHeroTransition,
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
  StatusDot,
  StatusPill,
  LinkRow,
  MoreLink,
} from '../../components/ui';
import { Select } from '../../components/controls';
import {
  CatalogFilters,
  FilterSearch,
  PageIntro,
  ProductCard,
  useFilters,
} from '../catalog/components';
import { getCategories } from '../catalog/api';
import { OwnFarmNote, useFarmRelation } from '../retail/own-farm';
import { StorefrontReviews } from '../reviews/components';
import { ProductQuickView } from '../catalog/quick-view';
import { artisanQuery, getArtisans, getFarmProducts, type ArtisanDetail } from './api';
import common from '../catalog/catalog.module.css';
import styles from './artisans.module.css';
const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export function ArtisansPage() {
  const { params, page, update, setParams } = useFilters();
  const client = useQueryClient();
  const warmFarm = (slug: string) => void client.prefetchQuery(artisanQuery(slug));
  const query = useQuery({
    queryKey: ['artisans', params.toString()],
    queryFn: ({ signal }) => getArtisans(params, signal),
  });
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
        <Link className={styles.mapAction} to="/ban-do">
          <Icon name="mapPin" />
          Khám phá bản đồ
        </Link>
      </div>
      <CatalogFilters artisan>
        {query.isPending ? (
          <Loading label="Đang tìm nhà vườn…" />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <p className={common.count} role="status">
              {query.data.total} nhà vườn · Trang {page}
            </p>
            {query.data.items.length ? (
              <div className={styles.gardens}>
                {query.data.items.map((a) => (
                  <article key={a.slug}>
                    <div className={styles.gardenMedia}>
                      <CardPhotoLink
                        to={`/nha-vuon/${a.slug}`}
                        transition="farm-hero"
                        warm={() => warmFarm(a.slug)}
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
                          <Link to={`/nha-vuon/${a.slug}`}>{a.name}</Link>
                        </h2>
                        <Seal size="sm" />
                      </div>
                      <p className={styles.gardenAddress} title={a.address}>
                        {a.address}
                      </p>
                      <p className={common.muted}>
                        {a.metrics && a.metrics.reviewCount > 0
                          ? `★ ${decimal(a.metrics.averageRating)} (${a.metrics.reviewCount} đánh giá)`
                          : 'Chưa có đánh giá'}
                        {a.metrics && a.metrics.completedOrdersCount > 0
                          ? `, ${a.metrics.completedOrdersCount} đơn hoàn tất`
                          : ''}
                      </p>
                      <div className={styles.gardenFoot}>
                        <StatusDot state={a.visit.state}>{a.visit.label}</StatusDot>
                        <Link
                          className={styles.cardMapLink}
                          to={`/ban-do?vuon=${a.slug}`}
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
            <Pagination
              total={query.data.total}
              page={page}
              size={12}
              onPage={(value) => update('trang', String(value))}
            />
          </>
        )}
      </CatalogFilters>
    </>
  );
}
export function ArtisanPage() {
  const { slug = '' } = useParams();
  const query = useQuery(artisanQuery(slug));
  // Giữ header đè ảnh cả lúc đang tải (khung chờ nền tối) để nội dung không bị đẩy khi dữ liệu về.
  useHeroHeader(!query.isError);
  if (query.isPending)
    return (
      <div className={styles.heroPending} data-theme="dark">
        <Loading label="Đang mở cửa nhà vườn…" />
      </div>
    );
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <ArtisanContent artisan={query.data} />;
}
function ArtisanContent({ artisan: a }: { artisan: ArtisanDetail }) {
  const { params, page, update } = useFilters();
  const heroStyle = useHeroTransition(`/nha-vuon/${a.slug}`, 'farm-hero');
  const headingRef = useArrivalFocus<HTMLHeadingElement>();
  const [storyExpanded, setStoryExpanded] = useState(false);
  const [productsExpanded, setProductsExpanded] = useState(false);
  const [batchesExpanded, setBatchesExpanded] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);

  const storeQuery = params.get('q') ?? '';
  const storeCategory = params.get('loai') ?? '';
  const storeForm = params.get('hinh-thuc') ?? '';
  const storeChannel = params.get('kenh') ?? '';
  const storeSort = params.get('sap-xep') ?? 'newest';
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
  });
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
  // Hoa đã nằm ở mục nổi bật không hiện lại bên dưới khi khách chưa lọc, để một trang không lặp ảnh.
  // Một hàng bốn hoa nổi bật; phần còn lại nằm ở danh sách bên dưới.
  const featured = a.featuredProducts?.slice(0, 4) ?? [];
  const featuredIds = new Set(featured.map((p) => p.id));
  const browsing =
    !storeQuery && !storeCategory && !storeForm && !storeChannel && storeSort === 'newest';
  const storeItems = (products.data?.items ?? []).filter(
    (p) => !browsing || !featuredIds.has(p.id),
  );
  const INITIAL_PRODUCTS = 8;
  const INITIAL_BATCHES = 4;
  const visibleStoreItems =
    browsing && !productsExpanded && storeItems.length > INITIAL_PRODUCTS
      ? storeItems.slice(0, INITIAL_PRODUCTS)
      : storeItems;
  const allBatches = a.activeBatches ?? [];
  const visibleBatches =
    !batchesExpanded && allBatches.length > INITIAL_BATCHES
      ? allBatches.slice(0, INITIAL_BATCHES)
      : allBatches;

  const sectionLinks = useMemo(
    () =>
      [
        { id: 'hoa-vuon', label: 'Hoa' },
        { id: 'den-vuon', label: 'Trải nghiệm' },
        ...(allBatches.length ? [{ id: 'batches-heading', label: 'Lứa' }] : []),
        { id: 'danh-gia-vuon', label: 'Đánh giá' },
      ] as const,
    [allBatches.length],
  );
  const [activeSection, setActiveSection] = useState<string>(sectionLinks[0]?.id ?? 'hoa-vuon');

  useEffect(() => {
    const onScroll = () => {
      const passed = sectionLinks.filter((section) => {
        const top = document.getElementById(section.id)?.getBoundingClientRect().top;
        return top !== undefined && top <= window.innerHeight * 0.4;
      });
      setActiveSection(passed.at(-1)?.id ?? 'hoa-vuon');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [sectionLinks]);
  return (
    <>
      <title>{`${a.name} · vBloom`}</title>
      <header className={styles.hero} data-theme="dark">
        <div className={styles.heroPhoto} style={heroStyle}>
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
            <div>
              <nav className={styles.heroNav} aria-label="Đường dẫn">
                <Link to="/nha-vuon">Nhà vườn</Link>
              </nav>
              <h1 ref={headingRef} tabIndex={-1}>
                {a.name}
              </h1>
              <p>{a.address}</p>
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
              </div>
              {a.badges && (
                <div className={styles.badges}>
                  {a.badges.verified && <span className={styles.badge}>BQL đã xác minh</span>}
                  {a.badges.onTime && <span className={styles.badge}>Đúng hạn ≥ 95%</span>}
                  {a.badges.topRated && <span className={styles.badge}>Đánh giá cao</span>}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <div className={styles.shell}>
        <nav className={styles.shortcuts} aria-label="Khám phá nhà vườn">
          {sectionLinks.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              aria-current={activeSection === section.id ? 'true' : undefined}
              onClick={() => setActiveSection(section.id)}
            >
              {section.label}
            </a>
          ))}
        </nav>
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
        <div id="hoa-vuon" className={styles.sectionAnchor}>
          {featured.length > 0 && (
            <section className={styles.showcase} aria-labelledby="featured-heading">
              <div className={common.sectionHeading}>
                <h2 id="featured-heading">Hoa nổi bật tại vườn</h2>
              </div>
              <div className={common.grid}>
                {featured.map((p) => (
                  <ProductCard
                    onQuickView={setQuickViewSlug}
                    key={p.id}
                    product={p}
                    seasonMonths={p.seasonMonths}
                    headingLevel={3}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
        <div className={styles.content}>
          <div>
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
                { label: 'Phí tham quan', value: a.visit.enabled ? a.visit.fee : null, wide: true },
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
        </div>
        <section className={styles.products}>
          <div className={common.sectionHeading}>
            <h2 id="mua-hoa">
              {browsing && featuredIds.size ? 'Hoa khác của nhà vườn' : 'Hoa của nhà vườn'}
            </h2>
            <MoreLink to={`/hoa?nha-vuon=${a.slug}`}>Xem trong danh mục</MoreLink>
          </div>
          <div className={styles.storeToolbar}>
            <FilterSearch
              label="Tìm trong gian hàng"
              name="tim-gian-hang"
              value={storeQuery}
              submit={(value) => update('q', value)}
              placeholder="Tìm tên hoa…"
            />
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
          {products.isPending ? (
            <Loading />
          ) : products.isError ? (
            <ErrorState error={products.error} retry={() => void products.refetch()} />
          ) : products.data.items.length ? (
            <>
              {!storeItems.length && (
                <p className={common.muted}>Vườn đang bày đủ hoa ở mục nổi bật phía trên.</p>
              )}
              <div className={common.grid}>
                {visibleStoreItems.map((p) => (
                  <ProductCard
                    onQuickView={setQuickViewSlug}
                    key={p.id}
                    product={p}
                    channel={storeChannel}
                    seasonMonths={p.seasonMonths}
                    headingLevel={3}
                  />
                ))}
              </div>
              {browsing && storeItems.length > INITIAL_PRODUCTS && (
                <div className={styles.showMoreRow}>
                  <Button
                    type="button"
                    tone="secondary"
                    onClick={() => setProductsExpanded((open) => !open)}
                  >
                    {productsExpanded
                      ? 'Thu gọn danh sách hoa'
                      : `Xem thêm ${storeItems.length - INITIAL_PRODUCTS} sản phẩm`}
                  </Button>
                </div>
              )}
              <Pagination
                total={products.data.total}
                page={page}
                size={24}
                onPage={(p) => update('trang', String(p))}
              />
            </>
          ) : (
            <Empty title="Chưa có sản phẩm phù hợp">
              Thử đổi từ khóa hoặc kênh mua để xem thêm hoa của nhà vườn.
            </Empty>
          )}
        </section>
        {allBatches.length > 0 && (
          <section
            className={`${styles.products} ${styles.sectionAnchor}`}
            aria-labelledby="batches-heading"
          >
            <h2 id="batches-heading">Các lứa hoa đang mở truy xuất</h2>
            <div className={styles.batchGrid}>
              {visibleBatches.map((batch) => (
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
            {allBatches.length > INITIAL_BATCHES && (
              <div className={styles.showMoreRow}>
                <Button
                  type="button"
                  tone="secondary"
                  onClick={() => setBatchesExpanded((open) => !open)}
                >
                  {batchesExpanded
                    ? 'Thu gọn danh sách lứa'
                    : `Xem thêm ${allBatches.length - INITIAL_BATCHES} lứa hoa`}
                </Button>
              </div>
            )}
          </section>
        )}
        <div id="danh-gia-vuon" className={styles.sectionAnchor}>
          <StorefrontReviews slug={a.slug} />
        </div>
      </div>
      <ProductQuickView slug={quickViewSlug} onClose={() => setQuickViewSlug(null)} />
    </>
  );
}
