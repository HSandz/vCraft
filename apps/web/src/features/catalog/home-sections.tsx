import { Link } from 'react-router';
import type { ReactNode } from 'react';
import { BrandImage } from '../../components/brand-image';
import { LotStamp } from '../../components/design';
import { Icon } from '../../components/icons';
import { ActionLink, Empty, MoreLink, Photo, StatusDot } from '../../components/ui';
import { date, money, unitName, vnDay } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import { HomePriceSnapshot } from '../community/price-board';
import { TOUR_TYPE_LABELS } from '../tourism/api';
import { lotNameParts } from '../traceability/lot-name';
import { isLotOngoing, lotPhase } from '../traceability/lot-phase';
import type { Home, HomeExperienceSummary, Product } from './api';
import { ProductPhotoLink } from './product-photo-link';
import { categoriesInSeason } from './season';
import styles from './home.module.css';

function SectionHeading({
  id,
  title,
  to,
  more,
}: {
  id?: string;
  title: string;
  to: string;
  more: string;
}) {
  return (
    <div className={styles.sectionHeading}>
      <h2 id={id}>{title}</h2>
      <MoreLink to={to} className={styles.more}>
        {more}
      </MoreLink>
    </div>
  );
}

function flowerPrice(p: Product): ReactNode {
  if (p.retailOffer) {
    return (
      <>
        {p.retailOffer.isSample && 'Hộp mẫu '}
        <strong>{money(p.retailOffer.price)}</strong> /{' '}
        {unitName[p.retailOffer.unit] ?? p.retailOffer.unit}
      </>
    );
  }
  if (p.wholesaleEnabled === false) return 'Tạm hết hàng';
  return (
    <>
      Sỉ từ <strong>{money(p.referencePrice)}</strong> / {unitName[p.unit] ?? p.unit}
    </>
  );
}

function FlowerCard({
  product: p,
  lead = false,
  onQuickView,
}: {
  product: Product;
  lead?: boolean;
  onQuickView: (slug: string) => void;
}) {
  return (
    <article className={lead ? styles.flowerLead : styles.flower}>
      <ProductPhotoLink
        slug={p.slug}
        variantId={lead ? p.retailOffer?.id : undefined}
        aria-label={`Xem ${p.name}`}
        className={styles.flowerPhoto}
      >
        <Photo
          media={p.cover}
          alt={p.name}
          sizes={lead ? '(max-width: 767px) 150vw, 75vw' : '(max-width: 767px) 50vw, 25vw'}
        />
      </ProductPhotoLink>
      <div className={styles.flowerText}>
        <Link className={styles.garden} to={`/nha-vuon/${p.artisan.slug}`}>
          {p.artisan.name}
        </Link>
        <h3>
          <Link to={`/hoa/${p.slug}`}>{keepUnits(p.name)}</Link>
        </h3>
        <p>{flowerPrice(p)}</p>
      </div>
      <button
        className={styles.quickViewBtn}
        type="button"
        onClick={() => onQuickView(p.slug)}
        aria-label={`Xem nhanh ${p.name}`}
        title="Xem nhanh"
      >
        <Icon name="eye" />
      </button>
    </article>
  );
}

/** Một hoa mua lẻ được làm ảnh lớn, bốn hoa còn lại là thẻ nhỏ; hàng loại hoa dẫn vào danh mục đã lọc. */
export function HomeFlowers({
  home,
  flowers,
  onQuickView,
}: {
  home: Home;
  flowers: Product[];
  onQuickView: (slug: string) => void;
}) {
  const { month, inSeason } = home.seasonal;
  const lead =
    flowers.find((p) => p.cover && p.retailOffer && !p.retailOffer.isSample) ?? flowers[0];
  const others = flowers.filter((p) => p !== lead).slice(0, 4);
  const types = categoriesInSeason(home.seasonCalendar, month);
  return (
    <section id="hoa-theo-mua" className={`${styles.wrap} ${styles.section}`}>
      <SectionHeading
        title={inSeason ? `Sắc hoa tháng ${month}` : 'Hoa từ các nhà vườn'}
        to="/hoa"
        more="Xem tất cả hoa"
      />
      {types.length > 0 && (
        <nav className={styles.types} aria-label={`Loại hoa có trong tháng ${month}`}>
          {types.map((type) => (
            <Link
              key={type.slug}
              to={`/hoa?phan-loai=${encodeURIComponent(type.slug)}&thang=${month}`}
            >
              {type.name}
            </Link>
          ))}
        </nav>
      )}
      {lead ? (
        <div className={styles.flowerLayout}>
          <FlowerCard product={lead} lead onQuickView={onQuickView} />
          {others.map((p) => (
            <FlowerCard key={p.id} product={p} onQuickView={onQuickView} />
          ))}
        </div>
      ) : (
        <Empty title="Những lứa hoa đang được chuẩn bị">
          Hãy quay lại để xem hoa mới từ các nhà vườn.
        </Empty>
      )}
    </section>
  );
}

/** Tối đa bốn mốc trải đều từ đầu đến cuối lứa, bỏ mốc trùng ảnh lớn. */
function pickMilestones(batch: Home['batches'][number]) {
  const all = batch.milestones.filter((m) => m.cover.id !== batch.cover?.id);
  if (all.length <= 4) return all;
  return [0, 1, 2, 3].map((i) => all[Math.round((i * (all.length - 1)) / 3)]!);
}

/** Lứa còn đang chăm được kể trước; lứa quá ngày dự kiến chỉ đứng đầu khi không còn lứa nào khác. */
export function HomeJournal({ batches }: { batches: Home['batches'] }) {
  const batch = batches.find((b) => isLotOngoing(b)) ?? batches[0];
  if (!batch) {
    return (
      <section id="theo-mot-lua-hoa" className={`${styles.wrap} ${styles.section}`}>
        <SectionHeading title="Theo một lứa hoa" to="/tra-cuu" more="Tra cứu mã lô" />
        <Empty title="Chưa có lô công khai">
          Nhà vườn sẽ chia sẻ nhật ký khi lứa hoa sẵn sàng.
        </Empty>
      </section>
    );
  }
  const name = lotNameParts(batch.name);
  const phase = lotPhase(batch);
  const milestones = pickMilestones(batch);
  const more = batches.filter((b) => b !== batch).slice(0, 2);
  return (
    <section id="theo-mot-lua-hoa" className={styles.journal} data-theme="dark">
      <div className={styles.wrap}>
        <article className={styles.lot}>
          <Link to={`/lo/${batch.code}`} className={styles.lotPhoto} aria-label={name.title}>
            <Photo
              media={batch.cover}
              alt={batch.productName}
              sizes="(max-width: 767px) 100vw, 60vw"
            />
            <span className={styles.lotStamp}>
              <LotStamp code={batch.code} startDate={batch.startDate} size="sm" />
            </span>
          </Link>
          <div className={styles.lotText}>
            <h2>Theo một lứa hoa</h2>
            <p>
              Mỗi bó hoa mang mã của lứa đã cắt ra nó. Quét tem là thấy người trồng đã làm gì, vào
              ngày nào.
            </p>
            <h3>{name.title}</h3>
            <StatusDot state={/^Đã /u.test(phase) ? 'none' : 'growing'}>{phase}</StatusDot>
            {batch.artisan && (
              <Link className={styles.lotFarm} to={`/nha-vuon/${batch.artisan.slug}`}>
                {batch.artisan.name}
              </Link>
            )}
            <div className={styles.buttons}>
              <ActionLink to={`/lo/${batch.code}`}>Đọc nhật ký lứa này</ActionLink>
              <ActionLink to="/tra-cuu" tone="secondary">
                Tra cứu mã lô
              </ActionLink>
            </div>
          </div>
        </article>
        {milestones.length > 1 && (
          <ol
            className={styles.milestones}
            style={{ '--count': milestones.length } as React.CSSProperties}
          >
            {milestones.map((m) => (
              <li key={m.id}>
                <Photo media={m.cover} alt={m.stage} sizes="(max-width: 767px) 60vw, 25vw" />
                <time dateTime={m.doneOn}>{date(m.doneOn)}</time>
                <span>{m.stage}</span>
              </li>
            ))}
          </ol>
        )}
        {more.length > 0 && (
          <p className={styles.otherLots}>
            <span>Nhật ký khác</span>
            {more.map((b) => (
              <Link key={b.code} to={`/lo/${b.code}`}>
                {lotNameParts(b.name).title} <Icon name="arrowRight" />
              </Link>
            ))}
          </p>
        )}
      </div>
    </section>
  );
}

/** Lời kể của chủ vườn mở đầu bằng một câu trong ngoặc kép; tách câu đó làm lời trích. */
function splitStory(story = '') {
  const match = /^\s*[“"]([^”"]+)[”"]\s*/u.exec(story);
  return { quote: match?.[1] ?? null, body: story.slice(match?.[0].length ?? 0).trim() };
}

const farmFacts = (a: Pick<Home['artisans'][number], 'generations' | 'mainCategory'>) =>
  [a.mainCategory?.name, a.generations && `${a.generations} đời làm hoa`]
    .filter(Boolean)
    .join(', ');

export function HomeGrowers({ home }: { home: Home }) {
  const lead = home.artisans.find((a) => a.slug === home.featuredArtisan?.slug) ?? home.artisans[0];
  if (!lead) return null;
  const story = splitStory(lead.story);
  return (
    <section className={`${styles.wrap} ${styles.section}`}>
      <SectionHeading
        title="Người trồng hoa"
        to="/nha-vuon"
        more={`Xem ${home.stats.artisans} nhà vườn`}
      />
      <div className={styles.growers}>
        <article className={styles.growerLead}>
          <Link to={`/nha-vuon/${lead.slug}`} className={styles.growerPhoto} aria-label={lead.name}>
            <Photo
              media={home.featuredArtisan?.avatar ?? lead.cover}
              alt={lead.name}
              sizes="(max-width: 767px) 100vw, 45vw"
            />
          </Link>
          <div>
            {story.quote && <blockquote>“{story.quote}”</blockquote>}
            <h3>
              <Link to={`/nha-vuon/${lead.slug}`}>{lead.name}</Link>
            </h3>
            <p className={styles.facts}>{farmFacts(lead)}</p>
            {story.body && <p className={styles.story}>{story.body}</p>}
          </div>
        </article>
        <ul className={styles.growerList}>
          {home.artisans
            .filter((a) => a !== lead)
            .slice(0, 3)
            .map((a) => (
              <li key={a.slug}>
                <Link to={`/nha-vuon/${a.slug}`}>
                  <Photo media={a.cover} alt="" sizes="(max-width: 767px) 112px, 180px" />
                  <span>
                    <strong>{a.name}</strong>
                    <small>{farmFacts(a)}</small>
                  </span>
                </Link>
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}

function ExperienceFacts({ exp }: { exp: HomeExperienceSummary }) {
  return (
    <dl className={styles.expFacts}>
      <div>
        <dt>Thời lượng</dt>
        <dd>{exp.durationMinutes} phút</dd>
      </div>
      <div>
        <dt>Chi phí</dt>
        <dd>{money(Number(exp.pricePerGuestVnd))} / người</dd>
      </div>
      <div>
        <dt>Khung gần nhất</dt>
        <dd>
          {exp.nextSlot
            ? `${exp.nextSlot.startTime} ngày ${date(exp.nextSlot.visitDate).slice(0, 5)}, còn ${exp.nextSlot.spotsLeft} chỗ`
            : 'Xem lịch đặt chỗ'}
        </dd>
      </div>
    </dl>
  );
}

export function HomeExperiences({ experiences }: { experiences: HomeExperienceSummary[] }) {
  return (
    <section className={`${styles.wrap} ${styles.section} ${styles.ruled}`}>
      <SectionHeading
        id="trai-nghiem"
        title="Ghé thăm nhà vườn"
        to="/trai-nghiem"
        more="Xem tất cả trải nghiệm"
      />
      {experiences.length ? (
        <div className={styles.experiences}>
          {experiences.map((exp, i) => (
            <article key={exp.slug} className={i ? styles.expRow : styles.expLead}>
              <Link
                to={`/trai-nghiem/${exp.slug}`}
                className={styles.expPhoto}
                aria-label={exp.title}
              >
                <Photo
                  media={exp.cover}
                  alt={exp.title}
                  sizes={i ? '(max-width: 767px) 100vw, 22vw' : '(max-width: 767px) 100vw, 50vw'}
                />
              </Link>
              <div className={styles.expBody}>
                <p className={styles.facts}>
                  {TOUR_TYPE_LABELS[exp.type]}, {exp.farmName}
                </p>
                <h3>
                  <Link to={`/trai-nghiem/${exp.slug}`}>{exp.title}</Link>
                </h3>
                <ExperienceFacts exp={exp} />
                <ActionLink
                  to={`/trai-nghiem/${exp.slug}`}
                  tone={i ? 'secondary' : 'primary'}
                  className={styles.expAction}
                >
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

export function HomeTrade({ home, canQuote }: { home: Home; canQuote: boolean }) {
  const reviews = (home.reviews ?? []).slice(0, 3);
  return (
    <section className={styles.tradeBand}>
      <div className={`${styles.wrap} ${reviews.length ? styles.trade : ''}`.trim()}>
        {reviews.length > 0 && (
          <div>
            <h2>Khách kể lại</h2>
            <ul className={styles.reviews}>
              {reviews.map((r) => (
                <li key={r.id}>
                  <blockquote>{r.comment}</blockquote>
                  <p>
                    <span className={styles.rating}>
                      <Icon name="star" />
                      <span className={styles.srOnly}>Chấm </span>
                      {r.overallRating}/5
                    </span>
                    {r.buyerName}, về{' '}
                    <Link to={`/nha-vuon/${r.artisan.slug}`}>{r.artisan.name}</Link>
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
        <aside className={styles.wholesale} data-theme="dark" aria-labelledby="mua-si">
          <BrandImage name="village-kraft" alt="" sizes="(max-width: 1040px) 100vw, 42vw" />
          <div>
            <h2 id="mua-si">Mua sỉ cho cửa hàng, sự kiện</h2>
            <p>
              Gửi một yêu cầu, nhiều nhà vườn cùng chào giá. Đơn lớn có thể chia cho vài vườn cùng
              làm.
            </p>
            <HomePriceSnapshot />
            <div className={styles.buttons}>
              {canQuote && <ActionLink to="/yeu-cau-bao-gia/tao">Gửi yêu cầu báo giá</ActionLink>}
              <ActionLink to="/gia-hoa" tone={canQuote ? 'secondary' : 'primary'}>
                Xem bảng giá sỉ
              </ActionLink>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

const NEWS_FRESH_DAYS = 14;

/** Tin mới nhất còn trong hai tuần; giá vật tư và lịch cúp điện nước dành cho người trồng nên không đưa lên đây. */
function visitorNews(news: Home['news'], now = new Date()) {
  const oldest = vnDay(new Date(now.getTime() - NEWS_FRESH_DAYS * 86_400_000));
  return news.find(
    (n) =>
      n.publishedAt &&
      vnDay(n.publishedAt) >= oldest &&
      !['gia-vat-tu', 'lich-cup-dien-nuoc'].includes(n.category),
  );
}

export function HomeVisit({ home }: { home: Home }) {
  const openFarms = home.fieldStatus.openFarms ?? 0;
  const news = visitorNews(home.news);
  return (
    <section className={styles.village} data-theme="dark">
      <BrandImage name="village-lane" alt="" sizes="(max-width: 767px) 160vw, 100vw" />
      <div className={styles.wrap}>
        <h2>Hẹn bạn ở Tây Tựu</h2>
        <p>
          Làng giữ nghề hoa gần một thế kỷ bên sông Nhuệ, ở phía tây Hà Nội.{' '}
          {openFarms > 0 ? (
            <Link to="/ban-do?dang-mo=1">{openFarms} vườn đang mở cửa.</Link>
          ) : (
            'Các vườn đang ngoài giờ đón khách, bản đồ có giờ mở của từng nhà.'
          )}
        </p>
        <div className={styles.buttons}>
          <ActionLink to="/ban-do">Mở bản đồ làng hoa</ActionLink>
          <ActionLink to="/lang-hoa" tone="secondary">
            Đọc chuyện làng
          </ActionLink>
        </div>
        <p className={styles.newsLine}>
          {news ? (
            <Link to={`/tin-tuc/${news.slug}`}>
              Tin làng: {news.title} <Icon name="arrowRight" />
            </Link>
          ) : (
            <Link to="/tin-tuc">
              Đọc tin làng <Icon name="arrowRight" />
            </Link>
          )}
        </p>
      </div>
    </section>
  );
}
