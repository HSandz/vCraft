import { DisputesList, DisputesPage } from '../disputes/pages';
import { useSession } from '../auth/api';
import { Link } from 'react-router';
import { ListRow, Segmented, StatusPill } from '../../components/ui';
import { date, dateTime, unitName } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { allocationStatuses, type AdminComplaint, type Allocation, type Complaint } from './api';

const stateLabel = { open: 'Đang chờ BQL xử lý', closed: 'BQL đã phản hồi' } as const;

/** Một phản ánh kèm phản hồi của BQL (nếu có); dùng ở chi tiết đơn của khách mua và BQL. */
function ComplaintItem({ complaint }: { complaint: Complaint }) {
  return (
    <li className={styles.complaint}>
      <p>
        <StatusPill status={complaint.status} label={stateLabel[complaint.status]} /> · gửi{' '}
        {dateTime(complaint.createdAt)}
      </p>
      <p>{complaint.content}</p>
      {complaint.reply && (
        <p className={styles.reply}>
          <strong>Phản hồi của BQL</strong> · {dateTime(complaint.closedAt)}
          <br />
          {complaint.reply}
        </p>
      )}
    </li>
  );
}

/**
 * Phản ánh của từng phần phân bổ trong chi tiết đơn (QT-PB-17). Khách mua gửi được khi phần và đơn chưa hủy
 * và chưa có phản ánh đang mở; BQL chỉ đọc ở đây và xử lý ở màn "Phản ánh". Nhà vườn không dùng thành phần này.
 */
export function PartComplaints({
  part,
  role,
  canSend,
}: {
  part: Allocation;
  role: 'buyer' | 'admin';
  canSend: boolean;
}) {
  const complaints = part.complaints ?? [];
  const hasOpen = complaints.some(({ status }) => status === 'open');
  const sendable = canSend && part.status !== 'cancelled' && !hasOpen;
  if (!complaints.length && !sendable) return null;
  return (
    <section
      className={styles.complaints}
      aria-label={`Phản ánh về phần của ${part.artisan?.name}`}
    >
      {complaints.length > 0 && (
        <>
          <h4>Phản ánh gửi BQL</h4>
          <ul>
            {complaints.map((complaint) => (
              <ComplaintItem key={complaint.id} complaint={complaint} />
            ))}
          </ul>
        </>
      )}
      {role === 'admin' && hasOpen && <Link to="/quan-tri/phan-anh">Xử lý ở màn Phản ánh</Link>}
      {sendable && (
        <details className={styles.fold}>
          <summary>Gửi phản ánh về phần này</summary>
          <Command
            endpoint={`/api/allocations/${part.id}/complaints`}
            label="Gửi phản ánh"
            reason="required"
            reasonField={{
              key: 'content',
              label: 'Nội dung phản ánh',
              min: 10,
              max: 1000,
              hint: 'Từ 10 đến 1.000 ký tự. Phản ánh chỉ gửi tới Ban quản lý; nhà vườn không thấy.',
            }}
            confirm="Phản ánh được gửi tới Ban quản lý và không rút lại được. Phản ánh không đổi trạng thái đơn hay phần này."
          />
        </details>
      )}
    </section>
  );
}

export function AdminComplaintsPage() {
  const role = useSession().data?.user?.role;
  if (role === 'coordinator' || role === 'finance_admin') return <DisputesPage />;
  return (
    <Protected roles={['admin']}>
      <ComplaintList />
    </Protected>
  );
}

const views = [
  { value: 'open', label: 'Đang mở' },
  { value: 'closed', label: 'Đã xử lý' },
];

function ComplaintList() {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') === 'closed' ? 'closed' : 'open';
  const query = useWorkspaceQuery<Page<AdminComplaint>>(
    `/api/admin/complaints?${new URLSearchParams({ status, page: String(page) })}`,
  );
  return (
    <Workspace title="Phản ánh của khách mua">
      <DisputesList />
      <section className={styles.panel} aria-label="Phản ánh của khách mua">
        <Segmented
          label="Hiển thị"
          value={status}
          options={views}
          onChange={(value) => setParams(value === 'open' ? {} : { 'trang-thai': value })}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle={status === 'open' ? 'Không có phản ánh đang mở' : 'Chưa có phản ánh đã xử lý'}
          next={
            status === 'open'
              ? 'Khi khách mua gửi phản ánh về một phần đơn, phản ánh sẽ hiện ở đây.'
              : 'Phản ánh đã phản hồi sẽ được lưu ở đây.'
          }
        >
          {(data) => (
            <ul className={styles.rowList}>
              {data.items.map((item) => (
                <ListRow
                  key={item.id}
                  to={`/quan-tri/don-hang/${item.orderId}`}
                  title={`${item.orderCode} · ${item.orderTitle}`}
                  meta={
                    <>
                      Khách mua {item.buyerName}
                      {item.buyerPhone && ` · ${item.buyerPhone}`} · Phần của {item.artisanName} ·{' '}
                      {item.allocationQuantity.toLocaleString('vi-VN')} {unitName[item.unit ?? '']}{' '}
                      · {allocationStatuses[item.allocationStatus ?? ''] ?? ''}
                    </>
                  }
                  statuses={<StatusPill status={item.status} label={stateLabel[item.status]} />}
                  right={
                    item.status === 'closed' ? (
                      <span>
                        <strong>Đã đóng</strong>
                        <br />
                        {date(item.closedAt)}
                      </span>
                    ) : (
                      <span>Gửi {dateTime(item.createdAt)}</span>
                    )
                  }
                  note={
                    <>
                      <p>{item.content}</p>
                      {item.reply && (
                        <p className={styles.reply}>
                          <strong>Phản hồi của BQL</strong> · {dateTime(item.closedAt)}
                          <br />
                          {item.reply}
                        </p>
                      )}
                      {item.status === 'open' && (
                        <Command
                          endpoint={`/api/admin/complaints/${item.id}/close`}
                          label="Đóng phản ánh"
                          reason="required"
                          reasonField={{
                            key: 'reply',
                            label: 'Phản hồi cho khách mua',
                            min: 3,
                            max: 1000,
                            hint: 'Khách mua đọc được phản hồi này.',
                          }}
                          body={{ version: item.version }}
                          confirm="Phản ánh được đóng kèm phản hồi bạn nhập; khách mua được báo. Không mở lại được."
                        />
                      )}
                    </>
                  }
                />
              ))}
            </ul>
          )}
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(value) =>
              setParams((old) => {
                const next = new URLSearchParams(old);
                next.set('trang', String(value));
                return next;
              })
            }
          />
        )}
      </section>
    </Workspace>
  );
}
