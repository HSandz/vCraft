import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome, type Home, type HomeFeaturedArtisan, type Product } from './api';
import { useSession } from '../auth/api';
import { getArtisan } from '../artisans/api';
import { getPins } from '../village-map/api';
import { listNews } from '../community/api';
import { HomePriceSnapshot } from '../community/price-board';
import { leadStory } from '../community/news-format';
import { CategoryTag, NewsDate } from '../community/news-parts';
import { getTrace } from '../traceability/api';
import { lotPhase } from '../traceability/lot-phase';
import { ActionLink, Empty, ErrorState, Photo, VisitBadge } from '../../components/ui';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { classifySeasons } from './season';
import { Icon } from '../../components/icons';
import { LotStamp } from '../../components/design';
import { FlowerRule, SeasonWheel, seasonKeyForMonth } from '../../components/ornament';
import { money, unitName } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import { lotNameParts } from '../traceability/lot-name';
import { useHeroHeader } from '../../lib/header-mode';
import styles from './home.module.css';

function currentVnMonth() {
  return new Date(Date.now() + 7 * 3600_000).getUTCMonth() + 1;
}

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
          alt="Những luống cúc dưới dãy đèn ở Tây Tựu"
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
            <ActionLink to="/hoa">Khám phá hoa Tây Tựu</ActionLink>
            <Link to="/ban-do">Ghé thăm nhà vườn</Link>
          </div>
        </div>
        <div className={styles.scrollCue}>
          <a href="#tuan-nay">
            Cuộn xuống
            <Icon name="scrollDown" />
          </a>
        </div>
      </section>
      <div id="tuan-nay" />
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
  const [featured, ...flowers] = home.seasonal.products;
  const role = useSession().data?.user?.role;
  const canQuote = !role || role === 'buyer';
  return (
    <>
      <SeasonCalendar home={home} />
      <section className={`${styles.wrap} ${styles.section}`}>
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
            <div className={styles.featured}>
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
              <FlowerInfo product={featured} />
            </div>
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
                  <FlowerInfo product={p} />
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
      {home.featuredArtisan ? (
        <GardenerCard artisan={home.featuredArtisan} />
      ) : (
        home.artisans[0] && <FeaturedGardener slugs={home.artisans.map((a) => a.slug)} />
      )}
      <div className={styles.wrap}>
        <FlowerRule />
      </div>
      <section id="theo-mot-lua-hoa" className={`${styles.wrap} ${styles.section}`}>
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
      <section className={styles.market} data-theme="dark">
        <BrandImage
          name="night-market"
          mobile="night-market-tall"
          alt="Những bó hoa ở chợ đêm"
          className={styles.marketPhoto}
        />
        <div className={styles.marketCopy}>
          <h2>Hẹn bạn giữa mùa hoa.</h2>
          <p>Xem giờ đón khách trước khi đi. Xin phép chủ vườn trước khi chụp ảnh và hái hoa.</p>
          <ActionLink to="/ban-do">Mở bản đồ làng hoa</ActionLink>
        </div>
      </section>
      <section className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.sectionHeading}>
          <h2>Chuyện làng hoa</h2>
          <Link to="/tin-tuc">Đọc tất cả tin</Link>
        </div>
        <HomeNews />
        <HomePriceSnapshot />
      </section>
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
function FlowerInfo({ product: p }: { product: Product }) {
  return (
    <div className={styles.flowerInfo}>
      <h3>
        <Link to={`/hoa/${p.slug}`}>{keepUnits(p.name)}</Link>
      </h3>
      <Link to={`/nha-vuon/${p.artisan.slug}`}>{p.artisan.name}</Link>
      <p className={styles.cardPrice}>
        {money(p.referencePrice)} / {unitName[p.unit] ?? p.unit}
      </p>
    </div>
  );
}
/**
 * "Người giữ mùa hoa": ưu tiên vườn đang mở cửa đón khách lúc này, rồi vườn có lịch nhưng đang đóng;
 * không chọn vườn tạm ngưng hay không đón khách. Trạng thái lấy từ cùng API ghim bản đồ.
 */
function FeaturedGardener({ slugs }: { slugs: string[] }) {
  const pins = useQuery({
    queryKey: ['pins', ''],
    queryFn: ({ signal }) => getPins('', signal),
    staleTime: 60_000,
  });
  if (pins.isPending)
    return (
      <div className={`${styles.wrap} ${styles.loading}`} role="status">
        Đang mở câu chuyện nhà vườn…
      </div>
    );
  const state = (slug: string) => pins.data?.items.find((pin) => pin.slug === slug)?.visit.state;
  const pick =
    slugs.find((slug) => state(slug) === 'open') ??
    slugs.find((slug) => state(slug) === 'closed') ??
    slugs[0]!;
  return <Gardener slug={pick} />;
}
function Gardener({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ['artisan', slug],
    queryFn: ({ signal }) => getArtisan(slug, signal),
  });
  if (query.isPending)
    return (
      <div className={`${styles.wrap} ${styles.loading}`} role="status">
        Đang mở câu chuyện nhà vườn…
      </div>
    );
  if (query.isError)
    return (
      <div className={styles.wrap}>
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      </div>
    );
  return <GardenerCard artisan={query.data} />;
}
function GardenerCard({ artisan: a }: { artisan: HomeFeaturedArtisan }) {
  const paragraphs = a.story.split(/\n\s*\n/);
  const quote = paragraphs[0]?.startsWith('“') ? paragraphs.shift() : null;
  return (
    <section className={`${styles.wrap} ${styles.gardener}`}>
      <div className={styles.hands}>
        <Photo media={a.avatar} alt={`Đôi tay của ${a.name}`} large ratio="1/1" />
      </div>
      <div>
        <h2>Người giữ mùa hoa</h2>
        {quote && <blockquote>{quote}</blockquote>}
        <p>{paragraphs[0]}</p>
        <h3>
          <Link to={`/nha-vuon/${a.slug}`}>{a.name}</Link>
        </h3>
        {a.generations && <p>{a.generations} thế hệ giữ nghề</p>}
        <VisitBadge visit={a.visit.status} />
        {a.mainCategory && <p>Hoa chính: {a.mainCategory.name}</p>}
        <Link to={`/nha-vuon/${a.slug}`}>Nghe chuyện của vườn</Link>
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

/**
 * "Chuyện làng hoa": một bài kể chuyện nổi bật kèm ba tin gọn, mỗi tin có ảnh nhỏ, thẻ chuyên mục và
 * ngày. Lấy từ `GET /api/news` (cùng danh sách với trang tin) để có ảnh và phần trích.
 */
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
              large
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
