import { useId, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icons';
import { date } from '../../lib/format';
import type { HomeReviewSummary } from './api';
import styles from './home.module.css';

/** Bỏ ngoặc kép thừa ở đầu/cuối nếu khách tự gõ để không bị lặp hai lớp dấu ngoặc trên thẻ. */
export function normalizeReviewQuote(comment: string): string {
  return comment
    .trim()
    .replace(/^[“”"']+|[“”"']+$/gu, '')
    .trim();
}

/** Lấy hai chữ cái đại diện từ họ tên người mua cho huy hiệu chân thẻ. */
export function buyerInitials(name: string): string {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return 'K';
  if (words.length === 1) return words[0]!.slice(0, 2).toLocaleUpperCase('vi-VN');
  const first = words[0]![0] ?? '';
  const last = words[words.length - 1]![0] ?? '';
  return `${first}${last}`.toLocaleUpperCase('vi-VN');
}

function ReviewCard({
  review: r,
  index,
  total,
  duplicate = false,
}: {
  review: HomeReviewSummary;
  index: number;
  total: number;
  duplicate?: boolean;
}) {
  const stars = Math.max(0, Math.min(5, Math.round(r.overallRating)));
  return (
    <article
      className={styles.reviewCard}
      role={duplicate ? undefined : 'group'}
      aria-roledescription={duplicate ? undefined : 'slide'}
      aria-label={duplicate ? undefined : `${index + 1} / ${total}`}
    >
      <span className={styles.reviewBackdropQuote} aria-hidden="true">
        ”
      </span>
      <div className={styles.reviewCardTop}>
        <span className={styles.rating}>
          <span className={styles.stars} aria-hidden="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className={n <= stars ? styles.starFilled : styles.starEmpty}>
                <Icon name="star" />
              </span>
            ))}
          </span>
          {!duplicate && <span className={styles.srOnly}>Chấm </span>}
          {r.overallRating}/5
        </span>
        <time className={styles.reviewDate} dateTime={r.createdAt}>
          {date(r.createdAt)}
        </time>
      </div>
      <blockquote className={styles.reviewQuote}>
        <span className={styles.quoteMark} aria-hidden="true">
          “
        </span>
        {normalizeReviewQuote(r.comment)}
        <span className={styles.quoteMark} aria-hidden="true">
          ”
        </span>
      </blockquote>
      <footer className={styles.reviewFooter}>
        <span className={styles.reviewAvatar} aria-hidden="true">
          {buyerInitials(r.buyerName)}
        </span>
        <div className={styles.reviewMeta}>
          <strong className={styles.reviewAuthor}>{r.buyerName}</strong>
          <span className={styles.reviewFarmLine}>
            về{' '}
            {duplicate ? (
              <span className={styles.reviewFarmText}>{r.artisan.name}</span>
            ) : (
              <Link className={styles.reviewFarmLink} to={`/nha-vuon/${r.artisan.slug}`}>
                {r.artisan.name}
              </Link>
            )}
          </span>
        </div>
      </footer>
    </article>
  );
}

export function HomeReviewCarousel({ reviews }: { reviews: HomeReviewSummary[] }) {
  const headingId = useId();

  const total = reviews.length;
  if (total === 0) return null;

  const shouldMarquee = total >= 2;
  const marqueeStyle = {
    '--review-count': total,
  } as CSSProperties;

  return (
    <div
      className={styles.reviewCarousel}
      role="region"
      aria-roledescription="carousel"
      aria-labelledby={headingId}
    >
      <div className={`${styles.wrap} ${styles.reviewHeader}`}>
        <div>
          <h2 id={headingId}>Khách kể lại</h2>
          <p className={styles.reviewLead}>
            Những lời nhắn từ người đã mua hoa và ghé thăm vườn Tây Tựu.
          </p>
        </div>
      </div>

      <div className={styles.reviewStage}>
        <div
          className={`${styles.reviewMarquee} ${shouldMarquee ? styles.reviewMarqueeAnimated : ''}`.trim()}
          style={marqueeStyle}
        >
          <div className={styles.reviewGroup}>
            {reviews.map((r, index) => (
              <ReviewCard key={r.id} review={r} index={index} total={total} />
            ))}
          </div>
          {shouldMarquee && (
            <div className={`${styles.reviewGroup} ${styles.reviewGroupClone}`} aria-hidden="true">
              {reviews.map((r, index) => (
                <ReviewCard
                  key={`clone-${r.id}`}
                  review={r}
                  index={index}
                  total={total}
                  duplicate
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
