import { useSearchParams } from 'react-router';
import { Button, Notice, Segmented } from '../../components/ui';
import { decimal } from '../../lib/format';
import { KpiList } from '../analytics/kpi';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { farmAccess, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { replyToReview, type VerifiedReview } from './api';
import { ReviewContent } from './components';
import photos from '../quotations/photos.module.css';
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
        <section className={`${styles.panel} ${reviewStyles.summary}`} aria-label="Tổng hợp uy tín">
          <h2 data-list-title>Tổng hợp uy tín nhà vườn</h2>
          <KpiList
            layout="row"
            items={[
              {
                label: 'Điểm trung bình',
                value:
                  query.data.metrics.reviewCount > 0
                    ? `${decimal(query.data.metrics.averageRating)}★`
                    : 'Chưa có',
                note: `${query.data.metrics.reviewCount} đánh giá`,
              },
              { label: 'Đơn hoàn tất', value: query.data.metrics.completedOrdersCount },
              {
                label: 'Đã bán',
                value: query.data.metrics.totalUnitsSold.toLocaleString('vi-VN'),
              },
            ]}
          />
        </section>
      )}
      {query.data && !isOwner && (
        <Notice tone="info">
          Bạn đang đăng nhập bằng tài khoản nhân viên vườn (chỉ chủ hộ mới gửi phản hồi đánh giá).
        </Notice>
      )}
      <section className={styles.panel}>
        <h2 data-list-title>Danh sách đánh giá đã xác minh</h2>
        <div className={reviewStyles.filter}>
          <Segmented
            label="Lọc theo phản hồi"
            value={replyFilter || 'all'}
            options={[
              { value: 'all', label: 'Tất cả' },
              { value: 'unreplied', label: 'Chưa trả lời' },
              { value: 'replied', label: 'Đã trả lời' },
            ]}
            onChange={(value) => setParams(value === 'all' ? {} : { 'phan-hoi': value })}
          />
        </div>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle={replyFilter ? 'Không có đánh giá ở mục này' : 'Chưa có đánh giá nào'}
          next={
            replyFilter ? (
              <Button type="button" tone="secondary" onClick={() => setParams({})}>
                Bỏ lọc để xem tất cả
              </Button>
            ) : (
              'Đánh giá sẽ xuất hiện sau khi khách nhận các phần phân bổ đã giao.'
            )
          }
        >
          {({ items }) => (
            <ul className={reviewStyles.reviewList}>
              {items.map((review) => (
                <li key={review.id} className={`${reviewStyles.reviewCard} ${photos.large}`}>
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
    <details className={reviewStyles.replyBox}>
      <summary>Trả lời</summary>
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
