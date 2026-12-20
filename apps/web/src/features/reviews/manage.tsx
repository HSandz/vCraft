import { useSearchParams } from 'react-router';
import { StatCard } from '../../components/stat-card';
import { Button, Notice } from '../../components/ui';
import { decimal } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { farmAccess, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { replyToReview, type VerifiedReview } from './api';
import { ReviewContent } from './components';
import reviewStyles from './reviews.module.css';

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
          <div className={reviewStyles.stats}>
            <StatCard
              label="Điểm trung bình"
              icon="star"
              value={
                query.data.metrics.reviewCount > 0
                  ? `${decimal(query.data.metrics.averageRating)}★`
                  : 'Chưa có'
              }
              hint={
                query.data.metrics.reviewCount > 0
                  ? `${query.data.metrics.reviewCount} đánh giá`
                  : 'Chưa có đánh giá nào'
              }
            />
            <StatCard
              label="Đơn hoàn tất"
              icon="checkCircle"
              value={query.data.metrics.completedOrdersCount}
            />
            <StatCard
              label="Đã bán"
              icon="package"
              value={query.data.metrics.totalUnitsSold.toLocaleString('vi-VN')}
            />
          </div>
          {!isOwner && (
            <Notice tone="info">
              Bạn đang đăng nhập bằng tài khoản nhân viên vườn (chỉ chủ hộ mới gửi phản hồi đánh
              giá).
            </Notice>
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
            <ul className={reviewStyles.reviewList}>
              {items.map((review) => (
                <li key={review.id} className={reviewStyles.reviewCard}>
                  <ReviewContent review={review}>
                    {!review.vendorReply && isOwner && <ReplyForm reviewId={review.id} />}
                  </ReviewContent>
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
    <details className={reviewStyles.replyBox} open>
      <summary>Phản hồi công khai</summary>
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
    </details>
  );
}
