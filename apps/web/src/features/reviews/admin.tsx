import { MODERATOR_ROLES } from '../auth/api';
import { Photo, StatusPill } from '../../components/ui';
import { date } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import type { VerifiedReview } from './api';

const reviewStates = { published: 'Đang hiển thị', hidden: 'Đã ẩn' };

export function AdminReviewsPage() {
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <ReviewModeration />
    </Protected>
  );
}

function ReviewModeration() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? '';
  const filter = new URLSearchParams({ page: String(page) });
  if (status) filter.set('status', status);
  const query = useWorkspaceQuery<Page<VerifiedReview>>(`/api/admin/reviews?${filter}`);

  return (
    <Workspace title="Kiểm duyệt đánh giá">
      <section className={styles.panel}>
        <h2>Danh sách đánh giá</h2>
        <ListFilters
          initialStatus={status}
          statuses={reviewStates}
          chips={
            status
              ? [
                  {
                    key: 'status',
                    label: reviewStates[status as keyof typeof reviewStates] ?? status,
                    onRemove: () => setParams({}),
                  },
                ]
              : []
          }
          onClear={() => setParams({})}
          onFilter={(data, options) => {
            const next = new URLSearchParams();
            if (data.get('status')) next.set('trang-thai', String(data.get('status')));
            setParams(next, options);
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không có đánh giá"
        >
          {({ items }) => (
            <ul className={styles.list}>
              {items.map((review) => (
                <li key={review.id}>
                  <div>
                    <strong>
                      {review.artisan?.name ?? 'Nhà vườn'} · {review.buyerName} ·{' '}
                      {review.overallRating}★
                    </strong>{' '}
                    <StatusPill status={review.status} label={reviewStates[review.status]} /> ·{' '}
                    {date(review.createdAt)}
                  </div>
                  {review.contextLabel && <p>{review.contextLabel}</p>}
                  {review.comment && <p>{review.comment}</p>}
                  {review.photos.length > 0 && (
                    <div className={styles.mediaGrid}>
                      {review.photos.map((photo, idx) => (
                        <Photo key={photo.id} media={photo} alt={`Ảnh đánh giá ${idx + 1}`} />
                      ))}
                    </div>
                  )}
                  {review.moderationReason && (
                    <p>
                      <strong>Lý do kiểm duyệt gần nhất:</strong> {review.moderationReason}
                    </p>
                  )}
                  {review.status === 'published' ? (
                    <Command
                      endpoint={`/api/admin/reviews/${review.id}/moderate`}
                      body={{ status: 'hidden' }}
                      reason="required"
                      danger
                      label="Ẩn đánh giá"
                      confirm="Đánh giá sẽ bị ẩn khỏi trang nhà vườn và không còn tính vào điểm trung bình."
                    />
                  ) : (
                    <Command
                      endpoint={`/api/admin/reviews/${review.id}/moderate`}
                      body={{ status: 'published' }}
                      reason="required"
                      label="Khôi phục đánh giá"
                      confirm="Đánh giá sẽ hiển thị lại công khai và tính vào điểm trung bình."
                    />
                  )}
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
