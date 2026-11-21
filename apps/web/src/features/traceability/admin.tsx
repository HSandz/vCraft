import { Link } from 'react-router';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { batchStatuses, type BatchSummary } from './manage-api';

const root = '/api/admin/batches';
type AdminBatch = BatchSummary & { artisanName: string; revokeReason: string | null };

export function AdminBatchesPage() {
  return (
    <Protected roles={['admin']}>
      <AdminBatches />
    </Protected>
  );
}
function AdminBatches() {
  const { params, setParams, page } = useListParams();
  const search = params.get('tim') ?? '';
  const status = params.get('trang-thai') ?? '';
  const filter = new URLSearchParams({ page: String(page) });
  if (status) filter.set('status', status);
  if (search) filter.set('q', search);
  const query = useWorkspaceQuery<Page<AdminBatch>>(`${root}?${filter}`);
  return (
    <Workspace title="Quản lý lô">
      <section className={styles.panel}>
        <h2>Danh sách lô hoa</h2>
        <ListFilters
          search={search}
          initialStatus={status}
          statuses={batchStatuses}
          onFilter={(values) => {
            setParams({
              tim: String(values.get('q') ?? '')
                .trim()
                .slice(0, 60),
              'trang-thai': String(values.get('status') ?? ''),
            });
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không tìm thấy lô"
          next="Thử tìm theo tên hoặc mã lô, hoặc đổi trạng thái."
        >
          {({ items }) => (
            <ul className={styles.list}>
              {items.map((item) => (
                <li key={item.id}>
                  <h3>{item.name}</h3>
                  <p>
                    {item.artisanName} · {item.productName} ·{' '}
                    <strong>{batchStatuses[item.status]}</strong>
                  </p>
                  <Link to={`/lo/${item.code}`}>Xem trang truy xuất {item.code}</Link>
                  {item.status === 'revoked' && <p>Lý do thu hồi: {item.revokeReason}</p>}
                  {['published', 'closed'].includes(item.status) && (
                    <div className={styles.actions}>
                      <details>
                        <summary>Thu hồi lô</summary>
                        <Command
                          endpoint={`${root}/${item.id}/revoke`}
                          label="Xác nhận thu hồi"
                          danger
                          reason="required"
                          confirm={`Lô chuyển sang trạng thái Đã thu hồi kèm lý do bạn nhập. Có thể đảo lại bằng "Khôi phục lô".`}
                        />
                      </details>
                    </div>
                  )}
                  {item.status === 'revoked' && (
                    <Command endpoint={`${root}/${item.id}/restore`} label="Khôi phục lô" />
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
