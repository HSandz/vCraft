import { useLayoutEffect, useRef } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDelayedFlag } from '../../lib/use-delayed-flag';
import { Link, useLocation, useNavigationType, useParams } from 'react-router';
import { useFilters } from '../catalog/components';
import { ErrorState, Loading, Photo } from '../../components/ui';
import { TabIndicator, TabLabel } from '../../components/tabs';
import { useTabStrip } from '../../lib/use-active-in-view';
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
  NewsScope,
  NoticeBadge,
  StripCard,
} from './news-parts';
import { Icon } from '../../components/icons';
import styles from './news.module.css';

const AUTHOR = 'Ban quản lý làng hoa Tây Tựu';
const categories = { '': 'Tất cả chuyên mục', ...newsCategories };
const issueDate = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function NewsPage() {
  const { params, update, page } = useFilters();
  const category = params.get('chuyen-muc') ?? '';
  const { stripRef, indicatorRef } = useTabStrip<HTMLDivElement>(category);
  const navigation = useNavigationType();
  const search = params.toString() ? `?${params}` : '';
  const query = useQuery({
    queryKey: ['news', 'list', params.toString()],
    queryFn: async ({ signal }) => ({ ...(await getNews(params, signal)), category, page }),
    placeholderData: keepPreviousData,
  });
  const updating = query.isPlaceholderData;
  const slowUpdating = useDelayedFlag(updating, 120);
  // Lịch và tin chính lấy từ tối đa 50 tin mới nhất mà người đọc được phép xem.
  const all = useQuery({
    queryKey: ['news', 'all'],
    queryFn: ({ signal }) => listNews({ pageSize: 50 }, signal),
    staleTime: 60_000,
  });
  const listTop = useRef<HTMLHeadingElement>(null);
  const previous = useRef({ page, category });
  useLayoutEffect(() => {
    if (updating) return;
    const last = previous.current;
    previous.current = { page, category };
    // Để nút Quay lại khôi phục vị trí đọc. Chỉ phân trang mới cuộn qua lịch.
    if (navigation !== 'POP' && page !== last.page && category === last.category) {
      listTop.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
      listTop.current?.focus({ preventScroll: true });
    }
  }, [page, category, navigation, updating]);

  const items = query.data?.items ?? [];
  // Giữ cả lịch, bài dẫn và danh sách của cùng một truy vấn trong lúc chuyển chuyên mục.
  const visibleCategory = query.data?.category ?? category;
  const showFront = query.data?.page === 1 && query.data.total > 0;
  const highlights = showFront && all.data ? weekHighlights(all.data.items, visibleCategory) : [];
  const lead =
    showFront && (visibleCategory === '' || visibleCategory === 'thong-bao-chung') && all.data
      ? leadStory(all.data.items)
      : undefined;
  const shown = new Set([...highlights, ...(lead ? [lead] : [])].map((news) => news.id));
  const grid = items.filter((news) => !shown.has(news.id));
  return (
    <>
      <title>Tin làng · vBloom</title>
      <div className={styles.masthead}>
        <div>
          <span>
            <Icon name="sprout" />
            Tây Tựu · Hà Nội
          </span>
          <span>{issueDate.format(new Date())}</span>
        </div>
        <h1>Tin làng</h1>
      </div>
      <div className={styles.filter} ref={stripRef} role="group" aria-label="Chuyên mục">
        {Object.entries(categories).map(([value, name]) => (
          <button
            type="button"
            aria-pressed={value === category}
            onClick={() => update('chuyen-muc', value)}
            key={value}
          >
            <TabLabel>{name}</TabLabel>
          </button>
        ))}
        <TabIndicator ref={indicatorRef} />
      </div>
      <div className={styles.front} inert={updating || undefined}>
        {highlights.length > 0 && (
          <section className={styles.strip} aria-labelledby="week-title">
            <h2 id="week-title">
              Lịch cần biết
              <Icon name="calendar" />
            </h2>
            <div className={styles.stripGrid}>
              {highlights.map((news) => (
                <StripCard key={news.id} news={news} from={search} />
              ))}
            </div>
          </section>
        )}
        {lead && <LeadStory news={lead} from={search} />}
      </div>
      {query.isPending ? (
        <NewsSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {(query.data.total === 0 || grid.length > 0) && (
            <h2 className={styles.listTitle} id="danh-sach-tin" ref={listTop} tabIndex={-1}>
              {visibleCategory
                ? newsCategories[visibleCategory as keyof typeof newsCategories]
                : 'Tin mới đăng'}
              <span>{slowUpdating ? 'Đang cập nhật tin…' : `${query.data.total} bài`}</span>
            </h2>
          )}
          {grid.length > 0 ? (
            <div
              className={styles.grid}
              data-updating={updating ? 'true' : undefined}
              data-slow-updating={slowUpdating ? 'true' : undefined}
              aria-busy={updating || undefined}
              inert={updating || undefined}
            >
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
          <div className={styles.pagerWrap} inert={updating || undefined}>
            <NewsPagination
              page={page}
              total={query.data.total}
              size={NEWS_PAGE_SIZE}
              params={params}
            />
          </div>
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
          <NewsScope news={news} />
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
        <Link to={`/tin-tuc${from}`} state={{ returnToList: true }}>
          Tin làng
        </Link>
        <span aria-hidden="true">/</span>
        <Link to={`/tin-tuc?chuyen-muc=${n.category}`}>{n.categoryLabel}</Link>
      </nav>
      <article className={styles.article}>
        <header className={styles.articleHead}>
          <p className={styles.cardMeta}>
            <CategoryTag news={n} />
            {n.pinned && <span className={styles.flag}>Tin ghim</span>}
            <NewsScope news={n} />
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
              sizes="(max-width: 767px) 100vw, 720px"
            />
            {cover.alt && <figcaption>{cover.alt}</figcaption>}
          </figure>
        )}
        <BodyBlocks body={body} />
        <Gallery images={extra} title={n.title} />
        <footer className={styles.articleFoot}>
          <CopyLink internal={n.scope === 'internal'} />
          <Link to={`/tin-tuc${from}`} state={{ returnToList: true }} className={styles.back}>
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
