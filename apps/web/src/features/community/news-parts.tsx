import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { InkIllustration } from '../../components/ornament';
import { Photo } from '../../components/ui';
import { date } from '../../lib/format';
import type { News } from './api';
import {
  effectiveLine,
  excerptLead,
  isNotice,
  noticeState,
  parseBody,
  relativeDate,
} from './news-format';
import styles from './news.module.css';

/** Tên chuyên mục bằng chữ màu dịu đặt cạnh ngày đăng (TK-32). */
export function CategoryTag({ news }: { news: Pick<News, 'category' | 'categoryLabel'> }) {
  return (
    <span className={styles.tag} data-category={news.category}>
      {news.categoryLabel}
    </span>
  );
}

/** TK-32: hiệu lực là một dòng chữ gọn, màu --leaf khi đang áp dụng, không pill. */
export function NoticeBadge({ news, now }: { news: News; now?: Date }) {
  const state = noticeState(news, now);
  if (!state) return null;
  return (
    <p className={styles.notice} data-state={state}>
      {effectiveLine(news, now)}
    </p>
  );
}

export function NewsDate({ news }: { news: Pick<News, 'publishedAt'> }) {
  if (!news.publishedAt) return null;
  return (
    <time dateTime={news.publishedAt} title={date(news.publishedAt)}>
      {relativeDate(news.publishedAt)}
    </time>
  );
}

export function NewsArtwork({ category }: { category: string }) {
  const name =
    category === 'lich-cup-dien-nuoc'
      ? 'lamp-post'
      : category === 'gia-vat-tu'
        ? 'night-market'
        : category === 'thoi-tiet-sau-benh'
          ? 'greenhouse'
          : 'kraft-bunch';
  return (
    <div className={styles.artwork} aria-hidden="true">
      <InkIllustration name={name} size={112} />
    </div>
  );
}

/** Thẻ trong lưới: ảnh 3:2, thẻ chuyên mục, ngày tương đối, tiêu đề và hai dòng trích. */
export function NewsCard({ news, from = '' }: { news: News; from?: string }) {
  const ended = noticeState(news) === 'ended';
  const calendarDate =
    news.category === 'lich-cup-dien-nuoc' ? (news.effectiveFrom ?? news.publishedAt) : null;
  const parsedDay = calendarDate ? new Date(calendarDate) : null;
  const validCal = parsedDay && !Number.isNaN(parsedDay.getTime());
  return (
    <article className={`${styles.card} ${ended ? styles.ended : ''}`}>
      <div className={styles.cardImage} aria-hidden="true">
        {news.images[0] ? (
          <Photo
            media={news.images[0]}
            alt={news.title}
            mobileMedium
            ratio="3/2"
            sizes={CARD_SIZES}
          />
        ) : (
          <NewsArtwork category={news.category} />
        )}
        {validCal && (
          <div className={styles.calendarBadge}>
            <span>Tháng {parsedDay.getUTCMonth() + 1}</span>
            <strong>{String(parsedDay.getUTCDate()).padStart(2, '0')}</strong>
          </div>
        )}
      </div>
      <div className={styles.cardBody}>
        <p className={styles.cardMeta}>
          <CategoryTag news={news} />
          <span aria-hidden="true">·</span>
          <NewsDate news={news} />
        </p>
        <h3>
          <Link to={`/tin-tuc/${news.slug}`} state={{ from }}>
            {news.title}
          </Link>
        </h3>
        <NoticeBadge news={news} />
        <p className={styles.cardExcerpt}>{excerptLead(news.excerpt)}</p>
      </div>
    </article>
  );
}

export const CARD_SIZES = '(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 30vw';

/** Mục gọn của dải "Cần biết tuần này": tiêu đề và dòng hiệu lực trên hàng kẻ ngang (TK-32). */
export function StripCard({ news, from = '' }: { news: News; from?: string }) {
  return (
    <article className={styles.stripCard} data-category={news.category}>
      <h3>
        <Link to={`/tin-tuc/${news.slug}`} state={{ from }}>
          {news.title}
        </Link>
      </h3>
      <NoticeBadge news={news} />
    </article>
  );
}

/** Thân bài văn bản thuần dựng thành đoạn, tiêu đề phụ, danh sách và trích dẫn bằng text node. */
export function BodyBlocks({ body }: { body: string }) {
  return (
    <div className={styles.body}>
      {parseBody(body).map((block, index) => {
        switch (block.type) {
          case 'h2':
            return <h2 key={index}>{block.text}</h2>;
          case 'h3':
            return <h3 key={index}>{block.text}</h3>;
          case 'ul':
            return (
              <ul key={index}>
                {block.items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            );
          case 'quote':
            return <blockquote key={index}>{block.text}</blockquote>;
          default:
            return <p key={index}>{block.text}</p>;
        }
      })}
    </div>
  );
}

/** Bộ ảnh nhỏ cuối bài; bấm một ảnh mở bản lớn trong hộp thoại, Escape đóng và trả focus. */
export function Gallery({ images, title }: { images: News['images']; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open !== null && !element.open) element.showModal();
    if (open === null && element.open) element.close();
  }, [open]);
  if (!images.length) return null;
  const current = open === null ? null : images[open];
  return (
    <section className={styles.gallery} aria-label="Ảnh trong bài">
      <ul>
        {images.map((image, index) => (
          <li key={image.id}>
            <button
              type="button"
              aria-label={`Xem ảnh lớn: ${image.alt || title}`}
              onClick={(event) => {
                opener.current = event.currentTarget;
                setOpen(index);
              }}
            >
              <Photo media={image} alt={image.alt || title} ratio="3/2" />
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        className={styles.lightbox}
        aria-labelledby={titleId}
        onClose={() => {
          setOpen(null);
          opener.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(null);
        }}
      >
        <p id={titleId} className={styles.lightboxTitle}>
          {current?.alt || title}
        </p>
        {current && <Photo media={current} alt={current.alt || title} large eager sizes="90vw" />}
        <button type="button" className={styles.lightboxClose} onClick={() => setOpen(null)}>
          <Icon name="close" />
          <span>Đóng</span>
        </button>
      </dialog>
    </section>
  );
}

/** Sao chép địa chỉ bài viết, có xác nhận bằng chữ cho người dùng và trình đọc màn hình. */
export function CopyLink() {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setState('done');
    } catch {
      setState('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 4000);
  }
  return (
    <div className={styles.copy}>
      <button type="button" onClick={() => void copy()}>
        <Icon name={state === 'done' ? 'check' : 'link'} />
        Sao chép liên kết
      </button>
      <span role="status">
        {state === 'done' && 'Đã sao chép liên kết.'}
        {state === 'failed' && 'Không sao chép được. Hãy chọn địa chỉ trên thanh trình duyệt.'}
      </span>
    </div>
  );
}

/** Phân trang bằng liên kết thật; nút trước/sau bị tắt là chữ thường, không phải liên kết. */
export function NewsPagination({
  page,
  total,
  size,
  params,
}: {
  page: number;
  total: number;
  size: number;
  params: URLSearchParams;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  const target = (value: number) => {
    const next = new URLSearchParams(params);
    if (value > 1) next.set('trang', String(value));
    else next.delete('trang');
    const query = next.toString();
    return { search: query ? `?${query}` : '' };
  };
  const numbers = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (n) => n === 1 || n === pages || Math.abs(n - page) <= 1,
  );
  return (
    <nav className={styles.pagination} aria-label="Phân trang tin">
      {page > 1 ? (
        <Link to={target(page - 1)} rel="prev" preventScrollReset>
          <Icon name="arrowLeft" />
          Trang trước
        </Link>
      ) : (
        <span className={styles.pageOff}>
          <Icon name="arrowLeft" />
          Trang trước
        </span>
      )}
      <ol>
        {numbers.map((n, index) => (
          <li key={n}>
            {index > 0 && n - numbers[index - 1]! > 1 && (
              <span className={styles.gap} aria-hidden="true">
                …
              </span>
            )}
            <Link
              to={target(n)}
              aria-current={n === page ? 'page' : undefined}
              aria-label={`Trang ${n}`}
              preventScrollReset
            >
              {n}
            </Link>
          </li>
        ))}
      </ol>
      {page < pages ? (
        <Link to={target(page + 1)} rel="next" preventScrollReset>
          Trang sau
          <span className={styles.flip}>
            <Icon name="arrowLeft" />
          </span>
        </Link>
      ) : (
        <span className={styles.pageOff}>
          Trang sau
          <span className={styles.flip}>
            <Icon name="arrowLeft" />
          </span>
        </span>
      )}
    </nav>
  );
}

export { isNotice };
