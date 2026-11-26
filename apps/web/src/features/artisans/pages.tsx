import { activityNames } from '../village-map/api';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { apiFetch } from '../../lib/api';
import { useHeroHeader } from '../../lib/header-mode';
import type { Page } from '../../lib/types';
import { date } from '../../lib/format';
import {
  ActionLink,
  Empty,
  ErrorState,
  Loading,
  Pagination,
  Photo,
  StatusDot,
} from '../../components/ui';
import { CatalogFilters, PageIntro, ProductCard, useFilters } from '../catalog/components';
import type { CatalogProduct } from '../catalog/api';
import { useSession } from '../auth/api';
import { getArtisan, getArtisans, type ArtisanDetail } from './api';
import common from '../catalog/catalog.module.css';
import styles from './artisans.module.css';
const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export function ArtisansPage() {
  const { params, page, update, setParams } = useFilters();
  const query = useQuery({
    queryKey: ['artisans', params.toString()],
    queryFn: ({ signal }) => getArtisans(params, signal),
  });
  return (
    <>
      <title>Nhà vườn · vBloom</title>
      <PageIntro title="Nhà vườn Tây Tựu">Tìm người trồng hoa và xem giờ đón khách.</PageIntro>
      <CatalogFilters artisan />
      {query.isPending ? (
        <Loading label="Đang tìm nhà vườn…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <p className={common.count} role="status">
            {query.data.total} nhà vườn · Trang {page}
          </p>
          {query.data.items.length ? (
            <div className={styles.gardens}>
              {query.data.items.map((a) => (
                <article key={a.slug}>
                  <div className={styles.gardenMedia}>
                    <Link
                      to={`/nha-vuon/${a.slug}`}
                      className={styles.gardenPhoto}
                      aria-label={`Xem ${a.name}`}
                    >
                      <Photo media={a.cover} alt={a.name} />
                    </Link>
                    {a.avatar && a.avatar.id !== a.cover?.id && (
                      <div className={styles.gardenAvatar}>
                        <Photo media={a.avatar} alt={`Ảnh đại diện ${a.name}`} />
                      </div>
                    )}
                  </div>
                  <div className={styles.gardenBody}>
                    <h2>
                      <Link to={`/nha-vuon/${a.slug}`}>{a.name}</Link>
                    </h2>
                    <p>{a.address}</p>
                    <StatusDot state={a.visit.state}>{a.visit.label}</StatusDot>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty title="Chưa tìm thấy nhà vườn">
              Thử một tên khác hoặc <button onClick={() => setParams({})}>xóa bộ lọc</button>.
            </Empty>
          )}
          <Pagination
            total={query.data.total}
            page={page}
            size={12}
            onPage={(value) => update('trang', String(value))}
          />
        </>
      )}
    </>
  );
}
export function ArtisanPage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: ['artisan', slug],
    queryFn: ({ signal }) => getArtisan(slug, signal),
  });
  useHeroHeader(query.isSuccess);
  if (query.isPending) return <Loading label="Đang mở cửa nhà vườn…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <ArtisanContent artisan={query.data} />;
}
function ArtisanContent({ artisan: a }: { artisan: ArtisanDetail }) {
  const { page, update } = useFilters();
  const role = useSession().data?.user?.role;
  const canQuote = !role || role === 'buyer';
  const products = useQuery({
    queryKey: ['artisan-products', a.slug, page],
    queryFn: ({ signal }) =>
      apiFetch<Page<CatalogProduct>>(
        `/api/products?artisan=${encodeURIComponent(a.slug)}&page=${page}`,
        {
          signal,
        },
      ),
  });
  const [lead, ...paragraphs] = a.story.split(/\n\s*\n/);
  const quote = /^“[^”]+”$/.test(lead) ? lead.slice(1, -1) : null;
  const gallery = [
    ...(a.avatar && a.avatar.id !== a.gardenPhotos[0]?.id ? [a.avatar] : []),
    ...a.gardenPhotos.slice(1).filter((photo) => photo.id !== a.avatar?.id),
  ];
  return (
    <>
      <title>{`${a.name} · vBloom`}</title>
      <header className={styles.hero} data-theme="dark">
        <div className={styles.heroPhoto}>
          <Photo
            media={a.gardenPhotos[0] ?? a.avatar}
            alt={a.name}
            large
            mobileMedium
            priority
            sizes="100vw"
          />
        </div>
        <div className={`${styles.shell} ${styles.heroTitle}`}>
          <nav className={styles.heroNav} aria-label="Đường dẫn">
            <Link to="/nha-vuon">Nhà vườn</Link>
          </nav>
          <h1>{a.name}</h1>
          <p>{a.address}</p>
        </div>
      </header>
      <div className={styles.shell}>
        <div className={styles.content}>
          <div>
            <section className={styles.story}>
              <h2>Chuyện của vườn</h2>
              {a.foundedYear && (
                <p className={common.muted}>Gắn bó với nghề từ năm {a.foundedYear}</p>
              )}
              {quote && <blockquote>“{quote}”</blockquote>}
              <p>{quote ? paragraphs.join('\n\n') : a.story}</p>
            </section>
            <div className={styles.photos} data-count={gallery.length}>
              {gallery.map((image) => (
                <a key={image.id} href={image.large} target="_blank" rel="noreferrer">
                  <Photo media={image} alt={`Không gian ${a.name}`} large />
                </a>
              ))}
            </div>
            {a.certificates.length > 0 && (
              <section className={styles.certificates}>
                <h2>Chứng nhận</h2>
                {a.certificates.map((c) => (
                  <article key={c.id}>
                    {c.image && (
                      <a href={c.image.large} target="_blank" rel="noreferrer">
                        <Photo media={c.image} alt={c.name} />
                      </a>
                    )}
                    <h3>{c.name}</h3>
                    <p>
                      {c.issuer} · Cấp {date(c.issuedOn)}
                    </p>
                    <small>
                      {c.verified ? 'BQL đã xác minh' : 'Nhà vườn cung cấp, chưa được BQL xác minh'}
                      {c.expired
                        ? ' · Đã hết hạn'
                        : c.expiresOn
                          ? ` · Hết hạn ${date(c.expiresOn)}`
                          : ''}
                    </small>
                  </article>
                ))}
              </section>
            )}
          </div>
          <aside className={styles.visit}>
            <h2>Giờ đón khách</h2>
            <StatusDot state={a.visit.status.state}>{a.visit.status.label}</StatusDot>
            {a.visit.status.state !== 'paused' && a.visit.status.todayHours && (
              <p>Giờ hôm nay: {a.visit.status.todayHours}</p>
            )}
            {a.visit.pausedReason && <p>Lý do tạm ngưng: {a.visit.pausedReason}</p>}
            {a.visit.enabled && (
              <>
                <dl>
                  {a.visit.schedule.map((day, i) => (
                    <div key={i}>
                      <dt>{days[i]}</dt>
                      <dd>{day ? `${day.open}–${day.close}` : 'Nghỉ'}</dd>
                    </div>
                  ))}
                </dl>
                {a.visit.activities.length > 0 && (
                  <>
                    <h3>Trải nghiệm tại vườn</h3>
                    <ul>
                      {a.visit.activities.map((activity) => (
                        <li key={activity}>{activityNames[activity] ?? activity}</li>
                      ))}
                    </ul>
                  </>
                )}
                {a.visit.fee && <p>Phí tham khảo: {a.visit.fee}</p>}
              </>
            )}
            {a.visit.notes && <p className={styles.note}>{a.visit.notes}</p>}
            {a.phone && (
              <p>
                {/^\d+$/.test(a.phone) ? (
                  <a href={`tel:${a.phone}`}>Gọi nhà vườn: {a.phone}</a>
                ) : (
                  <span>Điện thoại {a.phone}</span>
                )}
              </p>
            )}
            <small>Lịch theo giờ Việt Nam. Nên kiểm tra lại trước khi đến.</small>
            {a.location.lat !== null && (
              <div className={common.actions}>
                <ActionLink to={`/ban-do?vuon=${a.slug}`}>Xem trên bản đồ</ActionLink>
              </div>
            )}
            {canQuote && (
              <div className={styles.quoteAction}>
                <Link to={`/yeu-cau-bao-gia/tao?nha-vuon=${a.slug}`}>Yêu cầu báo giá nhà vườn</Link>
              </div>
            )}
          </aside>
        </div>
        <section className={styles.products}>
          <div className={common.sectionHeading}>
            <h2>Hoa của nhà vườn</h2>
            <Link to={`/hoa?nha-vuon=${a.slug}`}>Xem trong danh mục</Link>
          </div>
          {products.isPending ? (
            <Loading />
          ) : products.isError ? (
            <ErrorState error={products.error} retry={() => void products.refetch()} />
          ) : products.data.items.length ? (
            <>
              <div className={common.grid}>
                {products.data.items.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    seasonMonths={p.seasonMonths}
                    headingLevel={3}
                  />
                ))}
              </div>
              <Pagination
                total={products.data.total}
                page={page}
                size={24}
                onPage={(p) => update('trang', String(p))}
              />
            </>
          ) : (
            <Empty title="Vườn đang chuẩn bị lứa hoa mới">
              Hãy ghé lại để xem các sản phẩm mới công bố.
            </Empty>
          )}
        </section>
      </div>
    </>
  );
}
