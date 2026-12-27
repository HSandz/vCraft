import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDelayedFlag } from '../../lib/use-delayed-flag';
import { Button, Empty, ErrorState, Loading, Pagination, StatusPill } from '../../components/ui';
import { Chip } from '../../components/design';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { date, decimal } from '../../lib/format';
import { WorkspaceFileInput } from '../workspace/file-input';
import { Control, Feedback, useWrite } from '../workspace/forms';
import {
  createVerifiedReview,
  getArtisanReviews,
  uploadReviewImages,
  type VerifiedReview,
} from './api';
import styles from './reviews.module.css';

const STAR_OPTIONS = [5, 4, 3, 2, 1];

export function ReviewForm({
  allocationId,
  retailOrderId,
  tourBookingId,
  artisanName,
}: {
  allocationId?: string;
  retailOrderId?: string;
  tourBookingId?: string;
  artisanName: string;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [uploadWarning, setUploadWarning] = useState<string | null>(null);
  const write = useWrite(
    async (values: FormData) => {
      setUploadWarning(null);
      const created = await createVerifiedReview({
        allocationId,
        retailOrderId,
        tourBookingId,
        overallRating: Number(values.get('overallRating') || 5),
        freshnessRating: Number(values.get('freshnessRating') || 5),
        packagingRating: Number(values.get('packagingRating') || 5),
        timelinessRating: Number(values.get('timelinessRating') || 5),
        comment: String(values.get('comment') ?? '').trim() || null,
      });
      const files = values
        .getAll('files')
        .filter((f): f is File => f instanceof File && f.size > 0);
      if (files.length > 0) {
        try {
          await uploadReviewImages(created.id, files);
        } catch {
          setUploadWarning('Đánh giá đã được lưu nhưng một số ảnh chưa tải lên được.');
        }
      }
      return created;
    },
    () => {
      void client.invalidateQueries({ queryKey: ['artisan-reviews'] });
      void client.invalidateQueries({ queryKey: ['artisan'] });
    },
  );

  if (write.isSuccess) {
    return (
      <div className={styles.formBox} role="status">
        <strong>
          Cảm ơn bạn đã gửi đánh giá {write.data.overallRating}★ cho {artisanName}.
        </strong>
        {uploadWarning && <p>{uploadWarning}</p>}
      </div>
    );
  }

  return (
    <div className={styles.formBox}>
      {!open ? (
        <div>
          <Button type="button" tone="secondary" onClick={() => setOpen(true)}>
            Đánh giá nhà vườn
          </Button>
        </div>
      ) : (
        <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
          <h3>Đánh giá thực tế từ đơn đã giao · {artisanName}</h3>
          <div className={styles.ratingGrid}>
            <Control
              errors={write.fields}
              disabled={write.isPending}
              as="select"
              name="overallRating"
              label="Đánh giá chung"
              defaultValue="5"
              required
            >
              {STAR_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}★
                </option>
              ))}
            </Control>
            <Control
              errors={write.fields}
              disabled={write.isPending}
              as="select"
              name="freshnessRating"
              label="Độ tươi hoa"
              defaultValue="5"
              required
            >
              {STAR_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}★
                </option>
              ))}
            </Control>
            <Control
              errors={write.fields}
              disabled={write.isPending}
              as="select"
              name="packagingRating"
              label="Đóng gói"
              defaultValue="5"
              required
            >
              {STAR_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}★
                </option>
              ))}
            </Control>
            <Control
              errors={write.fields}
              disabled={write.isPending}
              as="select"
              name="timelinessRating"
              label="Đúng hẹn"
              defaultValue="5"
              required
            >
              {STAR_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}★
                </option>
              ))}
            </Control>
          </div>
          <Control
            errors={write.fields}
            disabled={write.isPending}
            as="textarea"
            name="comment"
            label="Nhận xét về chất lượng hoa và giao nhận"
            maxLength={1500}
            placeholder="Ví dụ: Hoa tươi đúng nụ, bó gọn gàng, giao đúng giờ hẹn..."
          />
          <WorkspaceFileInput
            label="Ảnh thực tế khi nhận hàng (tối đa 5 ảnh, tùy chọn)"
            errors={write.fields}
            disabled={write.isPending}
            multiple
            hint="JPEG, PNG hoặc WebP."
          />
          <Feedback error={write.error} />
          <div className={styles.filterBar}>
            <Button disabled={write.isPending}>
              {write.isPending ? 'Đang gửi…' : 'Gửi đánh giá'}
            </Button>
            <Button
              type="button"
              tone="quiet"
              disabled={write.isPending}
              onClick={() => setOpen(false)}
            >
              Hủy
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function StorefrontReviews({ slug, preview = false }: { slug: string; preview?: boolean }) {
  const [expanded, setExpanded] = useState(!preview);
  const [rating, setRating] = useState<number | null>(null);
  const [withPhotos, setWithPhotos] = useState(false);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['artisan-reviews', slug, rating, withPhotos, page],
    queryFn: ({ signal }) => getArtisanReviews(slug, { rating, withPhotos, page }, signal),
    placeholderData: keepPreviousData,
  });
  const updating = query.isPlaceholderData;
  const slowUpdating = useDelayedFlag(updating, 120);

  const sample = query.data?.items.find((item) => item.comment?.trim()) ?? query.data?.items[0];
  return (
    <section className={styles.reviewsSection} aria-labelledby="reviews-heading">
      <h2 id="reviews-heading">
        {preview ? 'Khách mua đánh giá nhà vườn' : 'Đánh giá từ khách mua đã giao'}
      </h2>
      {preview && query.data && query.data.reviewCount > 0 && (
        <div className={styles.previewHeader}>
          <strong>
            {decimal(query.data.averageRating)} ★ · {query.data.reviewCount} đánh giá đã xác minh
          </strong>
          <Button
            type="button"
            tone="secondary"
            aria-expanded={expanded}
            onClick={() => {
              setRating(null);
              setWithPhotos(false);
              setPage(1);
              setExpanded(!expanded);
            }}
          >
            {expanded ? 'Thu gọn đánh giá' : 'Xem tất cả đánh giá'}
          </Button>
        </div>
      )}
      {query.isPending ? (
        <Loading label="Đang tải đánh giá…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.data.reviewCount === 0 ? (
        <Empty compact title="Chưa có đánh giá">
          Đánh giá mới sẽ hiển thị sau khi khách nhận đơn hàng thành công.
        </Empty>
      ) : !expanded && sample ? (
        <article className={styles.reviewCard}>
          <ReviewContent review={sample} />
        </article>
      ) : (
        <>
          <div className={styles.summaryGrid}>
            <div className={styles.scoreBig}>
              <span className={styles.scoreValue}>{decimal(query.data.averageRating)}★</span>
              <span>{query.data.reviewCount} đánh giá đã xác minh</span>
            </div>
            <div className={styles.histogram} aria-label="Phân bổ số sao">
              {(['5', '4', '3', '2', '1'] as const).map((star) => {
                const count = query.data.distribution[star] ?? 0;
                const pct = Math.round((count / query.data.reviewCount) * 100);
                return (
                  <div key={star} className={styles.histRow}>
                    <span>{star}★</span>
                    <span className={styles.histBar}>
                      <span className={styles.histFill} style={{ width: `${pct}%` }} />
                    </span>
                    <span>{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className={styles.filterBar} role="group" aria-label="Lọc đánh giá">
            <Chip
              selected={rating === null}
              onClick={() => {
                setRating(null);
                setPage(1);
              }}
            >
              Tất cả
            </Chip>
            {[5, 4, 3, 2, 1].map((s) => (
              <Chip
                key={s}
                selected={rating === s}
                onClick={() => {
                  setRating(rating === s ? null : s);
                  setPage(1);
                }}
              >
                {s}★
              </Chip>
            ))}
            <Chip
              selected={withPhotos}
              onClick={() => {
                setWithPhotos(!withPhotos);
                setPage(1);
              }}
            >
              Có ảnh thực tế
            </Chip>
          </div>
          {slowUpdating && (
            <p className={styles.updatingStatus} role="status">
              Đang cập nhật đánh giá…
            </p>
          )}
          {query.data.items.length ? (
            <ul
              className={styles.reviewList}
              data-updating={updating ? 'true' : undefined}
              data-slow-updating={slowUpdating ? 'true' : undefined}
              aria-busy={updating || undefined}
              inert={updating || undefined}
            >
              {query.data.items.map((item) => (
                <li key={item.id} className={styles.reviewCard}>
                  <ReviewContent review={item} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Chưa có đánh giá phù hợp">
              Đánh giá mới sẽ hiển thị sau khi khách nhận đơn hàng thành công.
            </Empty>
          )}
          <div className={styles.pagerWrap} inert={updating || undefined}>
            <Pagination
              total={query.data.total}
              size={query.data.pageSize}
              page={page}
              onPage={setPage}
            />
          </div>
        </>
      )}
    </section>
  );
}

/** Năm sao vẽ bằng ký tự, kèm nhãn chữ cho trình đọc màn hình. */
function Stars({ value }: { value: number }) {
  const full = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span className={styles.stars} role="img" aria-label={`${value} trên 5 sao`}>
      {'★'.repeat(full)}
      <span className={styles.starsOff}>{'★'.repeat(5 - full)}</span>
    </span>
  );
}

/**
 * Nội dung một đánh giá đã xác minh, dùng chung cho gian hàng công khai và trang quản lý của nhà vườn:
 * người đánh giá + sao, ngữ cảnh (đơn/vé) dạng nhãn, ba điểm thành phần, nhận xét, ảnh và khối phản hồi
 * có tiêu đề riêng. `children` là chỗ cho thao tác của nhà vườn (biểu mẫu phản hồi).
 */
export function ReviewContent({
  review,
  children,
}: {
  review: VerifiedReview;
  children?: ReactNode;
}) {
  return (
    <>
      <div className={styles.reviewHead}>
        <div className={styles.reviewWho}>
          <strong>{review.buyerName}</strong>
          <Stars value={review.overallRating} />
        </div>
        <small>{date(review.createdAt)}</small>
      </div>
      {review.contextLabel && (
        <div>
          <StatusPill status="context" label={review.contextLabel} className={styles.contextPill} />
        </div>
      )}
      <dl className={styles.subRatings} aria-label="Điểm thành phần">
        {[
          ['Độ tươi', review.freshnessRating],
          ['Đóng gói', review.packagingRating],
          ['Đúng hẹn', review.timelinessRating],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}★</dd>
          </div>
        ))}
      </dl>
      {review.comment && <p className={styles.comment}>{review.comment}</p>}
      {review.photos.length > 0 && (
        <PhotoLightbox photos={review.photos} label={`Ảnh đánh giá từ ${review.buyerName}`} />
      )}
      {review.vendorReply && (
        <div className={styles.vendorReply}>
          <div className={styles.replyHead}>
            <strong>Phản hồi từ nhà vườn</strong>
            {review.vendorRepliedAt && <small>{date(review.vendorRepliedAt)}</small>}
          </div>
          <p>{review.vendorReply}</p>
        </div>
      )}
      {children}
    </>
  );
}
