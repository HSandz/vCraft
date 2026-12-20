import { useSearchParams } from 'react-router';
import { Button, Photo } from '../../components/ui';
import { date, decimal } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { farmAccess, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { replyToReview, type VerifiedReview } from './api';

interface FarmReviewsResponse extends Page<VerifiedReview> {
  metrics: {
    averageRating: number;
    reviewCount: number;
    completedOrdersCount: number;
    totalUnitsSold: number;
    onTimeDeliveryRate: number | null;
    medianResponseMinutes: number | null;
  };
}

export function ArtisanReviewsPage() {
  return (
    <Protected farm={{}}>
      <FarmReviews />
    </Protected>
  );
}

function FarmReviews() {
  const user = useSession().data?.user;
  const isOwner = farmAccess(user, { owner: true });
  const { params, setParams, page } = useListParams();
  const replyFilter = params.get('phan-hoi') ?? '';
  const filter = new URLSearchParams({ page: String(page) });
  if (replyFilter) filter.set('reply', replyFilter);
  const query = useWorkspaceQuery<FarmReviewsResponse>(`/api/my/reviews?${filter}`);

  return (
    <Workspace title="Đánh giá của khách mua">
      {query.data && (
        <section className={styles.panel}>
          <h2>Tổng hợp uy tín nhà vườn</h2>
          <p>
            Điểm trung bình:{' '}
            <strong>
              {query.data.metrics.reviewCount > 0
                ? `${decimal(query.data.metrics.averageRating)}★ (${query.data.metrics.reviewCount} đánh giá)`
                : 'Chưa có đánh giá'}
            </strong>{' '}
            · Đơn hoàn tất: <strong>{query.data.metrics.completedOrdersCount}</strong> · Đã bán:{' '}
            <strong>{query.data.metrics.totalUnitsSold.toLocaleString('vi-VN')}</strong>
          </p>
          {!isOwner && (
            <p>
              Bạn đang đăng nhập bằng tài khoản nhân viên vườn (chỉ chủ hộ mới gửi phản hồi đánh
              giá).
            </p>
          )}
        </section>
      )}
      <section className={styles.panel}>
        <h2>Danh sách đánh giá đã xác minh</h2>
        <ListFilters
          initialStatus={replyFilter}
          statuses={{ unreplied: 'Chưa phản hồi', replied: 'Đã phản hồi' }}
          chips={
            replyFilter
              ? [
                  {
                    key: 'reply',
                    label: replyFilter === 'unreplied' ? 'Chưa phản hồi' : 'Đã phản hồi',
                    onRemove: () => setParams({}),
                  },
                ]
              : []
          }
          onClear={() => setParams({})}
          onFilter={(data, options) => {
            const next = new URLSearchParams();
            if (data.get('status')) next.set('phan-hoi', String(data.get('status')));
            setParams(next, options);
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Chưa có đánh giá nào"
          next="Đánh giá sẽ xuất hiện sau khi khách nhận các phần phân bổ đã giao."
        >
          {({ items }) => (
            <ul className={styles.list}>
              {items.map((review) => (
                <li key={review.id}>
                  <h3>
                    {review.buyerName} · {review.overallRating}★ · {date(review.createdAt)}
                  </h3>
                  {review.contextLabel && <p>{review.contextLabel}</p>}
                  <p>
                    Độ tươi {review.freshnessRating}★ · Đóng gói {review.packagingRating}★ · Đúng
                    hẹn {review.timelinessRating}★
                  </p>
                  {review.comment && <p>{review.comment}</p>}
                  {review.photos.length > 0 && (
                    <div className={styles.mediaGrid}>
                      {review.photos.map((photo, idx) => (
                        <Photo key={photo.id} media={photo} alt={`Ảnh đánh giá ${idx + 1}`} />
                      ))}
                    </div>
                  )}
                  {review.vendorReply ? (
                    <p>
                      <strong>Phản hồi của nhà vườn:</strong> {review.vendorReply}
                    </p>
                  ) : isOwner ? (
                    <ReplyForm reviewId={review.id} />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(value) => {
              const next = new URLSearchParams(params);
              next.set('trang', String(value));
              setParams(next);
            }}
          />
        )}
      </section>
    </Workspace>
  );
}

function ReplyForm({ reviewId }: { reviewId: string }) {
  const [, setParams] = useSearchParams();
  const write = useWrite(
    (values: FormData) => replyToReview(reviewId, String(values.get('reply') ?? '').trim()),
    () => {
      notify.success('Đã gửi phản hồi đánh giá');
      setParams((p) => p, { replace: true });
    },
  );
  return (
    <form onSubmit={(e) => write.submit(e, new FormData(e.currentTarget))}>
      <Control
        errors={write.fields}
        disabled={write.isPending}
        as="textarea"
        name="reply"
        label="Phản hồi công khai (tối đa 1 lần)"
        required
        minLength={3}
        maxLength={1000}
      />
      <Feedback error={write.error} />
      <Button busy={write.isPending} disabled={write.isPending}>
        {write.isPending ? 'Đang gửi…' : 'Gửi phản hồi'}
      </Button>
    </form>
  );
}
