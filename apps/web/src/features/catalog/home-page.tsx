import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome } from './api';
import { ProductCard } from './components';
import { ActionLink, Empty, ErrorState, Loading, Photo } from '../../components/ui';
import { date } from '../../lib/format';
import common from './catalog.module.css';
import styles from './home.module.css';

export function HomePage() {
  const query = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  if (query.isPending) return <Loading label="Đang mở triển lãm làng hoa…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const home = query.data;
  const images = home.seasonal.products;
  return (
    <>
      <section className={styles.hero}>
        <div className={styles.lamps} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className={styles.heroCopy}>
          <p className={styles.place}>Tây Tựu, Hà Nội</p>
          <h1>
            Đêm thắp đèn.
            <br />
            Ngày nở hoa.
          </h1>
          <p>
            Dưới những dãy đèn ngoài ruộng, người Tây Tựu chăm từng lứa cúc. Theo bước nhà vườn, gặp
            những mùa hoa và câu chuyện phía sau mỗi cành.
          </p>
          <div className={styles.heroActions}>
            <ActionLink to="/hoa">Khám phá hoa Tây Tựu</ActionLink>
            <Link to="/ban-do">Ghé thăm nhà vườn</Link>
          </div>
          <span className={styles.slogan}>Tinh hoa làng nghề, muôn phương lan tỏa</span>
        </div>
        <div className={styles.heroPhotos}>
          <figure>
            <Photo media={images[0]?.cover} alt={images[0]?.name ?? 'Hoa tại triển lãm'} eager />
            <figcaption>{images[0]?.category?.name ?? 'Hoa Tây Tựu'}</figcaption>
          </figure>
          <figure>
            <Photo
              media={images[3]?.cover ?? images[1]?.cover}
              alt={images[3]?.name ?? 'Những sắc hoa của làng'}
              eager
            />
            <figcaption>Mỗi lứa, một câu chuyện</figcaption>
          </figure>
          <span className={styles.photoNote}>Ảnh minh họa trong bộ sưu tập demo</span>
        </div>
      </section>
      <section className={styles.explore}>
        <div>
          <h2>
            Một làng hoa.
            <br />
            Nhiều điều để gặp.
          </h2>
          <p>Chọn sắc hoa bạn thích, rồi tìm hiểu người đã trồng nên chúng.</p>
        </div>
        <div className={styles.categoryList}>
          {home.categories.map((c) => (
            <Link to={`/hoa?phan-loai=${c.slug}`} key={c.slug}>
              {c.name}
              <small>{c.productCount}</small>
            </Link>
          ))}
        </div>
      </section>
      <section className={styles.section}>
        <div className={common.sectionHeading}>
          <div>
            <h2>
              {home.seasonal.inSeason
                ? `Sắc hoa tháng ${home.seasonal.month}`
                : 'Hoa từ các nhà vườn'}
            </h2>
            <p className={styles.sectionNote}>
              Giá tham khảo tại vườn. Đơn sỉ được trao đổi qua yêu cầu báo giá.
            </p>
          </div>
          <Link to="/hoa">Xem tất cả hoa</Link>
        </div>
        {images.length ? (
          <div className={common.grid}>
            {images.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <Empty title="Những lứa hoa đang được chuẩn bị">
            Hãy quay lại để xem hoa mới từ các nhà vườn.
          </Empty>
        )}
      </section>
      <section className={styles.gardens}>
        <div className={styles.gardenIntro}>
          <span className={styles.flower} aria-hidden="true">
            ✳
          </span>
          <h2>
            Hoa có người trồng.
            <br />
            Nghề có người giữ.
          </h2>
          <p>
            Gặp các gia đình nối tiếp nghề trồng hoa ở Tây Tựu, từ những luống đầu tiên đến hôm nay.
          </p>
          <ActionLink to="/nha-vuon" quiet>
            Gặp các nhà vườn
          </ActionLink>
        </div>
        <div className={styles.gardenGrid}>
          {home.artisans.slice(0, 2).map((a) => (
            <article key={a.slug}>
              <Link to={`/nha-vuon/${a.slug}`}>
                <div className={styles.gardenPhoto}>
                  <Photo media={a.cover} alt={a.name} />
                </div>
                <h3>{a.name}</h3>
              </Link>
              <p>{a.generations ? `${a.generations} thế hệ giữ nghề` : a.address}</p>
            </article>
          ))}
        </div>
      </section>
      <section className={styles.section}>
        <div className={common.sectionHeading}>
          <div>
            <h2>Theo một lứa hoa</h2>
            <p className={styles.sectionNote}>
              Từ ngày làm đất đến khi rời vườn. Nhật ký do người trồng ghi lại.
            </p>
          </div>
          <Link to="/tra-cuu">Tra cứu mã lô</Link>
        </div>
        <div className={styles.batchGrid}>
          {home.batches.map((b) => (
            <Link to={`/lo/${b.code}`} key={b.code}>
              <div>
                <Photo media={b.cover} alt={b.productName} />
              </div>
              <small>
                {b.code} · {b.status === 'closed' ? 'Đã đóng lô' : 'Đã công bố'}
              </small>
              <h3>{b.name}</h3>
              <p>{b.productName}</p>
            </Link>
          ))}
        </div>
        {!home.batches.length && (
          <Empty title="Chưa có lô công khai">
            Nhà vườn sẽ chia sẻ nhật ký khi lứa hoa sẵn sàng.
          </Empty>
        )}
      </section>
      <section className={styles.visit}>
        <div>
          <h2>Hẹn bạn giữa mùa hoa.</h2>
          <p>Xem giờ đón khách trước khi đi. Xin phép chủ vườn trước khi chụp ảnh và hái hoa.</p>
        </div>
        <ActionLink to="/ban-do">Mở bản đồ làng hoa</ActionLink>
      </section>
      <section className={styles.section}>
        <div className={common.sectionHeading}>
          <h2>Chuyện làng hoa</h2>
          <Link to="/tin-tuc">Đọc tất cả tin</Link>
        </div>
        <div className={styles.news}>
          {home.news.map((n) => (
            <article key={n.slug}>
              <time>{date(n.publishedAt)}</time>
              <h3>
                <Link to={`/tin-tuc/${n.slug}`}>{n.title}</Link>
              </h3>
            </article>
          ))}
        </div>
        {!home.news.length && (
          <Empty title="Chưa có tin mới">Tin công khai của làng hoa sẽ xuất hiện tại đây.</Empty>
        )}
      </section>
    </>
  );
}
