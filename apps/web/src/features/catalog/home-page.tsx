import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome, type Home, type HomeExperienceSummary, type Product } from './api';
import { useSession } from '../auth/api';
import { listNews } from '../community/api';
import { HomePriceSnapshot } from '../community/price-board';
import { leadStory } from '../community/news-format';
import { CategoryTag, NewsDate } from '../community/news-parts';
import { getTrace } from '../traceability/api';
import { lotPhase } from '../traceability/lot-phase';
import { ProductQuickView } from './quick-view';
import { ActionLink, Empty, ErrorState, Photo, VisitBadge } from '../../components/ui';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { classifySeasons } from './season';
import { Icon } from '../../components/icons';
import { Carousel } from '../../components/carousel';
import { LotStamp } from '../../components/design';
import {
  CornerFrame,
  FlowerRule,
  InkIllustration,
  PaperTexture,
  Seal,
  SeasonWheel,
  seasonKeyForMonth,
} from '../../components/ornament';
import { date, money, unitName } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import type { Visit } from '../../lib/types';
import { lotNameParts } from '../traceability/lot-name';
import { useHeroHeader } from '../../lib/header-mode';
import styles from './home.module.css';

function currentVnMonth() {
  return new Date(Date.now() + 7 * 3600_000).getUTCMonth() + 1;
}

const EXPERIENCE_CATEGORY_LABEL: Record<HomeExperienceSummary['category'], string> = {
  tour: 'Tham quan vườn',
  workshop: 'Workshop cắm hoa',
  photo: 'Chụp ảnh mùa hoa',
};

const DAY_TIMELINE: {
  time: string;
  title: string;
  caption: string;
  brandId: string;
  fallbackBrandId?: string;
}[] = [
  {
    time: '03:00',
    title: 'Chợ hoa đêm Tây Tựu',
    caption: 'Từ nửa đêm đến rạng sáng, trục đường hoa sáng đèn theo từng chuyến xe rời làng.',
    brandId: 'day-03-market',
    fallbackBrandId: 'night-market',
  },
  {
    time: '06:00',
    title: 'Cắt hoa sương sớm',
    caption: 'Cắt cành khi sương còn đọng trên lá để giữ thân căng nước và bền cánh.',
    brandId: 'day-06-harvest',
    fallbackBrandId: 'dusk-path',
  },
  {
    time: '10:00',
    title: 'Đóng bó giấy kraft',
    caption: 'Phân loại từng cỡ nụ, bọc giấy kraft thoáng ẩm và gắn tem lô tại sân vườn.',
    brandId: 'day-10-bundle',
    fallbackBrandId: 'hands-kraft',
  },
  {
    time: '17:00',
    title: 'Chăm luống trước hoàng hôn',
    caption: 'Tỉa nụ phụ, kiểm tra độ ẩm đất và dựng cọc giữ dáng thân hoa thẳng.',
    brandId: 'day-17-tending',
    fallbackBrandId: 'lamp-buds',
  },
  {
    time: '19:00',
    title: 'Thắp đèn trên ruộng cúc',
    caption: 'Kéo dài thời gian chiếu sáng để điều tiết thời điểm phân hóa mầm hoa đón vụ Tết.',
    brandId: 'day-19-lamps',
  },
];

const VILLAGE_HIGHLIGHTS = [
  {
    value: 'Từ thập niên 1930',
    label: 'Khởi nguồn nghề trồng hoa bên bờ sông Nhuệ (VTV, Hà Nội Mới)',
  },
  {
    value: 'Năm 2017',
    label: 'Đón nhận danh hiệu Làng nghề truyền thống Hà Nội (VTV)',
  },
  {
    value: '~280 – 300 ha',
    label: 'Quy mô vùng trồng hoa tập trung ghi nhận tại Tây Tựu (VietNamNet)',
  },
  {
    value: '22:00 – 03:00',
    label: 'Nhịp họp chợ hoa đêm dọc trục chính hơn 1 km (VietNamNet)',
  },
];

const EDITORIAL_MOMENT_NAMES = ['moment-1', 'moment-2', 'moment-3', 'moment-4', 'moment-5'];

export function HomePage() {
  useHeroHeader();
  const query = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  const season = seasonKeyForMonth(query.data?.seasonal.month ?? currentVnMonth());
  const heroWide = `hero-season-${season}`;
  const heroTall = `hero-season-${season}-tall`;
  return (
    <>
      <title>Hoa Tây Tựu · vBloom</title>
      <section className={styles.hero} data-theme="dark">
        <BrandImage
          name={hasBrandImage(heroWide) ? heroWide : 'hero-lamps'}
          mobile={hasBrandImage(heroTall) ? heroTall : 'hero-lamps-tall'}
          priority
          alt="Những luống cúc dưới dãy đèn ở Tây Tựu (Ảnh minh họa AI)"
          className={styles.heroPhoto}
        />
        <div className={styles.brighten} aria-hidden="true" />
        <div className={styles.glow} aria-hidden="true" />
        <div className={styles.heroCopy}>
          <h1>
            Đêm thắp đèn.
            <br />
            Ngày nở hoa.
          </h1>
          <p>
            Theo người Tây Tựu qua một mùa hoa, từ những luống cúc dưới đèn đến bó hoa rời vườn lúc
            sáng sớm.
          </p>
          <div className={styles.actions}>
            <ActionLink to="/hoa">Khám phá hoa</ActionLink>
            <ActionLink to="/trai-nghiem" tone="quiet">
              Đặt trải nghiệm
            </ActionLink>
          </div>
        </div>
        <div className={styles.scrollCue}>
          <a href="#hom-nay">
            Cuộn xuống
            <Icon name="scrollDown" />
          </a>
        </div>
      </section>
      {query.isPending ? (
        <div className={styles.loading} role="status">
          <div aria-hidden="true" />
          Đang mở triển lãm làng hoa…
        </div>
      ) : query.isError ? (
        <div className={styles.wrap}>
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        </div>
      ) : (
        <HomeContent home={query.data} />
      )}
    </>
  );
}

function HomeContent({ home }: { home: Home }) {
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const [featured, ...flowers] = home.seasonal.products;
  const role = useSession().data?.user?.role;
  const canQuote = !role || role === 'buyer';
  const openFarms = home.fieldStatus.openFarms ?? 0;

  return (
    <>
      {/* 1b. Dải "Hôm nay ở Tây Tựu" */}
      <section id="hom-nay" className={styles.todayStrip} aria-label="Hôm nay ở Tây Tựu">
        <div className={`${styles.wrap} ${styles.todayGrid}`}>
          <div className={styles.todayTitle}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            <strong>Hôm nay ở Tây Tựu</strong>
          </div>
          <Link to="/ban-do?trang-thai=open" className={styles.todayItem}>
            <span className={styles.todayValue}>{openFarms}</span>
            <span>vườn đang mở cửa</span>
          </Link>
          <Link to="/hoa?thu-hoach=harvest-soon" className={styles.todayItem}>
            <span className={styles.todayValue}>{home.fieldStatus.harvestSoon}</span>
            <span>lứa sắp cắt trong 14 ngày</span>
          </Link>
          <Link to="#theo-mot-lua-hoa" className={styles.todayItem}>
            <span className={styles.todayValue}>{home.fieldStatus.harvested}</span>
            <span>lứa vừa rời vườn</span>
          </Link>
        </div>
      </section>

      {/* 2. Giới thiệu làng trên nền giấy ấm */}
      <PaperTexture variant="giay-do" className={`${styles.introBand} reveal`}>
        <div className={`${styles.wrap} ${styles.introGrid}`}>
          <div className={styles.introPhotoWrap}>
            <BrandImage
              name={hasBrandImage('village-gate') ? 'village-gate' : 'dawn-mist'}
              alt="Cổng làng hoa Tây Tựu buổi sáng sớm (Ảnh minh họa AI)"
              className={styles.archImage}
              sizes="(max-width: 767px) 92vw, 38vw"
            />
            <span className={styles.aiCaption}>Ảnh minh họa AI</span>
          </div>
          <div className={styles.introCopy}>
            <FlowerRule align="start" eyebrow="câu chuyện làng nghề" />
            <h2>Một trăm năm giữ nghề trồng hoa bên bờ sông Nhuệ</h2>
            <p className={styles.dropCap}>
              Từ những thửa ruộng chuyên canh hoa ở vùng ven đô, người Tây Tựu chắt chiu kỹ thuật
              thắp đèn giữ nụ, chăm lứa hoa theo từng kỳ thời tiết và họp phiên chợ đêm trước khi
              bình minh lên trên phố Hà Nội.
            </p>
            <dl className={styles.highlights}>
              {VILLAGE_HIGHLIGHTS.map((item) => (
                <div key={item.value}>
                  <dt>{item.value}</dt>
                  <dd>{item.label}</dd>
                </div>
              ))}
            </dl>
            <div className={styles.inlineAction}>
              <ActionLink to="/lang-hoa" tone="secondary">
                Câu chuyện làng hoa
              </ActionLink>
              <Link className={styles.sourceRef} to="/lang-hoa#nguon">
                Xem nguồn tư liệu
              </Link>
            </div>
          </div>
        </div>
      </PaperTexture>

      {/* 3. Vòng mùa hoa */}
      <SeasonCalendar home={home} />

      {/* 4. Sắc hoa tháng này (Bento + Xem nhanh) */}
      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>
              {home.seasonal.inSeason
                ? `Sắc hoa tháng ${home.seasonal.month}`
                : 'Hoa từ các nhà vườn'}
            </h2>
            <p>
              Giá tham khảo tại vườn.{' '}
              {canQuote ? (
                <>
                  <Link to="/yeu-cau-bao-gia/tao">Gửi yêu cầu báo giá</Link> để trao đổi đơn sỉ.
                </>
              ) : (
                'Gửi yêu cầu báo giá để trao đổi đơn sỉ.'
              )}
            </p>
          </div>
          <Link to="/hoa">Xem tất cả hoa</Link>
        </div>
        {featured ? (
          <div className={styles.flowerLayout}>
            <article className={styles.featured}>
              <Link
                to={`/hoa/${featured.slug}`}
                aria-label={`Xem ${featured.name}`}
                className={styles.featuredPhoto}
                style={
                  featured.cover
                    ? { aspectRatio: `${featured.cover.width} / ${featured.cover.height}` }
                    : undefined
                }
              >
                <Photo media={featured.cover} alt={featured.name} />
              </Link>
              <FlowerInfo product={featured} onQuickView={setQuickViewSlug} />
            </article>
            <div className={styles.smallFlowers}>
              {flowers.slice(0, 4).map((p) => (
                <article key={p.id}>
                  <Link
                    to={`/hoa/${p.slug}`}
                    aria-label={`Xem ${p.name}`}
                    className={styles.smallPhoto}
                  >
                    <Photo media={p.cover} alt={p.name} />
                  </Link>
                  <FlowerInfo product={p} onQuickView={setQuickViewSlug} />
                </article>
              ))}
            </div>
          </div>
        ) : (
          <Empty title="Những lứa hoa đang được chuẩn bị">
            Hãy quay lại để xem hoa mới từ các nhà vườn.
          </Empty>
        )}
      </section>

      {/* 5. Một ngày ở Tây Tựu (khối tối, cuộn ngang Carousel) */}
      <section className={`${styles.daySection} reveal`} data-theme="dark">
        <div className={styles.wrap}>
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.darkEyebrow}>nhịp sống làng nghề</p>
              <h2>Một ngày ở Tây Tựu</h2>
              <p>
                Năm khung giờ nối tiếp nhau từ phiên chợ lúc 3 giờ sáng đến ánh đèn đêm ngoài ruộng.
              </p>
            </div>
            <Link to="/lang-hoa">Khám phá nét đặc sắc</Link>
          </div>
          <Carousel label="Một ngày ở Tây Tựu" layout="peek">
            {DAY_TIMELINE.map((stop, idx) => {
              const imgName = hasBrandImage(stop.brandId)
                ? stop.brandId
                : stop.fallbackBrandId && hasBrandImage(stop.fallbackBrandId)
                  ? stop.fallbackBrandId
                  : null;
              const fallbackBatchPhoto = !imgName
                ? home.batches[idx % Math.max(1, home.batches.length)]?.cover
                : null;
              return (
                <article key={stop.time} className={styles.dayCard}>
                  <div className={styles.dayPhoto}>
                    {imgName ? (
                      <BrandImage
                        name={imgName}
                        alt={`${stop.title} (Ảnh minh họa AI)`}
                        sizes="(max-width: 767px) 84vw, 34vw"
                      />
                    ) : (
                      <Photo media={fallbackBatchPhoto} alt={stop.title} />
                    )}
                    <span className={styles.dayTime}>{stop.time}</span>
                  </div>
                  <h3>{stop.title}</h3>
                  <p>{stop.caption}</p>
                  {imgName && <span className={styles.aiCaptionDark}>Ảnh minh họa AI</span>}
                </article>
              );
            })}
          </Carousel>
        </div>
      </section>

      {/* 6. Người giữ mùa hoa (Carousel 3–5 nhà vườn, CornerFrame + Seal) */}
      <KeepersSection home={home} />

      {/* 7. Trải nghiệm & workshop */}
      <ExperiencesSection experiences={home.experiences ?? []} />

      {/* 8. Theo một lứa hoa */}
      <div className={styles.wrap}>
        <FlowerRule />
      </div>
      <section id="theo-mot-lua-hoa" className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>Theo một lứa hoa</h2>
            <p>Từ ngày làm đất đến khi rời vườn. Mở tem để đọc nhật ký của người trồng.</p>
          </div>
          <Link to="/tra-cuu">Tra cứu mã lô</Link>
        </div>
        {home.batches.length ? (
          <div className={styles.batches}>
            {home.batches.map((batch) => (
              <HomeBatch key={batch.code} batch={batch} />
            ))}
          </div>
        ) : (
          <Empty title="Chưa có lô công khai">
            Nhà vườn sẽ chia sẻ nhật ký khi lứa hoa sẵn sàng.
          </Empty>
        )}
      </section>

      {/* 9. Bản đồ thu nhỏ (bấm vào sang /ban-do) */}
      <PaperTexture variant="giay-do" className={`${styles.miniMapBand} reveal`}>
        <div className={`${styles.wrap} ${styles.miniMapGrid}`}>
          <div>
            <FlowerRule align="start" eyebrow="ghé thăm tận vườn" />
            <h2>Đường vào từng ruộng hoa</h2>
            <p>
              Hiện có <strong>{openFarms} vườn đang mở cửa</strong> trên bản đồ Tây Tựu. Kiểm tra
              trạng thái đón khách, hướng dẫn đường đi và lịch trải nghiệm trước khi ghé thăm.
            </p>
            <div className={styles.miniMapActions}>
              <ActionLink to="/ban-do">Mở bản đồ làng hoa</ActionLink>
              <ActionLink to="/nha-vuon" tone="secondary">
                Xem tất cả nhà vườn
              </ActionLink>
            </div>
          </div>
          <Link to="/ban-do" className={styles.miniMapCard} aria-label="Mở bản đồ làng hoa Tây Tựu">
            <div className={styles.miniMapSketch} aria-hidden="true">
              <InkIllustration name="map-compass" size={72} />
              <InkIllustration name="map-lamp-field" size={92} />
              <InkIllustration name="map-greenhouse-cluster" size={92} />
            </div>
            <span className={styles.miniMapBadge}>
              {openFarms} vườn đang đón khách · Mở bản đồ tương tác →
            </span>
          </Link>
        </div>
      </PaperTexture>

      {/* 10. Khoảnh khắc (masonry nhật ký & ảnh thật) */}
      <MomentsSection moments={home.moments ?? []} />

      {/* 11. Khách nói gì (đánh giá đã xác thực) */}
      <ReviewsSection reviews={home.reviews ?? []} />

      {/* 12. Tin làng + Bảng giá sỉ tham khảo */}
      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.sectionHeading}>
          <h2>Tin làng</h2>
          <Link to="/tin-tuc">Đọc tất cả tin</Link>
        </div>
        <HomeNews />
        <HomePriceSnapshot />
      </section>

      <ProductQuickView slug={quickViewSlug} onClose={() => setQuickViewSlug(null)} />
    </>
  );
}

function SeasonCalendar({ home }: { home: Home }) {
  const [month, setMonth] = useState(home.seasonal.month);
  const field = home.fieldStatus;
  const groups = classifySeasons(home.seasonCalendar, home.categories, month);
  return (
    <section className={`${styles.wrap} ${styles.season}`} aria-labelledby="field-title">
      <FlowerRule align="start" eyebrow="nhịp mùa trong năm" />
      <h2 id="field-title">Tháng {home.seasonal.month} ở Tây Tựu</h2>
      <p className={styles.seasonSummary}>
        <Link to="/hoa?thu-hoach=growing">{field.growing} lứa còn trên luống</Link>,{' '}
        <Link to="/hoa?thu-hoach=harvest-soon">
          {field.harvestSoon} lứa sắp cắt trong hai tuần tới
        </Link>{' '}
        và{' '}
        <Link to={home.batches.length ? '#theo-mot-lua-hoa' : '/tra-cuu'}>
          {field.harvested} lứa vừa rời vườn
        </Link>
        .
      </p>
      <SeasonWheel
        entries={home.seasonCalendar}
        month={month}
        currentMonth={home.seasonal.month}
        onChange={setMonth}
      />
      <div role="region" aria-label={`Mùa hoa tháng ${month}`}>
        <p className={styles.seasonAnnouncement} role="status">
          Mùa hoa tháng {month} · {groups.reduce((total, group) => total + group.items.length, 0)}{' '}
          loại hoa
        </p>
        {groups.length ? (
          groups.map((group) => (
            <section className={styles.seasonGroup} key={group.id}>
              <h3>{group.label}</h3>
              <ul className={styles.seasonList}>
                {group.items.map((item) => {
                  const still = `${item.slug}-still`;
                  return (
                    <li key={item.slug}>
                      <Link to={`/hoa?phan-loai=${encodeURIComponent(item.slug)}&thang=${month}`}>
                        {hasBrandImage(still) && (
                          <BrandImage name={still} alt="" sizes="(max-width: 767px) 40vw, 20vw" />
                        )}
                        <strong>{item.name}</strong>
                        <span>
                          {item.productCount} sản phẩm · {item.range}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        ) : (
          <Empty title={`Chưa có lịch hoa tháng ${month}`}>Chọn tháng khác để xem mùa hoa.</Empty>
        )}
      </div>
    </section>
  );
}

function FlowerInfo({
  product: p,
  onQuickView,
}: {
  product: Product;
  onQuickView: (slug: string) => void;
}) {
  return (
    <div className={styles.flowerInfo}>
      <h3>
        <Link to={`/hoa/${p.slug}`}>{keepUnits(p.name)}</Link>
      </h3>
      <Link to={`/nha-vuon/${p.artisan.slug}`}>{p.artisan.name}</Link>
      <p className={styles.cardPrice}>
        {money(p.referencePrice)} / {unitName[p.unit] ?? p.unit}
      </p>
      <div className={styles.flowerCardFooter}>
        <div className={styles.badgeRow}>
          {p.hasBatch && <span className={styles.tag}>Có nhật ký lô</span>}
          {p.isSampleBox && <span className={styles.tag}>Hộp mẫu</span>}
          {p.retailEnabled && p.retailPrice && (
            <span className={styles.tag}>Bán lẻ {money(p.retailPrice)}</span>
          )}
        </div>
        <button type="button" className={styles.quickViewBtn} onClick={() => onQuickView(p.slug)}>
          Xem nhanh
        </button>
      </div>
    </div>
  );
}

function KeepersSection({ home }: { home: Home }) {
  const seen = new Set<string>();
  const items: {
    slug: string;
    name: string;
    story: string;
    generations: number | null;
    cover: Home['artisans'][number]['cover'];
    mainCategory?: { slug: string; name: string } | null;
    visit?: { status: Visit } | null;
    verified: boolean;
  }[] = [];

  if (home.featuredArtisan) {
    seen.add(home.featuredArtisan.slug);
    items.push({
      slug: home.featuredArtisan.slug,
      name: home.featuredArtisan.name,
      story: home.featuredArtisan.story,
      generations: home.featuredArtisan.generations,
      cover: home.featuredArtisan.avatar,
      mainCategory: home.featuredArtisan.mainCategory,
      visit: home.featuredArtisan.visit,
      verified: true,
    });
  }

  for (const a of home.artisans) {
    if (seen.has(a.slug)) continue;
    seen.add(a.slug);
    items.push({
      slug: a.slug,
      name: a.name,
      story: a.story ?? '',
      generations: a.generations,
      cover: a.cover,
      mainCategory: a.mainCategory,
      visit: a.visit,
      verified: a.verified !== false,
    });
  }

  if (!items.length) return null;

  return (
    <section className={`${styles.wrap} ${styles.section} reveal`}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Người giữ mùa hoa</h2>
          <p>Những hộ trồng hoa nhiều thế hệ đã được Ban quản lý làng nghề xác nhận hồ sơ.</p>
        </div>
        <Link to="/nha-vuon">Xem tất cả nhà vườn</Link>
      </div>
      <Carousel label="Người giữ mùa hoa" layout="peek">
        {items.slice(0, 5).map((a) => {
          const paragraphs = a.story.split(/\n\s*\n/).filter(Boolean);
          const quote = paragraphs[0]?.startsWith('“') ? paragraphs.shift() : null;
          return (
            <article key={a.slug} className={styles.keeperSlide}>
              <CornerFrame className={styles.keeperPhotoFrame}>
                <div className={styles.keeperPhoto}>
                  <Photo
                    media={a.cover}
                    alt={`Đôi tay và chân dung tại ${a.name}`}
                    ratio="4/5"
                    sizes="(max-width: 767px) 84vw, 32vw"
                  />
                </div>
              </CornerFrame>
              <div className={styles.keeperBody}>
                <div className={styles.keeperSealRow}>
                  {a.verified && <Seal size="sm" />}
                  {a.visit && <VisitBadge visit={a.visit.status} />}
                </div>
                {quote && <blockquote className={styles.keeperQuote}>{quote}</blockquote>}
                {paragraphs[0] && <p className={styles.keeperExcerpt}>{paragraphs[0]}</p>}
                <h3>
                  <Link to={`/nha-vuon/${a.slug}`}>{a.name}</Link>
                </h3>
                <p className={styles.keeperFacts}>
                  {a.generations ? `${a.generations} thế hệ giữ nghề` : 'Nhà vườn Tây Tựu'}
                  {a.mainCategory ? ` · Hoa chính: ${a.mainCategory.name}` : ''}
                </p>
                <Link className={styles.keeperMore} to={`/nha-vuon/${a.slug}`}>
                  Nghe chuyện của vườn →
                </Link>
              </div>
            </article>
          );
        })}
      </Carousel>
    </section>
  );
}

function ExperiencesSection({ experiences }: { experiences: HomeExperienceSummary[] }) {
  return (
    <section className={`${styles.wrap} ${styles.section} reveal`}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Trải nghiệm &amp; workshop</h2>
          <p>
            Theo lịch mở cửa thật của nhà vườn: đi ruộng hoa, cắm hoa kraft hoặc chụp ảnh mùa vụ.
          </p>
        </div>
        <Link to="/trai-nghiem">Xem tất cả trải nghiệm</Link>
      </div>
      {experiences.length ? (
        <div className={styles.experienceGrid}>
          {experiences.map((exp) => (
            <article key={exp.slug} className={styles.experienceCard}>
              <Link to={`/trai-nghiem/${exp.slug}`} className={styles.experiencePhoto}>
                <Photo
                  media={exp.cover}
                  alt={exp.title}
                  ratio="3/2"
                  sizes="(max-width: 767px) 92vw, 24vw"
                />
                <span className={styles.experienceTag}>
                  {EXPERIENCE_CATEGORY_LABEL[exp.category]}
                </span>
              </Link>
              <div className={styles.experienceBody}>
                <p className={styles.experienceArtisan}>{exp.artisan.name}</p>
                <h3>
                  <Link to={`/trai-nghiem/${exp.slug}`}>{exp.title}</Link>
                </h3>
                <dl className={styles.experienceMeta}>
                  <div>
                    <dt>Thời lượng</dt>
                    <dd>{exp.durationMinutes} phút</dd>
                  </div>
                  <div>
                    <dt>Chi phí</dt>
                    <dd>{money(exp.nextSlot?.effectivePriceVnd ?? exp.priceVnd)} / người</dd>
                  </div>
                  <div>
                    <dt>Khung giờ gần nhất</dt>
                    <dd>
                      {exp.nextSlot
                        ? `${date(exp.nextSlot.visitDate)} · ${exp.nextSlot.startTime} (còn ${exp.nextSlot.spotsLeft} chỗ)`
                        : 'Xem lịch đặt chỗ'}
                    </dd>
                  </div>
                </dl>
                <ActionLink to={`/trai-nghiem/${exp.slug}`} tone="secondary">
                  Đặt tham quan
                </ActionLink>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty title="Nhà vườn đang cập nhật lịch trải nghiệm">
          <Link to="/trai-nghiem">Mở trang trải nghiệm</Link> để theo dõi khung giờ mới nhất.
        </Empty>
      )}
    </section>
  );
}

function MomentsSection({ moments }: { moments: NonNullable<Home['moments']> }) {
  const brandMoments = EDITORIAL_MOMENT_NAMES.filter((name) => hasBrandImage(name));
  if (!moments.length && !brandMoments.length) return null;

  return (
    <section className={`${styles.wrap} ${styles.section} reveal`}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Khoảnh khắc ngoài luống</h2>
          <p>Ảnh chụp thực tế từ nhật ký chăm hoa các hộ trồng hoa Tây Tựu.</p>
        </div>
        <Link to="/tra-cuu">Xem nhật ký lô</Link>
      </div>
      <div className={styles.masonry}>
        {moments.map((m, idx) => (
          <figure
            key={m.id}
            className={`${styles.momentCard} ${idx % 3 === 0 ? styles.momentTall : ''}`}
          >
            <Link to={`/lo/${m.batchCode}`} className={styles.momentPhoto}>
              <Photo
                media={m.image}
                alt={`${m.headline} — ${m.artisan.name}`}
                sizes="(max-width: 767px) 46vw, 30vw"
              />
            </Link>
            <figcaption>
              <em>{m.headline}</em>
              <span>
                {m.artisan.name} · {date(m.recordedAt)}
              </span>
            </figcaption>
          </figure>
        ))}
        {brandMoments.map((name, idx) => (
          <figure key={name} className={styles.momentCard}>
            <div className={styles.momentPhoto}>
              <BrandImage
                name={name}
                alt={`Khoảnh khắc làng hoa Tây Tựu ${idx + 1} (Ảnh minh họa AI)`}
                sizes="(max-width: 767px) 46vw, 30vw"
              />
            </div>
            <figcaption>
              <em>Nhịp chăm hoa Tây Tựu</em>
              <span>Ảnh minh họa AI</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function ReviewsSection({ reviews }: { reviews: NonNullable<Home['reviews']> }) {
  if (!reviews.length) return null;
  return (
    <section className={`${styles.wrap} ${styles.section} reveal`}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Khách nói gì</h2>
          <p>Phản hồi thật từ người mua và khách hàng đã hoàn tất đơn hoa tại Tây Tựu.</p>
        </div>
      </div>
      <div className={styles.reviewGrid}>
        {reviews.map((review) => (
          <CornerFrame key={review.id} className={styles.reviewCard}>
            <article>
              <div className={styles.reviewTop}>
                <Seal label="Đánh giá đã xác thực" size="sm" />
                <span className={styles.reviewStars} aria-label={`${review.rating} trên 5 sao`}>
                  {'★'.repeat(Math.max(1, Math.min(5, Math.round(review.rating))))}
                </span>
              </div>
              <blockquote className={styles.reviewQuote}>“{review.comment}”</blockquote>
              <footer className={styles.reviewFooter}>
                <strong>{review.reviewerName}</strong>
                <span>
                  <Link to={`/hoa/${review.product.slug}`}>{review.product.name}</Link> ·{' '}
                  <Link to={`/nha-vuon/${review.artisan.slug}`}>{review.artisan.name}</Link>
                </span>
              </footer>
            </article>
          </CornerFrame>
        ))}
      </div>
    </section>
  );
}

function HomeBatch({ batch }: { batch: Home['batches'][number] }) {
  const needsTrace = !batch.startDate || !batch.artisan;
  const query = useQuery({
    queryKey: ['trace', batch.code],
    queryFn: ({ signal }) => getTrace(batch.code, signal),
    enabled: needsTrace,
  });
  const startDate = batch.startDate ?? query.data?.startDate;
  const phase = !needsTrace
    ? lotPhase({
        status: batch.status,
        expectedHarvestOn: batch.expectedHarvestOn,
        closedAt: batch.closedAt,
      })
    : query.data
      ? lotPhase(query.data)
      : 'Đang xem nhật ký tại vườn';
  const artisanName = batch.artisan?.name ?? query.data?.artisan.name;
  const name = lotNameParts(batch.name);
  return (
    <article>
      <Link
        to={`/lo/${batch.code}`}
        className={styles.batchPhoto}
        aria-describedby={`ten-lua-${batch.code}`}
      >
        <Photo media={batch.cover} alt={batch.productName} />
        <div className={styles.batchStamp}>
          <LotStamp code={batch.code} startDate={startDate} size="sm" />
        </div>
      </Link>
      <h3 id={`ten-lua-${batch.code}`}>
        <Link to={`/lo/${batch.code}`}>{name.title}</Link>
      </h3>
      <p className={styles.batchMeta}>
        {name.cycle && <span>{name.cycle}</span>}
        <span>{phase}</span>
        {artisanName && <span>{artisanName}</span>}
      </p>
    </article>
  );
}

function HomeNews() {
  const query = useQuery({
    queryKey: ['news', 'home'],
    queryFn: ({ signal }) => listNews({ pageSize: 12 }, signal),
    staleTime: 60_000,
  });
  if (query.isPending)
    return <div className={styles.newsPending} role="status" aria-label="Đang tải tin làng hoa" />;
  const items = query.data?.items ?? [];
  const lead = leadStory(items);
  const compact = items.filter((news) => news.id !== lead?.id).slice(0, lead ? 3 : 4);
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  if (!items.length)
    return <Empty title="Chưa có tin mới">Tin công khai của làng hoa sẽ xuất hiện tại đây.</Empty>;
  return (
    <div className={styles.news}>
      {lead && (
        <article className={styles.newsLead}>
          <Link
            to={`/tin-tuc/${lead.slug}`}
            className={styles.newsPhoto}
            aria-label={`Đọc ${lead.title}`}
          >
            <Photo
              media={lead.images[0]}
              alt={lead.title}
              ratio="16/9"
              sizes="(max-width: 899px) 100vw, 55vw"
            />
          </Link>
          <p className={styles.newsMeta}>
            <CategoryTag news={lead} />
            <span aria-hidden="true">·</span>
            <NewsDate news={lead} />
          </p>
          <h3>
            <Link to={`/tin-tuc/${lead.slug}`}>{lead.title}</Link>
          </h3>
        </article>
      )}
      <div className={styles.newsList}>
        {compact.map((post) => (
          <article key={post.id}>
            <Link
              to={`/tin-tuc/${post.slug}`}
              className={styles.newsThumb}
              aria-hidden="true"
              tabIndex={-1}
            >
              <Photo
                media={post.images[0]}
                alt={post.title}
                ratio="3/2"
                mobileMedium
                sizes="9rem"
              />
            </Link>
            <div>
              <p className={styles.newsMeta}>
                <CategoryTag news={post} />
                <span aria-hidden="true">·</span>
                <NewsDate news={post} />
              </p>
              <h3>
                <Link to={`/tin-tuc/${post.slug}`}>{post.title}</Link>
              </h3>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
