import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome, type Home, type Product } from './api';
import { getArtisan } from '../artisans/api';
import { getNewsDetail } from '../community/api';
import { getTrace } from '../traceability/api';
import { ActionLink, Empty, ErrorState, Photo } from '../../components/ui';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { LotStamp, PriceTag, StatusDot } from '../../components/design';
import { date, unitName } from '../../lib/format';
import displayFont from '../../assets/fonts/Fraunces-Soft.woff2?url';
import styles from './home.module.css';

export function HomePage() {
  const query = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  useEffect(() => {
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'font';
    preload.type = 'font/woff2';
    preload.href = displayFont;
    preload.crossOrigin = 'anonymous';
    document.head.append(preload);
    return () => preload.remove();
  }, []);
  return (
    <>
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
        <p className={styles.disclaimer}>Ảnh minh họa AI</p>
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
  return (
    <>
      <section className={`${styles.wrap} ${styles.season}`} aria-labelledby="field-title">
        <div className={styles.fieldIntro}>
          <h2 id="field-title">Tuần này ở Tây Tựu</h2>
          <p>Mỗi lứa một nhịp lớn. Xem mùa hoa rồi hẹn một buổi ghé vườn.</p>
        </div>
        <div className={styles.fieldStatus}>
          <p>
            <StatusDot state="growing">
              {field.growing ? (
                <>
                  <strong>{field.growing}</strong> lứa đang lớn
                </>
              ) : (
                'Chưa có lứa đang lớn'
              )}
            </StatusDot>
          </p>
          <p>
            <StatusDot state="open">
              {field.harvestSoon ? (
                <>
                  <strong>{field.harvestSoon}</strong> lứa sắp thu hoạch
                </>
              ) : (
                'Chưa có lứa sắp thu hoạch'
              )}
            </StatusDot>
          </p>
          <p>
            <StatusDot state="closed">
              {field.harvested ? (
                <>
                  <strong>{field.harvested}</strong> lứa vừa thu hoạch
                </>
              ) : (
                'Chưa có lứa vừa thu hoạch'
              )}
            </StatusDot>
          </p>
        </div>
        <nav className={styles.categories} aria-label="Khám phá theo loại hoa">
          {home.categories.map((c) => (
            <Link to={`/hoa?phan-loai=${c.slug}`} key={c.slug}>
              {c.name}
              <small>{c.productCount}</small>
            </Link>
          ))}
        </nav>
        <SeasonCalendar calendar={home.seasonCalendar} month={home.seasonal.month} />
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
        {home.news.length ? (
          <div className={styles.news}>
            {home.news.map((post, i) => (
              <article key={post.slug}>
                {i === 0 && <NewsPhoto slug={post.slug} title={post.title} />}
                <time>{date(post.publishedAt)}</time>
                <h3>
                  <Link to={`/tin-tuc/${post.slug}`}>{post.title}</Link>
                </h3>
              </article>
            ))}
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
      <PriceTag price={p.referencePrice} unit={unitName[p.unit] ?? p.unit} />
    </div>
  );
}
export function SeasonCalendar({
  calendar,
  month,
}: {
  calendar: Home['seasonCalendar'];
  month: number;
}) {
  return (
    <div className={styles.calendarFrame}>
      <div
        className={styles.calendarScroll}
        tabIndex={0}
        role="region"
        aria-label="Lịch mùa hoa, cuộn ngang để xem đủ 12 tháng"
      >
        <table className={styles.calendar}>
          <caption>
            Lịch mùa hoa <span>Chọn loại hoa để xem các lứa đang có tại vườn.</span>
          </caption>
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
            {calendar.map((c) => (
              <tr key={c.slug}>
                <th scope="row">
                  <Link to={`/hoa?phan-loai=${c.slug}`}>{c.name}</Link>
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
                      <span aria-label="Ngoài mùa" className={styles.offSeason}>
                        —
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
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
        <Photo media={a.avatar} alt={`Đôi tay của ${a.name}`} large ratio="4/5" />
      </div>
      <div>
        <h2>Người giữ mùa hoa</h2>
        {quote && <blockquote>{quote}</blockquote>}
        <p>{paragraphs[0]}</p>
        <h3>
          <Link to={`/nha-vuon/${a.slug}`}>{a.name}</Link>
        </h3>
        {a.generations && <p>{a.generations} thế hệ giữ nghề</p>}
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
  return (
    <article>
      <Link
        to={`/lo/${batch.code}`}
        className={styles.batchPhoto}
        aria-label={`Theo lứa ${batch.name}`}
      >
        <Photo media={batch.cover} alt={batch.productName} />
        <div className={styles.batchStamp}>
          <LotStamp
            code={batch.code}
            startDate={query.data?.startDate}
            artisan={query.data?.artisan.name}
          />
        </div>
      </Link>
      <h3>
        <Link to={`/lo/${batch.code}`}>{batch.name}</Link>
      </h3>
      <p>
        {batch.status === 'closed'
          ? 'Đã đóng lô, nhật ký được lưu giữ'
          : 'Đã công bố, theo dõi nhật ký tại vườn'}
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
      <Photo media={query.data?.images[0]} alt={title} />
    </Link>
  );
}
