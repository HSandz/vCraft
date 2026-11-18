import { useQueries, useQuery } from '@tanstack/react-query';
import { Link, useOutletContext, useParams } from 'react-router';
import { PageIntro, useFilters } from '../catalog/components';
import { Chip, Empty, ErrorState, Loading, Pagination, Photo } from '../../components/ui';
import { date } from '../../lib/format';
import { getNews, getNewsDetail, newsCategories, type News } from './api';
import common from '../catalog/catalog.module.css';
import styles from './news.module.css';

const demoNotice =
  'Nội dung minh họa cho dữ liệu demo vBloom; không phải thông báo đang có hiệu lực.';
const sentences = new Intl.Segmenter('vi', { granularity: 'sentence' });
function firstSentence(text: string) {
  const content = stripDemoNotice(text);
  return sentences.segment(content)[Symbol.iterator]().next().value?.segment.trim() ?? '';
}
function stripDemoNotice(text: string) {
  return text.startsWith(demoNotice) ? text.slice(demoNotice.length).trimStart() : text;
}

export function NewsPage() {
  const { params, update, page } = useFilters();
  const demo = useOutletContext<boolean | undefined>();
  const category = params.get('chuyen-muc') ?? '';
  const query = useQuery({
    queryKey: ['news', params.toString()],
    queryFn: ({ signal }) => getNews(params, signal),
  });
  const items = query.data?.items ?? [];
  const detailSlugs = items
    .filter((n) => n.excerpt.endsWith('…') && firstSentence(n.excerpt).endsWith('…'))
    .map((n) => n.slug);
  const details = useQueries({
    queries: detailSlugs.map((slug) => ({
      queryKey: ['news-detail', slug],
      queryFn: ({ signal }: { signal: AbortSignal }) => getNewsDetail(slug, signal),
    })),
  });
  const bodies = new Map(detailSlugs.map((slug, i) => [slug, details[i].data?.body]));
  const featured = items[0]?.pinned ? items[0] : undefined;
  return (
    <>
      <title>Chuyện làng hoa · vBloom</title>
      <PageIntro title="Chuyện làng hoa">
        Đọc tin từ Ban quản lý và những câu chuyện theo mùa ở Tây Tựu.
      </PageIntro>
      {(demo || items.some((n) => n.excerpt.startsWith(demoNotice))) && <DemoNotice />}
      <div className={styles.filter} role="group" aria-label="Chuyên mục">
        <Chip selected={!category} onClick={() => update('chuyen-muc', '')}>
          Tất cả chuyên mục
        </Chip>
        {Object.entries(newsCategories).map(([value, name]) => (
          <Chip
            selected={value === category}
            onClick={() => update('chuyen-muc', value)}
            key={value}
          >
            {name}
          </Chip>
        ))}
      </div>
      {query.isPending ? (
        <Loading label="Đang tải tin làng hoa…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {items.length ? (
            <div className={styles.newsList}>
              {featured && <NewsItem news={featured} body={bodies.get(featured.slug)} featured />}
              {items.slice(featured ? 1 : 0).map((n) => (
                <NewsItem key={n.slug} news={n} body={bodies.get(n.slug)} />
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

function DemoNotice() {
  return <p className={styles.demoNotice}>Nội dung minh họa. Các thông báo chỉ dùng làm ví dụ.</p>;
}

function NewsItem({
  news: n,
  body,
  featured = false,
}: {
  news: News;
  body?: string;
  featured?: boolean;
}) {
  return (
    <article className={featured ? styles.featured : styles.newsRow}>
      <div>
        <p className={styles.meta}>
          {n.categoryLabel} · {date(n.publishedAt)}
          {n.pinned && ' · Tin ghim'}
        </p>
        <h2>
          <Link to={`/tin-tuc/${n.slug}`}>{n.title}</Link>
        </h2>
        {n.expired && <span className={styles.expired}>Đã hết hiệu lực</span>}
        {n.scope === 'internal' && <span className={styles.expired}>Nội bộ làng nghề</span>}
        <p className={styles.excerpt}>{firstSentence(body ?? n.excerpt)}</p>
      </div>
      {n.images[0] && (
        <Link to={`/tin-tuc/${n.slug}`} className={styles.cover} aria-label={`Đọc ${n.title}`}>
          <Photo media={n.images[0]} alt={n.title} />
        </Link>
      )}
    </article>
  );
}

export function NewsDetailPage() {
  const { slug = '' } = useParams();
  const demo = useOutletContext<boolean | undefined>();
  const query = useQuery({
    queryKey: ['news-detail', slug],
    queryFn: ({ signal }) => getNewsDetail(slug, signal),
  });
  if (query.isPending) return <Loading label="Đang mở tin…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const n = query.data;
  const body = n.body ?? '';
  const [cover, ...images] = n.images;
  return (
    <>
      <title>{`${n.title} · vBloom`}</title>
      <nav className={common.breadcrumbs} aria-label="Đường dẫn">
        <Link to="/tin-tuc">Chuyện làng hoa</Link>
        <span>/</span>
        <span>{n.categoryLabel}</span>
      </nav>
      <article className={styles.article}>
        <p className={styles.meta}>{n.categoryLabel} · Ban quản lý làng hoa Tây Tựu</p>
        <h1>{n.title}</h1>
        {(demo || body.startsWith(demoNotice)) && <DemoNotice />}
        <p className={styles.meta}>
          Đăng {date(n.publishedAt)} · Cập nhật {date(n.updatedAt)}
        </p>
        {n.scope === 'internal' && <p className={styles.expired}>Tin nội bộ làng nghề</p>}
        {n.expired && <p className={styles.expired}>Đã hết hiệu lực</p>}
        {cover && <NewsFigure image={cover} title={n.title} cover />}
        {(n.effectiveFrom || n.effectiveTo) && (
          <p className={common.notice}>
            Thời gian áp dụng từ {date(n.effectiveFrom)}
            {n.effectiveTo ? ` đến ${date(n.effectiveTo)}` : '. Chưa xác định ngày kết thúc.'}
          </p>
        )}
        <div className={styles.body}>{stripDemoNotice(body)}</div>
        {images.map((image) => (
          <NewsFigure key={image.id} image={image} title={n.title} />
        ))}
        <Link to="/tin-tuc">Trở lại chuyện làng hoa</Link>
      </article>
    </>
  );
}

function NewsFigure({
  image,
  title,
  cover = false,
}: {
  image: News['images'][number];
  title: string;
  cover?: boolean;
}) {
  return (
    <figure className={cover ? styles.articleCover : undefined}>
      <Photo media={image} alt={image.alt || title} large priority={cover} />
      {image.alt && <figcaption>{image.alt}</figcaption>}
    </figure>
  );
}
