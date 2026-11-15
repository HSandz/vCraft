import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { PageIntro, useFilters } from '../catalog/components';
import { Empty, ErrorState, Loading, Pagination, Photo } from '../../components/ui';
import { date } from '../../lib/format';
import { getNews, getNewsDetail, newsCategories } from './api';
import common from '../catalog/catalog.module.css';
import styles from './news.module.css';
export function NewsPage() {
  const { params, update, page } = useFilters();
  const query = useQuery({
    queryKey: ['news', params.toString()],
    queryFn: ({ signal }) => getNews(params, signal),
  });
  return (
    <>
      <PageIntro title="Chuyện làng hoa">
        Thông tin từ Ban quản lý, cùng những điều cần biết để mỗi mùa hoa diễn ra thuận lợi.
      </PageIntro>
      <div className={styles.filter}>
        <label htmlFor="chuyen-muc">Chuyên mục</label>
        <select
          id="chuyen-muc"
          value={params.get('chuyen-muc') ?? ''}
          onChange={(e) => update('chuyen-muc', e.target.value)}
        >
          <option value="">Tất cả chuyên mục</option>
          {Object.entries(newsCategories).map(([value, name]) => (
            <option value={value} key={value}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {query.isPending ? (
        <Loading label="Đang tải tin làng hoa…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {query.data.items.length ? (
            <div className={styles.newsList}>
              {query.data.items.map((n) => (
                <article key={n.slug}>
                  {n.images[0] && (
                    <Link to={`/tin-tuc/${n.slug}`} className={styles.cover}>
                      <Photo media={n.images[0]} alt={n.title} />
                    </Link>
                  )}
                  <div>
                    <small>
                      {n.categoryLabel} · {date(n.publishedAt)}
                      {n.pinned ? ' · Tin ghim' : ''}
                    </small>
                    <h2>
                      <Link to={`/tin-tuc/${n.slug}`}>{n.title}</Link>
                    </h2>
                    {n.expired && <span className={styles.expired}>Đã hết hiệu lực</span>}
                    {n.scope === 'internal' && (
                      <span className={styles.expired}>Nội bộ làng nghề</span>
                    )}
                    <p>{n.excerpt}</p>
                    <Link to={`/tin-tuc/${n.slug}`}>Đọc tin</Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty title="Chưa có tin trong chuyên mục này">
              Thử chọn tất cả chuyên mục để đọc tin khác.
            </Empty>
          )}
          <Pagination
            total={query.data.total}
            page={page}
            size={10}
            onPage={(p) => update('trang', String(p))}
          />
        </>
      )}
    </>
  );
}
export function NewsDetailPage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: ['news-detail', slug],
    queryFn: ({ signal }) => getNewsDetail(slug, signal),
  });
  if (query.isPending) return <Loading label="Đang mở tin…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const n = query.data;
  return (
    <>
      <nav className={common.breadcrumbs} aria-label="Đường dẫn">
        <Link to="/tin-tuc">Chuyện làng hoa</Link>
        <span>/</span>
        <span>{n.categoryLabel}</span>
      </nav>
      <article className={styles.article}>
        <p className={styles.meta}>{n.categoryLabel} · Ban quản lý làng hoa Tây Tựu</p>
        <h1>{n.title}</h1>
        <p className={styles.meta}>
          Đăng {date(n.publishedAt)} · Cập nhật {date(n.updatedAt)}
        </p>
        {n.scope === 'internal' && <p className={styles.expired}>Tin nội bộ làng nghề</p>}
        {n.expired && <p className={styles.expired}>Đã hết hiệu lực</p>}
        {(n.effectiveFrom || n.effectiveTo) && (
          <p className={common.notice}>
            Thời gian áp dụng: {date(n.effectiveFrom)} —{' '}
            {n.effectiveTo ? date(n.effectiveTo) : 'Chưa xác định ngày kết thúc'}
          </p>
        )}
        <div className={styles.body}>{n.body}</div>
        {n.images.map((image) => (
          <figure key={image.id}>
            <Photo media={image} alt={image.alt || n.title} large />
            <figcaption>{image.alt}</figcaption>
          </figure>
        ))}
        <Link to="/tin-tuc">Trở lại chuyện làng hoa</Link>
      </article>
    </>
  );
}
