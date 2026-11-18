import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome, type Home, type Product } from './api';
import { getArtisan } from '../artisans/api';
import { getNewsDetail } from '../community/api';
import { getTrace } from '../traceability/api';
import { lotPhase } from '../traceability/lot-phase';
import { ActionLink, Empty, ErrorState, Photo, VisitBadge } from '../../components/ui';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { LotStamp, StatusDot } from '../../components/design';
import { date, money, unitName } from '../../lib/format';
import styles from './home.module.css';

export function HomePage() {
  const query = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  return (
    <>
      <title>Hoa Tây Tựu · vBloom</title>
      <section className={styles.hero} data-theme="dark">
        <BrandImage
          name="hero-lamps"
          mobile="hero-lamps-tall"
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
  const [featured, ...flowers] = home.seasonal.products;
  const field = home.fieldStatus;
  const [leadNews, ...otherNews] = home.news;
  return (
    <>
      <section className={`${styles.wrap} ${styles.season}`} aria-labelledby="field-title">
        <div className={styles.fieldIntro}>
          <h2 id="field-title">Tuần này ở Tây Tựu</h2>
          <p>Mỗi lứa một nhịp lớn. Xem mùa hoa rồi hẹn một buổi ghé vườn.</p>
        </div>
        <div className={styles.fieldStatus}>
          <p className={field.growing ? undefined : styles.fieldZero}>
            <StatusDot state={field.growing ? 'growing' : 'closed'}>
              <span className={styles.statText}>
                <strong>{field.growing}</strong> lứa đang lớn
              </span>
            </StatusDot>
          </p>
          <p className={field.harvestSoon ? undefined : styles.fieldZero}>
            <StatusDot state={field.harvestSoon ? 'open' : 'closed'}>
              <span className={styles.statText}>
                <strong>{field.harvestSoon}</strong> lứa sắp thu hoạch
              </span>
            </StatusDot>
          </p>
          <p className={field.harvested ? undefined : styles.fieldZero}>
            <StatusDot state="closed">
              <span className={styles.statText}>
                <strong>{field.harvested}</strong> lứa vừa thu hoạch
              </span>
            </StatusDot>
          </p>
        </div>
        <SeasonCalendar
          calendar={home.seasonCalendar}
          categories={home.categories}
          month={home.seasonal.month}
        />
      </section>
      <section className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>
              {home.seasonal.inSeason
                ? `Sắc hoa tháng ${home.seasonal.month}`
                : 'Hoa từ các nhà vườn'}
            </h2>
            <p>Giá tham khảo tại vườn. Gửi yêu cầu báo giá để trao đổi đơn sỉ.</p>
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
              >
                {hasBrandImage(`${featured.category?.slug}-still`) ? (
                  <BrandImage
                    name={`${featured.category?.slug}-still`}
                    alt={`Tĩnh vật ${featured.category?.name}`}
                    sizes="(max-width: 767px) 100vw, 45vw"
                  />
                ) : (
                  <Photo media={featured.cover} alt={featured.name} />
                )}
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
      {home.artisans[0] && <Gardener slug={home.artisans[0].slug} />}
      <section className={`${styles.wrap} ${styles.section}`}>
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
        {leadNews ? (
          <div className={styles.news}>
            <article key={leadNews.slug}>
              <NewsPhoto slug={leadNews.slug} title={leadNews.title} />
              <time>{date(leadNews.publishedAt)}</time>
              <h3>
                <Link to={`/tin-tuc/${leadNews.slug}`}>{leadNews.title}</Link>
              </h3>
            </article>
            {otherNews.length > 0 && (
              <div className={styles.newsList}>
                {otherNews.map((post) => (
                  <article key={post.slug}>
                    <time>{date(post.publishedAt)}</time>
                    <h3>
                      <Link to={`/tin-tuc/${post.slug}`}>{post.title}</Link>
                    </h3>
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : (
          <Empty title="Chưa có tin mới">Tin công khai của làng hoa sẽ xuất hiện tại đây.</Empty>
        )}
      </section>
    </>
  );
}
function FlowerInfo({ product: p }: { product: Product }) {
  return (
    <div className={styles.flowerInfo}>
      <h3>
        <Link to={`/hoa/${p.slug}`}>{p.name}</Link>
      </h3>
      <Link to={`/nha-vuon/${p.artisan.slug}`}>{p.artisan.name}</Link>
      <p className={styles.cardPrice}>
        {money(p.referencePrice)} / {unitName[p.unit] ?? p.unit}
      </p>
    </div>
  );
}
export function SeasonCalendar({
  calendar,
  month,
  categories = [],
}: {
  calendar: Home['seasonCalendar'];
  month: number;
  categories?: Home['categories'];
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const counts = new Map(categories.map((c) => [c.slug, c.productCount]));

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const currentCol = scroller.querySelector<HTMLElement>('th[aria-current="date"]');
    if (!currentCol) return;
    const firstCol = scroller.querySelector<HTMLElement>('thead th:first-child');
    const stickyWidth = firstCol?.offsetWidth ?? 0;
    const colLeft = currentCol.offsetLeft;
    const colRight = colLeft + currentCol.offsetWidth;
    if (
      colRight > scroller.scrollLeft + scroller.clientWidth ||
      colLeft < scroller.scrollLeft + stickyWidth
    ) {
      scroller.scrollLeft = Math.max(0, colRight - scroller.clientWidth + 16);
    }
  }, [month]);

  return (
    <div className={styles.calendarSection}>
      <div className={styles.calendarHeader}>
        <h3 id="season-calendar-title">Lịch mùa hoa</h3>
        <p>Chọn loại hoa để xem các lứa đang có tại vườn.</p>
      </div>
      <div className={styles.calendarFrame}>
        <div
          ref={scrollRef}
          className={styles.calendarScroll}
          tabIndex={0}
          role="region"
          aria-label="Lịch mùa hoa, cuộn ngang để xem đủ 12 tháng"
        >
          <table className={styles.calendar} aria-labelledby="season-calendar-title">
            <thead>
              <tr>
                <th scope="col">Loại hoa</th>
                {Array.from({ length: 12 }, (_, i) => (
                  <th scope="col" key={i} aria-current={i + 1 === month ? 'date' : undefined}>
                    <span className={styles.monthLabel}>Tháng </span>
                    {i + 1}
                    {i + 1 === month && <span className={styles.currentLabel}>Hiện tại</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calendar.map((c) => {
                const count = counts.get(c.slug);
                return (
                  <tr key={c.slug}>
                    <th scope="row">
                      <Link to={`/hoa?phan-loai=${c.slug}`}>
                        <span>{c.name}</span>
                        {count !== undefined && (
                          <small className={styles.categoryCount}> {count}</small>
                        )}
                      </Link>
                    </th>
                    {Array.from({ length: 12 }, (_, i) => (
                      <td key={i} data-current={i + 1 === month || undefined}>
                        {c.months.includes(i + 1) ? (
                          <Link
                            to={`/hoa?phan-loai=${c.slug}`}
                            aria-label={`${c.name} có hoa tháng ${i + 1}, xem loại hoa`}
                            className={styles.inSeason}
                          >
                            <span aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className={styles.monthLabel}>Ngoài mùa</span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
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
  const a = query.data;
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
        {a.gardenPhotos[1] && (
          <div className={styles.gardenerExtra}>
            <Photo media={a.gardenPhotos[1]} alt={a.gardenPhotos[1].alt ?? a.name} ratio="3/2" />
          </div>
        )}
        <Link to={`/nha-vuon/${a.slug}`}>Nghe chuyện của vườn</Link>
      </div>
    </section>
  );
}
function HomeBatch({ batch }: { batch: Home['batches'][number] }) {
  const query = useQuery({
    queryKey: ['trace', batch.code],
    queryFn: ({ signal }) => getTrace(batch.code, signal),
  });
  const trace = query.data;
  return (
    <article>
      <Link
        to={`/lo/${batch.code}`}
        className={styles.batchPhoto}
        aria-label={`Theo lứa ${batch.name}, ${batch.code}${trace ? ` ${date(trace.startDate)}` : ''}`}
      >
        <Photo media={batch.cover} alt={batch.productName} />
        <div className={styles.batchStamp}>
          <LotStamp code={batch.code} startDate={trace?.startDate} size="sm" />
        </div>
      </Link>
      <h3>
        <Link to={`/lo/${batch.code}`}>{batch.name}</Link>
      </h3>
      <p className={styles.batchMeta}>
        <span>{trace ? lotPhase(trace) : 'Đang xem nhật ký tại vườn'}</span>
        {trace && <span>{trace.artisan.name}</span>}
      </p>
    </article>
  );
}
function NewsPhoto({ slug, title }: { slug: string; title: string }) {
  const query = useQuery({
    queryKey: ['news', slug],
    queryFn: ({ signal }) => getNewsDetail(slug, signal),
  });
  return (
    <Link to={`/tin-tuc/${slug}`} aria-label={`Đọc ${title}`} className={styles.newsPhoto}>
      {query.isPending ? (
        <div className={styles.newsPhotoPending} aria-hidden="true" />
      ) : (
        <Photo media={query.data?.images[0]} alt={title} />
      )}
    </Link>
  );
}
