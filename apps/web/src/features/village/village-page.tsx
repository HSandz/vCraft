import { useState, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { date, vnDay } from '../../lib/format';
import { Carousel } from '../../components/carousel';
import { BrandImage } from '../../components/brand-image';
import { Icon } from '../../components/icons';
import { PaperTexture, SeasonWheel } from '../../components/ornament';
import { Timeline, type TimelineEntry } from '../../components/timeline';
import { ActionLink, Empty, ErrorState, Photo, MoreLink } from '../../components/ui';
import { useHeroHeader } from '../../lib/header-mode';
import { getHome } from '../catalog/api';
import { citationAnchorId, sourceAnchorId, sourceById } from './citations';
import {
  VILLAGE_FACTS,
  VILLAGE_SOURCES,
  VILLAGE_SPECIALTIES,
  VILLAGE_TIMELINE,
} from './village-content';
import { DAY_TIMELINE, VILLAGE_MOMENTS, journalHighlights } from './moments';
import styles from './village.module.css';

interface ReturnOrigin {
  sourceId: number;
  refId: string;
  sectionLabel: string;
}

function CitationRefs({
  refKey,
  ids,
  sectionLabel,
  onOpen,
}: {
  refKey: string;
  ids: number[];
  sectionLabel: string;
  onOpen: (origin: ReturnOrigin) => void;
}) {
  if (!ids.length) return null;
  return (
    <span className={styles.citeGroup}>
      {ids.map((id) => {
        const source = sourceById(id);
        const refId = citationAnchorId(refKey, id);
        const targetId = sourceAnchorId(id);
        const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
          event.preventDefault();
          onOpen({ sourceId: id, refId, sectionLabel });
        };
        return (
          <a
            key={id}
            id={refId}
            href={`#${targetId}`}
            className={styles.citeLink}
            aria-label={
              source
                ? `Xem nguồn ${id}: ${source.publisher} — ${source.label}`
                : `Xem nguồn trích dẫn ${id}`
            }
            onClick={handleClick}
          >
            <sup>{id}</sup>
          </a>
        );
      })}
    </span>
  );
}

export function VillagePage() {
  useHeroHeader();
  const home = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  const [params, setParams] = useSearchParams();
  const selectedMonth = Number(params.get('thang'));
  const [returnOrigin, setReturnOrigin] = useState<ReturnOrigin | null>(null);
  const currentMonth = home.data?.seasonal.month ?? Number(vnDay(new Date()).slice(5, 7));
  const activeMonth =
    Number.isInteger(selectedMonth) && selectedMonth > 0 && selectedMonth <= 12
      ? selectedMonth
      : currentMonth;
  const selectedFlowers =
    home.data?.seasonCalendar.filter((entry) => entry.months.includes(activeMonth)) ?? [];
  const moments = journalHighlights(home.data?.moments ?? []);

  const scrollAndFocus = (elementId: string) => {
    const el = document.getElementById(elementId);
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  };

  const openSource = (origin: ReturnOrigin) => {
    setReturnOrigin(origin);
    scrollAndFocus(sourceAnchorId(origin.sourceId));
  };

  const returnToPassage = (refId: string) => {
    setReturnOrigin(null);
    scrollAndFocus(refId);
  };

  const timelineItems: TimelineEntry[] = VILLAGE_TIMELINE.map((item) => ({
    key: item.key,
    date: item.date,
    title: item.title,
    active: item.active,
    description: (
      <p className={styles.timelineDesc}>
        {item.description}{' '}
        <CitationRefs
          refKey={`timeline-${item.key}`}
          ids={item.sourceIds}
          sectionLabel={`mốc ${item.date}`}
          onOpen={openSource}
        />
      </p>
    ),
  }));

  return (
    <>
      <title>Làng hoa Tây Tựu · vBloom</title>

      <section className={styles.hero} data-theme="dark">
        <BrandImage
          name="page-village"
          mobile="page-village-tall"
          priority
          alt="Cánh đồng hoa Tây Tựu trong sương sớm"
          className={styles.heroBg}
        />
        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <h1>Làng hoa Tây Tựu</h1>
          <blockquote className={styles.heroQuote}>
            “Từ bãi đất phù sa ven sông Nhuệ, nghề trồng hoa truyền qua nhiều thế hệ để mỗi rạng
            sáng Hà Nội lại đón những chuyến xe đầy sắc cúc, hồng, ly.”
          </blockquote>
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <nav className="mobileSections" aria-label="Mục làng hoa">
          <a href="#dau-an">Dấu ấn</a>
          <a href="#lich-hoa">Lịch hoa</a>
          <a href="#nhat-ky">Nhật ký</a>
        </nav>
        <div className={styles.infoGrid}>
          <div className={styles.storyIntro}>
            <h2>Một trong những vùng hoa chuyên canh lớn của Thủ đô</h2>
            <p>
              Nằm ở phía Tây Hà Nội, Tây Tựu hình thành nghề trồng hoa từ thập niên 1930{' '}
              <CitationRefs
                refKey="intro-1930"
                ids={[1]}
                sectionLabel="đoạn giới thiệu"
                onOpen={openSource}
              />{' '}
              và chuyển sang sản xuất hoa cắt cành quy mô lớn từ đầu những năm 1990{' '}
              <CitationRefs
                refKey="intro-1990"
                ids={[2]}
                sectionLabel="đoạn giới thiệu"
                onOpen={openSource}
              />
              . Năm 2017, làng được công nhận danh hiệu Làng nghề truyền thống Hà Nội{' '}
              <CitationRefs
                refKey="intro-2017"
                ids={[1]}
                sectionLabel="đoạn giới thiệu"
                onOpen={openSource}
              />
              .
            </p>
            <p>
              Vụ hoa lớn nhất diễn ra từ thu sang xuân phục vụ dịp Tết Nguyên đán, nổi bật với hình
              ảnh hàng vạn bóng đèn sưởi luống cúc về đêm và phiên chợ hoa họp từ khuya tới rạng
              sáng dọc trục chính của làng{' '}
              <CitationRefs
                refKey="intro-tet"
                ids={[4, 5, 6]}
                sectionLabel="đoạn giới thiệu"
                onOpen={openSource}
              />
              .
            </p>
          </div>

          <aside className={styles.factBox} aria-label="Thông tin nhanh về Tây Tựu">
            <h2>Hồ sơ làng hoa</h2>
            <dl className={styles.factList}>
              {VILLAGE_FACTS.map((fact) => (
                <div key={fact.key}>
                  <dt>{fact.label}</dt>
                  <dd>
                    {fact.value}
                    {fact.sourceIds && fact.sourceIds.length > 0 && (
                      <>
                        {' '}
                        <CitationRefs
                          refKey={`fact-${fact.key}`}
                          ids={fact.sourceIds}
                          sectionLabel={`mục ${fact.label}`}
                          onOpen={openSource}
                        />
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      </section>

      <PaperTexture variant="giay-do" as="section" className={styles.timelineBand}>
        <div className={styles.wrap}>
          <h2>Lịch sử hình thành làng nghề</h2>
          <Timeline
            items={timelineItems}
            orientation="horizontal"
            className={styles.villageTimeline}
            label="Các dấu mốc lịch sử làng hoa Tây Tựu"
          />
        </div>
      </PaperTexture>

      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.specialtyHeader}>
          <h2 id="dau-an">Bốn dấu ấn riêng của Tây Tựu</h2>
        </div>
        <div className={styles.specialtyList}>
          {VILLAGE_SPECIALTIES.map((item, idx) => (
            <article
              key={item.key}
              className={`${styles.specialtyCard} ${idx % 2 === 1 ? styles.specialtyReversed : ''}`}
            >
              <div className={styles.specialtyMedia}>
                <div className={styles.specialtyPhoto}>
                  <BrandImage
                    name={item.brandId}
                    alt={item.alt}
                    sizes="(max-width: 1023px) 92vw, 46vw"
                  />
                </div>
              </div>
              <div className={styles.specialtyCopy}>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
                {item.sourceIds.length > 0 ? (
                  <p className={styles.citation}>
                    <span>Nguồn:</span>{' '}
                    {item.sourceIds.map((id, sourceIdx) => {
                      const source = sourceById(id);
                      const refId = citationAnchorId(`specialty-${item.key}`, id);
                      const targetId = sourceAnchorId(id);
                      return (
                        <span key={id}>
                          {sourceIdx > 0 && <span aria-hidden="true">, </span>}
                          <a
                            id={refId}
                            href={`#${targetId}`}
                            className={styles.citationPublisher}
                            onClick={(event) => {
                              event.preventDefault();
                              openSource({
                                sourceId: id,
                                refId,
                                sectionLabel: `mục ${item.title}`,
                              });
                            }}
                          >
                            {source?.publisher ?? `Nguồn ${id}`}
                            <sup aria-hidden="true">{id}</sup>
                          </a>
                        </span>
                      );
                    })}
                  </p>
                ) : (
                  item.citationNote && <p className={styles.citation}>{item.citationNote}</p>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.daySection} data-theme="dark">
        <div className={styles.wrap}>
          <h2>Một ngày ở Tây Tựu</h2>
          <p className={styles.dayLead}>
            Sáu khung giờ nối tiếp nhau từ phiên chợ lúc 3 giờ sáng đến ánh đèn tối ngoài ruộng.
          </p>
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
                <h3>{stop.title}</h3>
                <p>{stop.caption}</p>
              </article>
            ))}
          </Carousel>
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <h2 id="lich-hoa">Lịch hoa theo tháng</h2>
        {home.isPending ? (
          <p>Đang tải dữ liệu mùa hoa…</p>
        ) : home.isError ? (
          <ErrorState error={home.error} retry={() => void home.refetch()} />
        ) : (
          <>
            <SeasonWheel
              entries={home.data.seasonCalendar}
              month={activeMonth}
              currentMonth={currentMonth}
              onChange={(month) => {
                const next = new URLSearchParams(params);
                next.set('thang', String(month));
                setParams(next, { replace: true, preventScrollReset: true });
              }}
            >
              <div className={styles.seasonResult}>
                <h3 aria-live="polite" aria-atomic="true">
                  Thường có vào tháng {activeMonth}
                </h3>
                {selectedFlowers.length ? (
                  <ul aria-label={`Hoa tháng ${activeMonth}`}>
                    {selectedFlowers.map((flower) => (
                      <li key={flower.slug}>
                        <Link
                          to={`/hoa?phan-loai=${encodeURIComponent(flower.slug)}&thang=${activeMonth}`}
                        >
                          {flower.name}
                          {flower.openLotMonths?.includes(activeMonth) && (
                            <small>Có lô nhận đơn hôm nay</small>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Chưa có vườn khai mùa hoa tháng này.</p>
                )}
                <p>
                  Lịch theo mùa vườn khai báo.{' '}
                  {home.data.seasonAsOf && (
                    <>
                      Tình trạng nhận đơn ngày{' '}
                      <time dateTime={home.data.seasonAsOf}>{date(home.data.seasonAsOf)}</time>
                      .{' '}
                    </>
                  )}
                  Hỏi vườn khi cần giao vào ngày khác.
                </p>
                <div className={styles.seasonLinks}>
                  <MoreLink to={selectedFlowers.length ? `/hoa?thang=${activeMonth}` : '/hoa'}>
                    {selectedFlowers.length ? `Xem chợ hoa tháng ${activeMonth}` : 'Xem tất cả hoa'}
                  </MoreLink>
                  {selectedFlowers.length > 0 && (
                    <MoreLink to={`/nha-vuon?thang=${activeMonth}`}>
                      Xem các vườn có hoa tháng {activeMonth}
                    </MoreLink>
                  )}
                </div>
              </div>
            </SeasonWheel>
          </>
        )}
      </section>

      <section className={`${styles.wrap} ${styles.section} ${styles.gallerySection} reveal`}>
        <h2 id="nhat-ky">Nhật ký mới từ các vườn</h2>
        {home.isPending ? (
          <p>Đang tải ảnh nhật ký…</p>
        ) : home.isError ? (
          <ErrorState error={home.error} retry={() => void home.refetch()} />
        ) : moments.length ? (
          <div className={styles.galleryGrid} data-count={moments.length}>
            {moments.map((m) => (
              <Link key={m.id} to={`/lo/${m.batchCode}`} className={styles.galleryCard}>
                <div className={styles.galleryThumb}>
                  <Photo
                    media={m.media}
                    alt=""
                    sizes={
                      moments.length <= 2
                        ? '(max-width: 767px) 92vw, 44vw'
                        : '(max-width: 600px) 92vw, (max-width: 900px) 45vw, 26vw'
                    }
                  />
                </div>
                <div className={styles.galleryCaption}>
                  <small>{m.artisanName}</small>
                  <strong>{m.stage}</strong>
                  <time dateTime={m.doneOn}>{date(m.doneOn)}</time>
                  <span>Xem nhật ký lô {m.batchCode}</span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="Ảnh nhật ký đang được nhà vườn cập nhật">
            Ghé trang <Link to="/tra-cuu">Tra cứu lô</Link> để xem nhật ký chăm hoa của từng vườn.
          </Empty>
        )}
        <div className={styles.momentStrip}>
          <h3>Thêm vài khung hình nhịp làng</h3>
          <Carousel label="Nhịp sống làng hoa" layout="peek">
            {VILLAGE_MOMENTS.map((moment) => (
              <figure key={moment.id} className={styles.momentFrame}>
                <BrandImage
                  name={moment.id}
                  alt={moment.caption}
                  sizes="(max-width: 767px) 84vw, 34vw"
                />
                <figcaption>{moment.caption}</figcaption>
              </figure>
            ))}
          </Carousel>
        </div>
      </section>

      <section className={styles.ctaBand} data-theme="dark">
        <div className={`${styles.wrap} ${styles.ctaInner}`}>
          <div>
            <h2>Hẹn bạn một sáng ở Tây Tựu</h2>
            <p>
              Mở bản đồ để kiểm tra các vườn đang đón khách hoặc đặt trước khung giờ tham quan và
              workshop.
            </p>
          </div>
          <div className={styles.ctaActions}>
            <ActionLink to="/ban-do">Mở bản đồ làng hoa</ActionLink>
            <ActionLink to="/trai-nghiem" tone="secondary">
              Xem trải nghiệm tại vườn
            </ActionLink>
          </div>
        </div>
      </section>

      <section id="nguon" className={styles.sourcesSection} aria-labelledby="nguon-title">
        <div className={styles.wrap}>
          <h2 id="nguon-title">Nguồn trích dẫn</h2>
          <p>
            Mọi thông tin lịch sử và quy mô trên trang được đối chiếu trực tiếp từ các nguồn báo chí
            và văn bản chính thức dưới đây; các số liệu chưa có nguồn xác thực được lược bỏ.
          </p>
          <ol className={styles.sourceList}>
            {VILLAGE_SOURCES.map((source) => {
              const isHighlighted = returnOrigin?.sourceId === source.id;
              return (
                <li
                  key={source.id}
                  id={sourceAnchorId(source.id)}
                  tabIndex={-1}
                  className={styles.sourceItem}
                  data-active={isHighlighted || undefined}
                >
                  <div className={styles.sourceHead}>
                    <a href={source.url} target="_blank" rel="noopener noreferrer">
                      {source.publisher}: {source.label}
                    </a>
                    {isHighlighted && returnOrigin && (
                      <button
                        type="button"
                        className={styles.backToRef}
                        onClick={() => returnToPassage(returnOrigin.refId)}
                      >
                        <Icon name="arrowLeft" />
                        <span>Quay lại {returnOrigin.sectionLabel}</span>
                      </button>
                    )}
                  </div>
                  <p className={styles.sourceNote}>{source.note}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>
    </>
  );
}
