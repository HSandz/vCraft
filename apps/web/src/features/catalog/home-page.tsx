import { useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome, type Home, type HomeExperienceSummary, type Product } from './api';
import { useSession } from '../auth/api';
import { listNews } from '../community/api';
import { HomePriceSnapshot } from '../community/price-board';
import { leadStory } from '../community/news-format';
import { CategoryTag, NewsDate } from '../community/news-parts';
import { TOUR_TYPE_LABELS } from '../tourism/api';
import { getTrace } from '../traceability/api';
import { lotPhase } from '../traceability/lot-phase';
import { ProductQuickView } from './quick-view';
import { ProductPhotoLink } from './product-photo-link';
import {
  ActionLink,
  Empty,
  ErrorState,
  Photo,
  StatusDot,
  StatusPill,
  VisitBadge,
} from '../../components/ui';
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
import { HOME_MOMENTS, oncePerStage } from '../village/moments';
import styles from './home.module.css';

function currentVnMonth() {
  return new Date(Date.now() + 7 * 3600_000).getUTCMonth() + 1;
}

// Mỗi mốc khớp giờ và nội dung của ảnh `brand-day-*` (kế hoạch ảnh §7.4).
const DAY_TIMELINE = [
  {
    time: '03:00',
    title: 'Chợ hoa đêm Tây Tựu',
    caption: 'Từ nửa đêm đến rạng sáng, trục đường hoa sáng đèn theo từng chuyến xe rời làng.',
    image: 'day-0300-market',
  },
  {
    time: '05:30',
    title: 'Cắt hoa sương sớm',
    caption: 'Cắt cành khi sương còn đọng trên lá để giữ thân căng nước và bền cánh.',
    image: 'day-0530-harvest',
  },
  {
    time: '08:00',
    title: 'Đóng bó giấy kraft',
    caption: 'Phân loại từng cỡ nụ, bọc giấy kraft thoáng ẩm và gắn tem lô tại sân vườn.',
    image: 'day-0800-bundling',
  },
  {
    time: '11:00',
    title: 'Chăm luống trong nhà lưới',
    caption: 'Phun sương giữ ẩm, tỉa nụ phụ và dựng dây đỡ cho thân hoa thẳng.',
    image: 'day-1100-greenhouse',
  },
  {
    time: '16:00',
    title: 'Hoa rời làng',
    caption: 'Bó hoa xếp lên xe, theo đường làng ra phố cho kịp chuyến giao.',
    image: 'day-1600-delivery',
  },
  {
    time: '18:30',
    title: 'Thắp đèn trên ruộng cúc',
    caption: 'Kéo dài thời gian chiếu sáng để điều tiết thời điểm phân hóa mầm hoa đón vụ Tết.',
    image: 'day-1830-lamps',
  },
] as const;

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

export function HomePage() {
  useHeroHeader();
  const [scene, setScene] = useState(0);
  const query = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  const season = seasonKeyForMonth(query.data?.seasonal.month ?? currentVnMonth());
  const views = [
    { image: `hero-season-${season}`, time: '18:30', title: 'Lên đèn trên ruộng cúc' },
    DAY_TIMELINE[0],
    DAY_TIMELINE[1],
    DAY_TIMELINE[2],
  ] as const;
  const view = views[scene];
  return (
    <>
      <title>Hoa Tây Tựu · vBloom</title>
      <section className={styles.hero} data-theme="dark">
        <BrandImage
          key={view.image}
          name={view.image}
          mobile={`${view.image}-tall`}
          priority
          alt={`${view.title} ở Tây Tựu`}
          className={styles.heroPhoto}
        />
        <div className={styles.brighten} aria-hidden="true" />
        <div className={styles.glow} aria-hidden="true" />
        <div className={styles.heroCopy}>
          <Link className={styles.locality} to="/ban-do">
            <Icon name="mapPin" />
            Tây Tựu, Hà Nội
          </Link>
          <h1>
            Đêm thắp đèn.
            <br />
            <em>Ngày nở hoa.</em>
          </h1>
          <p>
            Chọn hoa trực tiếp từ nhà vườn, theo dõi từng lứa hoa hoặc hẹn một buổi ghé thăm làng.
          </p>
          <div className={styles.actions}>
            <ActionLink to="/hoa">
              Khám phá hoa <Icon name="arrowLeft" />
            </ActionLink>
            <ActionLink to="/trai-nghiem" tone="quiet">
              Đặt trải nghiệm
            </ActionLink>
          </div>
        </div>
        <div className={styles.sceneBar}>
          <div className={styles.views} role="group" aria-label="Xem cảnh làng hoa theo giờ">
            {views.map((item, i) => (
              <button
                type="button"
                key={item.image}
                onClick={() => setScene(i)}
                aria-pressed={i === scene}
              >
                <BrandImage name={item.image} sizes="80px" alt="" />
                <span>
                  <strong>{item.time}</strong>
                  {item.title}
                </span>
              </button>
            ))}
          </div>
          <div className={styles.scrollCue}>
            <a href="#hom-nay">
              Cuộn xuống
              <Icon name="scrollDown" />
            </a>
          </div>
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
  const canQuote = !role || role === 'member';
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
          {openFarms > 0 ? (
            <Link to="/ban-do?dang-mo=1" className={styles.todayItem}>
              <span className={styles.todayValue}>{openFarms}</span>
              <span>vườn đang mở cửa</span>
            </Link>
          ) : (
            <Link to="/ban-do" className={styles.todayItem}>
              <span>Vườn đang ngoài giờ đón khách · xem giờ mở</span>
            </Link>
          )}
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
      <nav aria-label="Mục trang chủ" className="mobileSections">
        <a href="#hoa-theo-mua">Hoa theo mùa</a>
        <a href="#theo-mot-lua-hoa">Lứa hoa</a>
        <a href="#trai-nghiem">Trải nghiệm</a>
        <a href="#tin-lang">Tin làng</a>
      </nav>
      <section id="hoa-theo-mua" className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>
              {home.seasonal.inSeason
                ? `Sắc hoa tháng ${home.seasonal.month}`
                : 'Hoa từ các nhà vườn'}
            </h2>
            <p>
              <Link to="/hoa?kenh=retail">Mua lẻ theo quy cách</Link> ·{' '}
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
              <ProductPhotoLink
                slug={featured.slug}
                aria-label={`Xem ${featured.name}`}
                className={styles.featuredPhoto}
                style={
                  featured.cover
                    ? { aspectRatio: `${featured.cover.width} / ${featured.cover.height}` }
                    : undefined
                }
              >
                <Photo
                  media={featured.cover}
                  alt={featured.name}
                  sizes="(max-width: 767px) 100vw, 50vw"
                />
              </ProductPhotoLink>
              <FlowerInfo product={featured} onQuickView={setQuickViewSlug} />
            </article>
            <div className={styles.smallFlowers}>
              {flowers.slice(0, 4).map((p) => (
                <article key={p.id}>
                  <ProductPhotoLink
                    slug={p.slug}
                    aria-label={`Xem ${p.name}`}
                    className={styles.smallPhoto}
                  >
                    <Photo
                      media={p.cover}
                      alt={p.name}
                      mobileMedium
                      sizes="(max-width: 767px) 74vw, 40vw"
                    />
                  </ProductPhotoLink>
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
      <KeepersSection home={home} />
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
            {home.batches.slice(0, 3).map((batch) => (
              <HomeBatch key={batch.code} batch={batch} />
            ))}
          </div>
        ) : (
          <Empty title="Chưa có lô công khai">
            Nhà vườn sẽ chia sẻ nhật ký khi lứa hoa sẵn sàng.
          </Empty>
        )}
      </section>
      <ExperiencesSection experiences={(home.experiences ?? []).slice(0, 3)} />
      <SeasonCalendar home={home} />
      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.sectionHeading}>
          <h2 id="tin-lang">Tin làng</h2>
          <Link to="/tin-tuc">Đọc tất cả tin</Link>
        </div>
        <HomeNews />
        <div className={styles.priceSnapshotWrap}>
          <HomePriceSnapshot />
        </div>
      </section>
      <VillageStoriesSection home={home} openFarms={openFarms} />
      <ProductQuickView slug={quickViewSlug} onClose={() => setQuickViewSlug(null)} />
    </>
  );
}

const VILLAGE_STORY_TABS = [
  {
    id: 'history',
    title: 'Lịch sử & nhịp ngày',
    subtitle: 'Gần một thế kỷ giữ nghề bên sông Nhuệ',
    image: 'village-lane',
  },
  {
    id: 'map',
    title: 'Đường vào làng & bản đồ',
    subtitle: 'Tìm vườn đang mở cửa và lối đi thực tế',
    image: 'day-0530-harvest',
  },
  {
    id: 'moments',
    title: 'Nhật ký luống & lời kể',
    subtitle: 'Khoảnh khắc từ vườn và đánh giá xác thực',
    image: 'day-0800-bundling',
  },
] as const;

type StoryTabId = (typeof VILLAGE_STORY_TABS)[number]['id'];

function VillageStoriesSection({ home, openFarms }: { home: Home; openFarms: number }) {
  const [activeTab, setActiveTab] = useState<StoryTabId>('history');

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = VILLAGE_STORY_TABS.length;
    const nextIndex: Record<string, number> = {
      ArrowLeft: (index + total - 1) % total,
      ArrowRight: (index + 1) % total,
      Home: 0,
      End: total - 1,
    };
    const target = nextIndex[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const nextTab = VILLAGE_STORY_TABS[target]!;
    setActiveTab(nextTab.id);
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
  }

  return (
    <section className={styles.moreVillage} aria-labelledby="village-stories-heading">
      <div className={styles.wrap}>
        <div className={styles.villageStoriesHeader}>
          <div>
            <FlowerRule align="start" eyebrow="chuyện làng nghề" />
            <h2 id="village-stories-heading">Chuyện làng hoa</h2>
          </div>
          <Link to="/lang-hoa">Khám phá làng Tây Tựu →</Link>
        </div>

        <div className={styles.storyTabs} role="tablist" aria-labelledby="village-stories-heading">
          {VILLAGE_STORY_TABS.map((tab, index) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`story-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`story-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                className={styles.storyTab}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                onClick={() => setActiveTab(tab.id)}
              >
                <span className={styles.storyTabThumb} aria-hidden="true">
                  <BrandImage name={tab.image} sizes="96px" alt="" />
                </span>
                <span className={styles.storyTabCopy}>
                  <strong>{tab.title}</strong>
                  <span>{tab.subtitle}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`story-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`story-tab-${activeTab}`}
        className={styles.storyPanel}
      >
        {activeTab === 'history' && (
          <>
            <PaperTexture variant="giay-do" className={styles.introBand}>
              <div className={`${styles.wrap} ${styles.introGrid}`}>
                <div className={styles.introPhotoWrap}>
                  <BrandImage
                    name="village-lane"
                    alt="Đường nhỏ giữa ruộng hoa Tây Tựu buổi sáng sớm"
                    className={styles.archImage}
                    sizes="(max-width: 767px) 100vw, 45vw"
                  />
                </div>
                <div className={styles.introCopy}>
                  <FlowerRule align="start" eyebrow="câu chuyện làng nghề" />
                  <h3>Gần một thế kỷ giữ nghề trồng hoa bên bờ sông Nhuệ</h3>
                  <p className={styles.dropCap}>
                    Từ những thửa ruộng chuyên canh hoa ở vùng ven đô, người Tây Tựu chắt chiu kỹ
                    thuật thắp đèn giữ nụ, chăm lứa hoa theo từng kỳ thời tiết và họp phiên chợ đêm
                    trước khi bình minh lên trên phố Hà Nội.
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
            <section className={styles.daySection} data-theme="dark">
              <div className={styles.wrap}>
                <div className={styles.sectionHeading}>
                  <div>
                    <p className={styles.darkEyebrow}>nhịp sống làng nghề</p>
                    <h3>Một ngày ở Tây Tựu</h3>
                    <p>
                      Sáu khung giờ nối tiếp nhau từ phiên chợ lúc 3 giờ sáng đến ánh đèn tối ngoài
                      ruộng.
                    </p>
                  </div>
                  <Link to="/lang-hoa">Khám phá nét đặc sắc</Link>
                </div>
                <Carousel label="Một ngày ở Tây Tựu" layout="peek">
                  {DAY_TIMELINE.map((stop) => (
                    <article key={stop.time} className={styles.dayCard}>
                      <div className={styles.dayPhoto}>
                        <BrandImage
                          name={stop.image}
                          mobile={`${stop.image}-tall`}
                          alt={stop.title}
                          sizes="(max-width: 767px) 84vw, 34vw"
                        />
                        <span className={styles.dayTime}>{stop.time}</span>
                      </div>
                      <h4>{stop.title}</h4>
                      <p>{stop.caption}</p>
                    </article>
                  ))}
                </Carousel>
              </div>
            </section>
          </>
        )}

        {activeTab === 'map' && (
          <PaperTexture variant="giay-do" className={styles.miniMapBand}>
            <div className={`${styles.wrap} ${styles.miniMapGrid}`}>
              <div>
                <FlowerRule align="start" eyebrow="ghé thăm tận vườn" />
                <h3>Đường vào từng ruộng hoa</h3>
                <p>
                  {openFarms > 0 ? (
                    <>
                      Hiện có <strong>{openFarms} vườn đang mở cửa</strong> trên bản đồ Tây Tựu.
                    </>
                  ) : (
                    'Lúc này các vườn đang ngoài giờ đón khách.'
                  )}{' '}
                  Kiểm tra giờ mở, đường đi và lịch trải nghiệm trước khi ghé thăm.
                </p>
                <div className={styles.miniMapActions}>
                  <ActionLink to="/ban-do">Mở bản đồ làng hoa</ActionLink>
                  <ActionLink to="/nha-vuon" tone="secondary">
                    Xem tất cả nhà vườn
                  </ActionLink>
                </div>
              </div>
              <Link
                to="/ban-do"
                className={styles.miniMapCard}
                aria-label="Mở bản đồ làng hoa Tây Tựu"
              >
                <div className={styles.miniMapSketch} aria-hidden="true">
                  <InkIllustration name="map-compass" size={72} />
                  <InkIllustration name="map-lamp-field" size={92} />
                  <InkIllustration name="map-greenhouse-cluster" size={92} />
                </div>
                <span className={styles.miniMapBadge}>
                  {openFarms > 0 ? `${openFarms} vườn đang đón khách · ` : ''}Mở bản đồ tương tác →
                </span>
              </Link>
            </div>
          </PaperTexture>
        )}

        {activeTab === 'moments' && (
          <>
            <MomentsSection moments={oncePerStage(home.moments ?? [])} />
            <ReviewsSection reviews={home.reviews ?? []} />
          </>
        )}
      </div>
    </section>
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
        {p.retailOffer ? (
          <>
            Bán lẻ {money(p.retailOffer.price)} / {unitName[p.retailOffer.unit]}
          </>
        ) : p.wholesaleEnabled !== false ? (
          <>
            Giá sỉ tham khảo {money(p.referencePrice)} / {unitName[p.unit] ?? p.unit}
          </>
        ) : (
          'Tạm hết hàng'
        )}
      </p>
      <div className={styles.flowerCardFooter}>
        <div className={styles.badgeRow}>
          {p.hasBatch && <span className={styles.tag}>Có nhật ký lô</span>}
          {p.isSampleBox && <span className={styles.tag}>Hộp mẫu</span>}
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
                    alt={`Ảnh bìa ${a.name}`}
                    ratio="3/2"
                    sizes="(max-width: 767px) 100vw, 45vw"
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
                  <StatusPill
                    status="generations"
                    label={a.generations ? `${a.generations} thế hệ giữ nghề` : 'Nhà vườn Tây Tựu'}
                  />
                  {a.mainCategory && (
                    <StatusPill
                      status="main-category"
                      label={`Hoa chính: ${a.mainCategory.name}`}
                      tone="accent"
                    />
                  )}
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
          <h2 id="trai-nghiem">Trải nghiệm &amp; workshop</h2>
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
                  sizes="(max-width: 767px) 100vw, 40vw"
                />
                <span className={styles.experienceTag}>{TOUR_TYPE_LABELS[exp.type]}</span>
              </Link>
              <div className={styles.experienceBody}>
                <p className={styles.experienceArtisan}>{exp.farmName}</p>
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
                    <dd>{money(Number(exp.pricePerGuestVnd))} / người</dd>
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
  return (
    <section className={`${styles.wrap} ${styles.section} reveal`}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Khoảnh khắc ngoài luống</h2>
          <p>Ảnh từ nhật ký lô của các nhà vườn, xen những khoảnh khắc đời thường.</p>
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
              <Photo media={m.media} alt={m.caption} sizes="(max-width: 767px) 55vw, 40vw" />
            </Link>
            <figcaption>
              <em>{m.stage}</em>
              <span>{m.artisanName}</span>
            </figcaption>
          </figure>
        ))}
        {HOME_MOMENTS.map((moment) => (
          <figure key={moment.id} className={styles.momentCard}>
            <div className={styles.momentPhoto}>
              <BrandImage
                name={moment.id}
                alt={moment.caption}
                sizes="(max-width: 767px) 46vw, 30vw"
              />
            </div>
            <figcaption>
              <em>{moment.caption}</em>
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
          <p>Đánh giá từ khách đã hoàn tất đơn hoa tại các vườn Tây Tựu.</p>
        </div>
      </div>
      <div className={styles.reviewGrid}>
        {reviews.map((review) => (
          <CornerFrame key={review.id} className={styles.reviewCard}>
            <article>
              <div className={styles.reviewTop}>
                <Seal label="Đánh giá đã xác thực" size="sm" />
                <span
                  className={styles.reviewStars}
                  aria-label={`${review.overallRating} trên 5 sao`}
                >
                  {'★'.repeat(Math.max(1, Math.min(5, Math.round(review.overallRating))))}
                </span>
              </div>
              <blockquote className={styles.reviewQuote}>“{review.comment}”</blockquote>
              <footer className={styles.reviewFooter}>
                <strong>{review.buyerName}</strong>
                <span>
                  <Link to={`/nha-vuon/${review.artisan.slug}`}>{review.artisan.name}</Link> ·{' '}
                  {date(review.createdAt)}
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
  // Lứa đã thu hoạch dùng vòng rỗng, lứa còn đang chăm dùng chấm đặc.
  const harvested = /^Đã /u.test(phase);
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
      <div className={styles.batchMeta}>
        <StatusDot state={harvested ? 'none' : 'growing'}>{phase}</StatusDot>
        {(artisanName || name.cycle) && (
          <p>
            {artisanName && <span>{artisanName}</span>}
            {name.cycle && <span>{name.cycle}</span>}
          </p>
        )}
      </div>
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
