import { activityNames } from '../village-map/api';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import { date } from '../../lib/format';
import {
  ActionLink,
  Empty,
  ErrorState,
  Loading,
  Pagination,
  Photo,
  VisitBadge,
} from '../../components/ui';
import { CatalogFilters, PageIntro, ProductCard, useFilters } from '../catalog/components';
import type { Product } from '../catalog/api';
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
      <PageIntro title="Những người giữ mùa hoa">
        Đi qua mỗi khu vườn, gặp một câu chuyện nghề. Tìm người trồng hoa bạn muốn kết nối.
      </PageIntro>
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
                  <Link to={`/nha-vuon/${a.slug}`} className={styles.gardenPhoto}>
                    <Photo media={a.cover} alt={a.name} />
                  </Link>
                  <div className={styles.gardenBody}>
                    <p>
                      {a.mainCategory}
                      {a.generations ? ` · ${a.generations} thế hệ giữ nghề` : ''}
                    </p>
                    <h2>
                      <Link to={`/nha-vuon/${a.slug}`}>{a.name}</Link>
                    </h2>
                    <p>{a.address}</p>
                    <VisitBadge visit={a.visit} />
                    <Link className={styles.read} to={`/nha-vuon/${a.slug}`}>
                      Ghé thăm nhà vườn
                    </Link>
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
  if (query.isPending) return <Loading label="Đang mở cửa nhà vườn…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <ArtisanContent artisan={query.data} />;
}
function ArtisanContent({ artisan: a }: { artisan: ArtisanDetail }) {
  const { page, update } = useFilters();
  const products = useQuery({
    queryKey: ['artisan-products', a.slug, page],
    queryFn: ({ signal }) =>
      apiFetch<Page<Product>>(`/api/products?artisan=${encodeURIComponent(a.slug)}&page=${page}`, {
        signal,
      }),
  });
  return (
    <>
      <nav className={common.breadcrumbs} aria-label="Đường dẫn">
        <Link to="/nha-vuon">Nhà vườn</Link>
        <span>/</span>
        <span>{a.name}</span>
      </nav>
      <header className={styles.hero}>
        <div>
          <p>
            {a.mainCategory?.name}
            {a.generations ? ` · ${a.generations} thế hệ giữ nghề` : ''}
          </p>
          <h1>{a.name}</h1>
          <p>{a.address}</p>
          <VisitBadge visit={a.visit.status} />
          <div className={common.actions}>
            <ActionLink to={`/yeu-cau-bao-gia/tao?nha-vuon=${a.slug}`}>
              Yêu cầu báo giá nhà vườn
            </ActionLink>
            {a.location.lat !== null && (
              <ActionLink to={`/ban-do?vuon=${a.slug}`} quiet>
                Xem trên bản đồ
              </ActionLink>
            )}
          </div>
        </div>
        <div className={styles.heroPhoto}>
          <Photo media={a.gardenPhotos[0] ?? a.avatar} alt={a.name} large eager />
        </div>
      </header>
      <div className={styles.content}>
        <div>
          <section className={styles.story}>
            <h2>Chuyện của vườn</h2>
            {a.foundedYear && (
              <p className={common.muted}>Gắn bó với nghề từ năm {a.foundedYear}</p>
            )}
            <p>{a.story}</p>
          </section>
          {a.gardenPhotos.length > 1 && (
            <div className={styles.photos}>
              {a.gardenPhotos.slice(1).map((image) => (
                <a key={image.id} href={image.large} target="_blank" rel="noreferrer">
                  <Photo media={image} alt={`Không gian ${a.name}`} />
                </a>
              ))}
            </div>
          )}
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
          <h2>Hẹn một buổi ghé vườn</h2>
          <VisitBadge visit={a.visit.status} />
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
              <a href={`tel:${a.phone}`}>Gọi nhà vườn: {a.phone}</a>
            </p>
          )}
          <small>Lịch theo giờ Việt Nam. Nên kiểm tra lại trước khi đến.</small>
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
                <ProductCard key={p.id} product={p} />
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
    </>
  );
}
