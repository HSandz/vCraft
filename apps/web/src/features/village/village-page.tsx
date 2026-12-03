import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Carousel } from '../../components/carousel';
import { BrandImage } from '../../components/brand-image';
import { FlowerRule, PaperTexture, SeasonWheel } from '../../components/ornament';
import { Timeline } from '../../components/timeline';
import { ActionLink, Empty, ErrorState, Photo } from '../../components/ui';
import { useHeroHeader } from '../../lib/header-mode';
import { getHome } from '../catalog/api';
import {
  VILLAGE_FACTS,
  VILLAGE_SOURCES,
  VILLAGE_SPECIALTIES,
  VILLAGE_TIMELINE,
} from './village-content';
import { VILLAGE_MOMENTS, oncePerStage } from './moments';
import styles from './village.module.css';

export function VillagePage() {
  useHeroHeader();
  const home = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const currentMonth = home.data?.seasonal.month ?? new Date().getMonth() + 1;
  const activeMonth = selectedMonth ?? currentMonth;
  const moments = oncePerStage(home.data?.moments ?? []);

  return (
    <>
      <title>Làng hoa Tây Tựu · vBloom</title>

      <section className={styles.hero} data-theme="dark">
        <BrandImage
          name="page-village"
          mobile="page-village-tall"
          priority
          alt="Cánh đồng hoa Tây Tựu trong sương sớm (Ảnh minh họa AI)"
          className={styles.heroBg}
        />
        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <p className={styles.heroEyebrow}>câu chuyện làng nghề · phường tây tựu</p>
          <h1>Làng hoa Tây Tựu</h1>
          <blockquote className={styles.heroQuote}>
            “Từ bãi đất phù sa ven sông Nhuệ, nghề trồng hoa truyền qua nhiều thế hệ để mỗi rạng
            sáng Hà Nội lại đón những chuyến xe đầy sắc cúc, hồng, ly.”
          </blockquote>
          <span className={styles.aiNote}>Ảnh minh họa AI</span>
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.infoGrid}>
          <div className={styles.storyIntro}>
            <FlowerRule align="start" eyebrow="giới thiệu" />
            <h2>Một trong những vùng hoa chuyên canh lớn của Thủ đô</h2>
            <p>
              Nằm ở phía Tây Hà Nội, Tây Tựu hình thành nghề trồng hoa từ thập niên 1930 [1] và
              chuyển sang sản xuất hoa cắt cành quy mô lớn từ đầu những năm 1990 [2]. Năm 2017, làng
              được công nhận danh hiệu Làng nghề truyền thống Hà Nội [1].
            </p>
            <p>
              Vụ hoa lớn nhất diễn ra từ thu sang xuân phục vụ dịp Tết Nguyên đán, nổi bật với hình
              ảnh hàng vạn bóng đèn sưởi luống cúc về đêm và phiên chợ hoa họp từ khuya tới rạng
              sáng dọc trục chính của làng [4][5][6].
            </p>
          </div>

          <aside className={styles.factBox} aria-label="Thông tin nhanh về Tây Tựu">
            <h2>Hồ sơ làng hoa</h2>
            <dl className={styles.factList}>
              {VILLAGE_FACTS.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      </section>

      <PaperTexture variant="giay-do" as="section" className={styles.timelineBand}>
        <div className={styles.wrap}>
          <FlowerRule align="start" eyebrow="dòng thời gian" />
          <h2>Lịch sử hình thành làng nghề</h2>
          <Timeline
            items={VILLAGE_TIMELINE}
            orientation="vertical"
            label="Các dấu mốc lịch sử làng hoa Tây Tựu"
          />
        </div>
      </PaperTexture>

      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <div className={styles.specialtyHeader}>
          <FlowerRule align="start" eyebrow="nét đặc sắc" />
          <h2>Bốn dấu ấn riêng của Tây Tựu</h2>
        </div>
        <div className={styles.specialtyList}>
          {VILLAGE_SPECIALTIES.map((item, idx) => {
            return (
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
                  <span className={styles.caption}>Ảnh minh họa AI</span>
                </div>
                <div className={styles.specialtyCopy}>
                  <p className={styles.specialtyEyebrow}>{item.eyebrow}</p>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                  <p className={styles.citation}>{item.citations}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.section} reveal`}>
        <FlowerRule align="start" eyebrow="mùa hoa quanh năm" />
        <h2>Lịch hoa theo tháng</h2>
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
              onChange={setSelectedMonth}
            />
            <p>
              <Link to={`/hoa?thang=${activeMonth}`}>
                Xem tất cả hoa nở trong tháng {activeMonth} →
              </Link>
            </p>
          </>
        )}
      </section>

      <section className={`${styles.wrap} ${styles.section} ${styles.gallerySection} reveal`}>
        <FlowerRule align="start" eyebrow="từ nhật ký lô" />
        <h2>Khoảnh khắc nhật ký tại ruộng</h2>
        {moments.length ? (
          <div className={styles.galleryGrid}>
            {moments.slice(0, 4).map((m) => (
              <figure key={m.id} className={styles.galleryCard}>
                <Link to={`/lo/${m.batchCode}`} className={styles.galleryThumb}>
                  <Photo media={m.media} alt={m.caption} sizes="(max-width: 767px) 92vw, 24vw" />
                </Link>
                <figcaption>
                  <strong>{m.stage}</strong>
                  <small>{m.artisanName}</small>
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <Empty title="Ảnh nhật ký đang được nhà vườn cập nhật">
            Ghé trang <Link to="/tra-cuu">Tra cứu lô</Link> để xem nhật ký chăm hoa của từng vườn.
          </Empty>
        )}
        <div className={styles.momentStrip}>
          <h3>Thêm vài khung hình nhịp làng</h3>
          <Carousel label="Khung hình minh họa nhịp làng" layout="peek">
            {VILLAGE_MOMENTS.map((moment) => (
              <figure key={moment.id} className={styles.momentFrame}>
                <BrandImage
                  name={moment.id}
                  alt={`${moment.caption} (Ảnh minh họa AI)`}
                  sizes="(max-width: 767px) 84vw, 34vw"
                />
                <figcaption>
                  {moment.caption}
                  <small>Ảnh minh họa AI</small>
                </figcaption>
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

      <section id="nguon" className={styles.sourcesSection}>
        <div className={styles.wrap}>
          <FlowerRule align="start" eyebrow="tư liệu tham khảo" />
          <h2>Nguồn trích dẫn</h2>
          <p>
            Mọi thông tin lịch sử và quy mô trên trang được đối chiếu trực tiếp từ các nguồn báo chí
            và văn bản chính thức dưới đây; các số liệu chưa có nguồn xác thực được lược bỏ.
          </p>
          <ol className={styles.sourceList}>
            {VILLAGE_SOURCES.map((source) => (
              <li key={source.id}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.publisher}: {source.label}
                </a>
                <p className={styles.sourceNote}>{source.note}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
