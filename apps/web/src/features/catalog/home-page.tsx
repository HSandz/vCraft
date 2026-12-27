import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome, type Home, type HomeExperienceSummary, type Product } from './api';
import { useSession } from '../auth/api';
import { HomePriceSnapshot } from '../community/price-board';
import { TOUR_TYPE_LABELS } from '../tourism/api';
import { getTrace } from '../traceability/api';
import { lotPhase } from '../traceability/lot-phase';
import { ProductQuickView } from './quick-view';
import { ProductPhotoLink } from './product-photo-link';
import { ActionLink, Empty, ErrorState, Photo, StatusDot, MoreLink } from '../../components/ui';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { bloomsFirst, classifySeasons } from './season';
import { Icon } from '../../components/icons';
import { LotStamp } from '../../components/design';
import { SeasonWheel, seasonKeyForMonth } from '../../components/ornament';
import { date, money, unitName } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import { lotNameParts } from '../traceability/lot-name';
import { useHeroHeader } from '../../lib/header-mode';
import { DAY_TIMELINE } from '../village/moments';
import styles from './home.module.css';

function currentVnMonth() {
  return new Date(Date.now() + 7 * 3600_000).getUTCMonth() + 1;
}

const shortScenes = ['Lên đèn', 'Chợ đêm', 'Cắt hoa', 'Đóng bó'];

export function HomePage() {
  useHeroHeader();
  const [scene, setScene] = useState(0);
  const animateSceneRef = useRef(false);
  const query = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  const month = query.data?.seasonal.month ?? currentVnMonth();
  const season = seasonKeyForMonth(month);
  const views = [
    { image: `hero-season-${season}`, time: '18:30', title: 'Lên đèn trên ruộng cúc' },
    ...DAY_TIMELINE.slice(0, 3),
  ] as const;
  const view = views[scene]!;
  const flowers = bloomsFirst(query.data?.seasonal.products ?? []);
  const spotlight = flowers.find((p) => p.cover && p.retailOffer && !p.retailOffer.isSample);
  const selection = flowers.filter((p) => p !== spotlight).slice(0, 3);
  return (
    <>
      <title>Hoa Tây Tựu · vBloom</title>
      <section className={styles.hero} data-theme="dark">
        <BrandImage
          name={view.image}
          mobile={`${view.image}-tall`}
          priority
          alt={view.title.endsWith('Tây Tựu') ? view.title : `${view.title} ở Tây Tựu`}
          className={styles.heroPhoto}
          onLoad={(event) => {
            const img = event.currentTarget;
            const shouldAnimate =
              Boolean(img.dataset.ready) &&
              animateSceneRef.current &&
              document.documentElement.dataset.input !== 'keyboard' &&
              !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            for (const animation of img.getAnimations()) animation.cancel();
            // Giữ ảnh cũ tới khi ảnh người xem chọn đã tải xong; bàn phím và giảm chuyển động đổi tức thì.
            if (shouldAnimate) {
              img.animate([{ opacity: 0.55 }, { opacity: 1 }], {
                duration: 420,
                easing: 'cubic-bezier(.22, 1, .36, 1)',
              });
            }
            animateSceneRef.current = false;
            img.dataset.ready = 'true';
          }}
        />
        <div className={styles.heroBody}>
          <div className={styles.heroCopy}>
            <Link className={styles.locality} to="/ban-do">
              Tây Tựu, Hà Nội<span aria-hidden="true"> / </span> Tháng {month}
            </Link>
            <h1>
              Đêm thắp đèn.
              <br />
              <em>Ngày nở hoa.</em>
            </h1>
            <p>
              Chọn hoa từ nhà vườn, <a href="#theo-mot-lua-hoa">theo một lứa đang lớn</a> hoặc hẹn
              ngày ghé thăm Tây Tựu.
            </p>
            <div className={styles.actions}>
              <ActionLink to="/hoa">
                Khám phá hoa <Icon name="arrowRight" />
              </ActionLink>
              <Link to="/trai-nghiem">
                Đặt trải nghiệm <Icon name="external" />
              </Link>
            </div>
          </div>
          {spotlight?.retailOffer && (
            <ProductPhotoLink
              slug={spotlight.slug}
              variantId={spotlight.retailOffer.id}
              className={styles.spotlight}
            >
              <Photo media={spotlight.cover} alt="" sizes="108px" />
              <span>
                <small>
                  {query.data?.seasonal.inSeason ? 'Đang mùa' : 'Từ vườn'} ·{' '}
                  {spotlight.artisan.name}
                </small>
                <strong>{keepUnits(spotlight.name)}</strong>
                <span>
                  {money(spotlight.retailOffer.price)} /{' '}
                  {unitName[spotlight.retailOffer.unit] ?? spotlight.retailOffer.unit}
                </span>
              </span>
              <Icon name="external" />
            </ProductPhotoLink>
          )}
        </div>
        <div className={styles.sceneBar}>
          <div className={styles.views} role="group" aria-label="Xem cảnh làng hoa theo giờ">
            {views.map((item, i) => (
              <button
                type="button"
                key={item.image}
                onClick={(event) => {
                  if (i === scene) return;
                  animateSceneRef.current = event.detail > 0;
                  setScene(i);
                }}
                title={item.title}
                aria-pressed={i === scene}
              >
                <strong>{item.time}</strong> <span>{item.title}</span>
                <span>{shortScenes[i]}</span>
              </button>
            ))}
          </div>
          <a className={styles.scrollCue} href="#hoa-theo-mua" aria-label="Cuộn xuống">
            <Icon name="scrollDown" />
          </a>
        </div>
      </section>
      {query.isPending ? (
        <div className={styles.loading} role="status">
          Đang mở làng hoa…
        </div>
      ) : query.isError ? (
        <div className={styles.wrap}>
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        </div>
      ) : (
        <HomeContent home={query.data} flowers={selection.length ? selection : flowers} />
      )}
    </>
  );
}

function HomeContent({ home, flowers }: { home: Home; flowers: Product[] }) {
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const role = useSession().data?.user?.role;
  const canQuote = !role || role === 'member';
  const [batch, ...more] = home.batches;
  return (
    <>
      <section id="hoa-theo-mua" className={`${styles.wrap} ${styles.firstSection}`}>
        <div className={styles.sectionHeading}>
          <h2>
            {home.seasonal.inSeason
              ? `Sắc hoa tháng ${home.seasonal.month}`
              : 'Hoa từ các nhà vườn'}
          </h2>
          <MoreLink to="/hoa">Xem tất cả hoa</MoreLink>
        </div>
        {flowers.length ? (
          <div className={styles.flowerLayout}>
            {flowers.map((p) => (
              <article key={p.id}>
                <ProductPhotoLink
                  slug={p.slug}
                  aria-label={`Xem ${p.name}`}
                  className={styles.flowerPhoto}
                >
                  <Photo media={p.cover} alt={p.name} sizes="(max-width: 767px) 112px, 35vw" />
                </ProductPhotoLink>
                <div>
                  <Link className={styles.garden} to={`/nha-vuon/${p.artisan.slug}`}>
                    {p.artisan.name}
                  </Link>
                  <h3>
                    <Link to={`/hoa/${p.slug}`}>{keepUnits(p.name)}</Link>
                  </h3>
                  <p>
                    {p.retailOffer ? (
                      <>
                        {p.retailOffer.isSample && 'Hộp mẫu · '}
                        {money(p.retailOffer.price)} /{' '}
                        {unitName[p.retailOffer.unit] ?? p.retailOffer.unit}
                      </>
                    ) : p.wholesaleEnabled !== false ? (
                      <>
                        Giá sỉ tham khảo {money(p.referencePrice)} / {unitName[p.unit] ?? p.unit}
                      </>
                    ) : (
                      'Tạm hết hàng'
                    )}
                  </p>
                </div>
                <button
                  className={styles.quickViewBtn}
                  type="button"
                  onClick={() => setQuickViewSlug(p.slug)}
                  aria-label={`Xem nhanh ${p.name}`}
                  title="Xem nhanh"
                >
                  <Icon name="eye" />
                </button>
              </article>
            ))}
          </div>
        ) : (
          <Empty title="Những lứa hoa đang được chuẩn bị">
            Hãy quay lại để xem hoa mới từ các nhà vườn.
          </Empty>
        )}
        <div className={styles.marketLinks}>
          <Link to="/hoa?kenh=retail">
            Mua lẻ theo quy cách <Icon name="arrowRight" />
          </Link>
          <Link to="/gia-hoa">
            Bảng giá sỉ <Icon name="arrowRight" />
          </Link>
          {canQuote && (
            <Link to="/yeu-cau-bao-gia/tao">
              Gửi yêu cầu báo giá <Icon name="arrowRight" />
            </Link>
          )}
        </div>
      </section>
      <section id="theo-mot-lua-hoa" className={styles.journal}>
        <div className={`${styles.wrap} ${styles.journalLayout}`}>
          <div>
            <h2>Theo một lứa hoa</h2>
            <p>Mở tem để xem những ngày người trồng đã ghi lại.</p>
            <MoreLink to="/tra-cuu">Tra cứu mã lô</MoreLink>
          </div>
          {batch ? (
            <HomeBatch batch={batch} />
          ) : (
            <Empty title="Chưa có lô công khai">
              Nhà vườn sẽ chia sẻ nhật ký khi lứa hoa sẵn sàng.
            </Empty>
          )}
          {more.length > 0 && (
            <div className={styles.relatedLots}>
              <h3>Nhật ký khác</h3>
              {more.slice(0, 2).map((b) => (
                <Link key={b.code} to={`/lo/${b.code}`}>
                  <span>
                    {lotNameParts(b.name).title}
                    <small>{b.code}</small>
                  </span>
                  <Icon name="arrowRight" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
      <ExperiencesSection experiences={(home.experiences ?? []).slice(0, 3)} />
      <SeasonCalendar home={home} openFarms={home.fieldStatus.openFarms ?? 0} />
      <section id="tin-lang" className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.sectionHeading}>
          <h2>Tin làng</h2>
          <MoreLink to="/tin-tuc">Đọc tất cả tin</MoreLink>
        </div>
        <div className={styles.news}>
          {home.news.map((item) => (
            <Link key={item.slug} to={`/tin-tuc/${item.slug}`}>
              {item.publishedAt && (
                <time dateTime={item.publishedAt}>{date(item.publishedAt)}</time>
              )}
              <span>{item.title}</span>
              <Icon name="arrowRight" />
            </Link>
          ))}
          {!home.news.length && <p>Chưa có tin mới.</p>}
        </div>
        <HomePriceSnapshot />
      </section>
      <VillageLinks home={home} />
      <ProductQuickView slug={quickViewSlug} onClose={() => setQuickViewSlug(null)} />
    </>
  );
}

function VillageLinks({ home }: { home: Home }) {
  const keeper = home.featuredArtisan ?? home.artisans[0];
  return (
    <section className={styles.village}>
      <BrandImage name="village-lane" alt="" />
      <div className={styles.wrap}>
        <h2>Chuyện làng hoa</h2>
        <Link to="/lang-hoa">
          Gần một thế kỷ giữ nghề bên sông Nhuệ <Icon name="arrowRight" />
        </Link>
        {keeper && (
          <Link to={`/nha-vuon/${keeper.slug}`}>
            Gặp {keeper.name} <Icon name="arrowRight" />
          </Link>
        )}
        <Link to="/nha-vuon">
          Xem {home.stats.artisans} nhà vườn <Icon name="arrowRight" />
        </Link>
        <Link to="/ban-do">
          Bản đồ làng hoa <Icon name="arrowRight" />
        </Link>
      </div>
    </section>
  );
}

function SeasonCalendar({ home, openFarms }: { home: Home; openFarms: number }) {
  const [month, setMonth] = useState(home.seasonal.month);
  const field = home.fieldStatus;
  const groups = classifySeasons(home.seasonCalendar, home.categories, month);
  return (
    <section
      className={`${styles.wrap} ${styles.section} ${styles.season}`}
      aria-labelledby="field-title"
    >
      <div className={styles.seasonIntro}>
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
        <p className={styles.openNow}>
          {openFarms > 0 ? (
            <Link to="/ban-do?dang-mo=1">{openFarms} vườn đang mở cửa</Link>
          ) : (
            <Link to="/ban-do">Vườn đang ngoài giờ đón khách · xem giờ mở</Link>
          )}
        </p>
        <SeasonWheel
          entries={home.seasonCalendar}
          month={month}
          currentMonth={home.seasonal.month}
          onChange={setMonth}
        />
      </div>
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
                          <BrandImage name={still} alt="" sizes="(max-width: 767px) 60px, 100px" />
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

function ExperiencesSection({ experiences }: { experiences: HomeExperienceSummary[] }) {
  return (
    <section className={`${styles.wrap} ${styles.section}`}>
      <div className={styles.sectionHeading}>
        <div>
          <h2 id="trai-nghiem">Ghé thăm nhà vườn</h2>
        </div>
        <MoreLink to="/trai-nghiem">Xem tất cả trải nghiệm</MoreLink>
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
                    <dd className={styles.experienceSlotDd}>
                      {exp.nextSlot ? (
                        <>
                          <span>
                            {date(exp.nextSlot.visitDate)} · {exp.nextSlot.startTime}
                          </span>
                          <span className={styles.slotSpotsBadge}>
                            Còn {exp.nextSlot.spotsLeft} chỗ
                          </span>
                        </>
                      ) : (
                        'Xem lịch đặt chỗ'
                      )}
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
        <Photo media={batch.cover} alt={batch.productName} sizes="(max-width: 767px) 94vw, 38vw" />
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
