import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome, type Home } from './api';
import { useSession } from '../auth/api';
import { ProductQuickView } from './quick-view';
import { ActionLink, ErrorState } from '../../components/ui';
import { BrandImage } from '../../components/brand-image';
import { bloomsFirst } from './season';
import { Icon } from '../../components/icons';
import { seasonKeyForMonth } from '../../components/ornament';
import { useHeroHeader } from '../../lib/header-mode';
import { DAY_TIMELINE } from '../village/moments';
import {
  HomeExperiences,
  HomeFlowers,
  HomeGrowers,
  HomeJournal,
  HomeTrade,
  HomeVisit,
} from './home-sections';
import styles from './home.module.css';

function currentVnMonth() {
  return new Date(Date.now() + 7 * 3600_000).getUTCMonth() + 1;
}

const shortScenes = ['Lên đèn', 'Chợ đêm', 'Cắt hoa', 'Đóng bó'];

export function HomePage() {
  useHeroHeader();
  const role = useSession().data?.user?.role;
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
  const farms = query.data?.stats.artisans;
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
              Hoa cắt cành từ {farms ? `${farms} nhà vườn` : 'các nhà vườn'} Tây Tựu, Hà Nội. Đặt
              mua, đọc nhật ký từng lứa hoặc hẹn ngày ghé vườn.
            </p>
            <div className={styles.actions}>
              <ActionLink to="/hoa">
                Khám phá hoa <Icon name="arrowRight" />
              </ActionLink>
              <ActionLink to="/trai-nghiem" tone="secondary">
                Đặt trải nghiệm
              </ActionLink>
            </div>
            {(!role || role === 'member') && (
              <Link className={styles.quoteLink} to="/yeu-cau-bao-gia/tao">
                Mua số lượng lớn? <strong>Gửi yêu cầu báo giá</strong>
              </Link>
            )}
          </div>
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
        <HomeContent home={query.data} />
      )}
    </>
  );
}

function HomeContent({ home }: { home: Home }) {
  const [quickViewSlug, setQuickViewSlug] = useState<string | null>(null);
  const role = useSession().data?.user?.role;
  return (
    <>
      <HomeFlowers
        home={home}
        flowers={bloomsFirst(home.seasonal.products)}
        onQuickView={setQuickViewSlug}
      />
      <HomeJournal batches={home.batches} />
      <HomeGrowers home={home} />
      <HomeExperiences experiences={(home.experiences ?? []).slice(0, 3)} />
      <HomeTrade home={home} canQuote={!role || role === 'member'} />
      <HomeVisit home={home} />
      <ProductQuickView slug={quickViewSlug} onClose={() => setQuickViewSlug(null)} />
    </>
  );
}
