import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router';
import { PageIntro, useFilters } from '../catalog/components';
import { Chip, ErrorState, Loading, Photo } from '../../components/ui';
import { date } from '../../lib/format';
import { getNews, getNewsDetail, listNews, NEWS_PAGE_SIZE, newsCategories, type News } from './api';
import { leadStory, noticeState, readingMinutes, weekHighlights } from './news-format';
import {
  BodyBlocks,
  CategoryTag,
  CopyLink,
  Gallery,
  NewsArtwork,
  NewsCard,
  NewsDate,
  NewsPagination,
  NoticeBadge,
  StripCard,
} from './news-parts';
import { Icon } from '../../components/icons';
import styles from './news.module.css';

const AUTHOR = 'Ban quản lý làng hoa Tây Tựu';

export function NewsPage() {
  const { params, update, page } = useFilters();
  const category = params.get('chuyen-muc') ?? '';
  const search = params.toString() ? `?${params}` : '';
  const query = useQuery({
    queryKey: ['news', 'list', params.toString()],
    queryFn: ({ signal }) => getNews(params, signal),
  });
  // Dải "Cần biết tuần này" và tin chính lấy từ toàn bộ tin đang đăng (tối đa 50 bài mới nhất).
  const all = useQuery({
    queryKey: ['news', 'all'],
    queryFn: ({ signal }) => listNews({ pageSize: 50 }, signal),
    staleTime: 60_000,
  });
  const listTop = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Đổi trang hoặc chuyên mục bằng liên kết không đặt lại cuộn; đưa danh sách về đầu tầm nhìn.
    listTop.current?.scrollIntoView({ block: 'start' });
  }, [page, category]);

  const items = query.data?.items ?? [];
  const showFront = page === 1;
  const highlights = showFront && all.data ? weekHighlights(all.data.items, category) : [];
  const lead =
    showFront && (category === '' || category === 'thong-bao-chung') && all.data
      ? leadStory(all.data.items)
      : undefined;
  const shown = new Set([...highlights, ...(lead ? [lead] : [])].map((news) => news.id));
  const grid = items.filter((news) => !shown.has(news.id));
  return (
    <>
      <title>Tin làng · vBloom</title>
      <PageIntro title="Tin làng">
        Tin từ Ban quản lý, lịch điện nước, giá vật tư và những câu chuyện theo mùa ở Tây Tựu.
      </PageIntro>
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
      <div className={styles.front}>
        {lead && !query.isError && !query.isPending && <LeadStory news={lead} from={search} />}
        {highlights.length > 0 && (
          <section className={styles.strip} aria-labelledby="week-title">
            <h2 id="week-title">Cần biết tuần này</h2>
            <div className={styles.stripGrid}>
              {highlights.map((news) => (
                <StripCard key={news.id} news={news} from={search} />
              ))}
            </div>
          </section>
        )}
      </div>
      {query.isPending ? (
        <NewsSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {(query.data.total === 0 || grid.length > 0) && (
            <h2 className={styles.listTitle} id="danh-sach-tin" ref={listTop} tabIndex={-1}>
              {category ? newsCategories[category as keyof typeof newsCategories] : 'Tin mới đăng'}
              <span>{query.data.total} bài</span>
            </h2>
          )}
          {grid.length > 0 ? (
            <div className={styles.grid}>
              {grid.map((news) => (
                <NewsCard key={news.id} news={news} from={search} />
              ))}
            </div>
          ) : query.data.total === 0 ? (
            <div className={styles.empty}>
              <h3>Chưa có tin trong chuyên mục này</h3>
              <p>Bài mới sẽ hiện ở đây khi Ban quản lý đăng.</p>
              <Link to="/tin-tuc">Xem tất cả tin</Link>
            </div>
          ) : null}
          <NewsPagination
            page={page}
            total={query.data.total}
            size={NEWS_PAGE_SIZE}
            params={params}
          />
        </>
      )}
    </>
  );
}

function LeadStory({ news, from }: { news: News; from: string }) {
  return (
    <article className={styles.lead}>
      <Link
        to={`/tin-tuc/${news.slug}`}
        state={{ from }}
        className={styles.leadImage}
        aria-label={news.title}
        tabIndex={-1}
      >
        {news.images[0] ? (
          <Photo
            media={news.images[0]}
            alt={news.title}
            large
            priority
            ratio="16/9"
            sizes="(max-width: 899px) 100vw, 55vw"
          />
        ) : (
          <NewsArtwork category={news.category} />
        )}
      </Link>
      <div className={styles.leadText}>
        <p className={styles.cardMeta}>
          <CategoryTag news={news} />
          <span aria-hidden="true">·</span>
          <NewsDate news={news} />
        </p>
        <h2>
          <Link to={`/tin-tuc/${news.slug}`} state={{ from }}>
            {news.title}
          </Link>
        </h2>
        <p className={styles.leadExcerpt}>{news.excerpt.split(/\n{2,}/)[0]}</p>
      </div>
    </article>
  );
}

/** Khung chờ cùng bố cục với tin chính và lưới để trang không nhảy khi dữ liệu về. */
function NewsSkeleton() {
  return (
    <div role="status" aria-label="Đang tải tin làng hoa" className={styles.skeleton}>
      <div className={styles.skeletonLead} />
      <div className={styles.grid}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={styles.skeletonCard}>
            <div />
            <span />
            <span />
          </div>
        ))}
      </div>
    </div>
  );
}

export function NewsDetailPage() {
  const { slug = '' } = useParams();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '';
  const query = useQuery({
    queryKey: ['news-detail', slug],
    queryFn: ({ signal }) => getNewsDetail(slug, signal),
  });
  if (query.isPending) return <Loading label="Đang mở tin…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  const n = query.data;
  const body = n.body ?? '';
  const [cover, ...extra] = n.images;
  const updated = n.updatedAt && date(n.updatedAt) !== date(n.publishedAt);
  const state = noticeState(n);
  return (
    <>
      <title>{`${n.title} · vBloom`}</title>
      <nav className={styles.crumbs} aria-label="Đường dẫn">
        <Link to={`/tin-tuc${from}`}>Chuyện làng hoa</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/tin-tuc?chuyen-muc=${n.category}`}>{n.categoryLabel}</Link>
      </nav>
      <article className={styles.article}>
        <header className={styles.articleHead}>
          <p className={styles.cardMeta}>
            <CategoryTag news={n} />
            {n.pinned && <span className={styles.flag}>Tin ghim</span>}
            {n.scope === 'internal' && <span className={styles.flag}>Nội bộ làng nghề</span>}
          </p>
          <h1>{n.title}</h1>
          <p className={styles.byline}>
            <span>{AUTHOR}</span>
            <span>
              Đăng <time dateTime={n.publishedAt ?? undefined}>{date(n.publishedAt)}</time>
            </span>
            {updated && (
              <span>
                Cập nhật <time dateTime={n.updatedAt}>{date(n.updatedAt)}</time>
              </span>
            )}
            <span>{readingMinutes(body)} phút đọc</span>
          </p>
          {state && (
            <div className={styles.noticeBox} data-state={state}>
              <h2>Thời gian áp dụng</h2>
              <NoticeBadge news={n} />
              {state === 'ended' && <p>Thông báo này đã kết thúc, giữ lại để tham khảo.</p>}
            </div>
          )}
        </header>
        {cover && (
          <figure className={styles.cover}>
            <Photo
              media={cover}
              alt={cover.alt || n.title}
              large
              priority
              sizes="(max-width: 1000px) 100vw, 960px"
            />
            {cover.alt && <figcaption>{cover.alt}</figcaption>}
          </figure>
        )}
        <BodyBlocks body={body} />
        <Gallery images={extra} title={n.title} />
        <footer className={styles.articleFoot}>
          <CopyLink />
          <Link to={`/tin-tuc${from}`} className={styles.back}>
            <Icon name="arrowLeft" />
            Về danh sách tin
          </Link>
        </footer>
      </article>
      <Related current={n} from={from} />
    </>
  );
}

/** Ba tin cùng chuyên mục (loại bài đang đọc) từ API danh sách. */
function Related({ current, from }: { current: News; from: string }) {
  const query = useQuery({
    queryKey: ['news', 'related', current.category],
    queryFn: ({ signal }) => listNews({ category: current.category, pageSize: 6 }, signal),
    staleTime: 60_000,
  });
  const items = (query.data?.items ?? []).filter((news) => news.id !== current.id).slice(0, 3);
  if (!items.length) return null;
  return (
    <section className={styles.related} aria-labelledby="related-title">
      <h2 id="related-title">Tin cùng chuyên mục</h2>
      <div className={styles.grid}>
        {items.map((news) => (
          <NewsCard key={news.id} news={news} from={from} />
        ))}
      </div>
    </section>
  );
}
