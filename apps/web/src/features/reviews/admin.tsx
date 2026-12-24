import { useState } from 'react';
import { MODERATOR_ROLES } from '../auth/api';
import { StatusPill } from '../../components/ui';
import { Icon } from '../../components/icons';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { ActionMenu } from '../workspace/action-menu';
import { date } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import type { VerifiedReview } from './api';
import local from './admin.module.css';

const reviewStates = { published: 'Đang hiển thị', hidden: 'Đã ẩn' };

export function AdminReviewsPage() {
  return (
    <Protected roles={[...MODERATOR_ROLES]}>
      <ReviewModeration />
    </Protected>
  );
}

/** Bình luận cắt gọn để thẻ ngắn; người kiểm duyệt vẫn mở đọc đủ được. */
function Comment({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className={open ? local.full : local.comment}>{text}</p>
      {text.length > 120 && (
        <button
          type="button"
          className={local.more}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Thu gọn' : 'Đọc đủ'}
        </button>
      )}
    </>
  );
}

function ReviewModeration() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? 'published';
  const filter = new URLSearchParams({ page: String(page) });
  if (status && status !== 'tat-ca') filter.set('status', status);
  const query = useWorkspaceQuery<Page<VerifiedReview>>(`/api/admin/reviews?${filter}`);

  return (
    <Workspace title="Kiểm duyệt đánh giá">
      <section className={styles.panel}>
        <h2 data-list-title>Danh sách đánh giá</h2>
        <ListFilters
          initialStatus={status === 'tat-ca' ? '' : status}
          statuses={reviewStates}
          chips={
            status !== 'tat-ca'
              ? [
                  {
                    key: 'status',
                    label: reviewStates[status as keyof typeof reviewStates] ?? status,
                    onRemove: () => setParams({ 'trang-thai': 'tat-ca' }),
                  },
                ]
              : []
          }
          onClear={() => setParams({ 'trang-thai': 'tat-ca' })}
          onFilter={(data, options) => {
            const next = new URLSearchParams();
            next.set('trang-thai', String(data.get('status') || 'tat-ca'));
            setParams(next, options);
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không có đánh giá"
        >
          {({ items }) => (
            <DataTable
              label="Danh sách đánh giá"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                {
                  key: 'farm',
                  header: 'Nhà vườn',
                  title: true,
                  cell: (item) => (
                    <>
                      {item.artisan?.name ?? 'Nhà vườn'}
                      <span className={styles.tableMeta}>
                        {item.buyerName}, {date(item.createdAt)}
                      </span>
                    </>
                  ),
                },
                {
                  key: 'content',
                  header: 'Đánh giá',
                  bare: true,
                  cell: (item) => (
                    <div className={local.review}>
                      <div className={local.text}>
                        <span
                          className={local.stars}
                          role="img"
                          aria-label={`${item.overallRating} trên 5 sao`}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <span key={n} data-on={n <= item.overallRating || undefined}>
                              <Icon name="star" />
                            </span>
                          ))}
                        </span>
                        {item.contextLabel && (
                          <span className={styles.tableMeta}>{item.contextLabel}</span>
                        )}
                        {item.comment && <Comment text={item.comment} />}
                        {item.moderationReason && (
                          <span className={styles.tableMeta}>
                            Lý do kiểm duyệt: {item.moderationReason}
                          </span>
                        )}
                      </div>
                      {item.photos.length > 0 && (
                        <PhotoLightbox photos={item.photos} label="Ảnh đánh giá" />
                      )}
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (item) => (
                    <StatusPill status={item.status} label={reviewStates[item.status]} />
                  ),
                },
              ]}
              rowActions={(item) => (
                <ActionMenu compact context={`đánh giá của ${item.buyerName}`}>
                  {item.status === 'published' ? (
                    <Command
                      endpoint={`/api/admin/reviews/${item.id}/moderate`}
                      body={{ status: 'hidden' }}
                      reason="required"
                      danger
                      icon="eyeOff"
                      label="Ẩn đánh giá"
                      confirm="Đánh giá sẽ bị ẩn khỏi trang nhà vườn và không còn tính vào điểm trung bình."
                    />
                  ) : (
                    <Command
                      endpoint={`/api/admin/reviews/${item.id}/moderate`}
                      body={{ status: 'published' }}
                      reason="required"
                      dialogFields
                      icon="eye"
                      label="Khôi phục đánh giá"
                      confirm="Đánh giá sẽ hiển thị lại công khai và tính vào điểm trung bình."
                    />
                  )}
                </ActionMenu>
              )}
            />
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
