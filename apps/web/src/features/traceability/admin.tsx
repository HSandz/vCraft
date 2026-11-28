import { MODERATOR_ROLES } from '../auth/api';
import { Link } from 'react-router';
import { ListRow, StatusPill } from '../../components/ui';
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
    <Protected roles={[...MODERATOR_ROLES]}>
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
  const statusMap: Record<string, string> = batchStatuses;
  const chips = [
    ...(search
      ? [
          {
            key: 'q',
            label: `Từ khóa: ${search}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('tim');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
    ...(status
      ? [
          {
            key: 'status',
            label: `Trạng thái: ${statusMap[status] ?? status}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('trang-thai');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
  ];
  return (
    <Workspace title="Quản lý lô">
      <section className={styles.panel}>
        <h2>Danh sách lô hoa</h2>
        <ListFilters
          search={search}
          initialStatus={status}
          statuses={batchStatuses}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(values, options) => {
            setParams(
              {
                tim: String(values.get('q') ?? '')
                  .trim()
                  .slice(0, 60),
                'trang-thai': String(values.get('status') ?? ''),
              },
              options,
            );
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không tìm thấy lô"
          next="Thử tìm theo tên hoặc mã lô, hoặc đổi trạng thái."
        >
          {({ items }) => (
            <ul className={styles.rowList}>
              {items.map((item) => (
                <ListRow
                  key={item.id}
                  title={item.name}
                  meta={
                    <>
                      {item.artisanName} · {item.productName}
                    </>
                  }
                  statuses={<StatusPill status={item.status} label={batchStatuses[item.status]} />}
                  action={<Link to={`/lo/${item.code}`}>Xem trang truy xuất {item.code}</Link>}
                  note={
                    <>
                      {item.status === 'revoked' && <p>Lý do thu hồi: {item.revokeReason}</p>}
                      {['published', 'closed'].includes(item.status) && (
                        <details className={styles.fold}>
                          <summary>Thu hồi lô</summary>
                          <Command
                            endpoint={`${root}/${item.id}/revoke`}
                            label="Xác nhận thu hồi"
                            danger
                            reason="required"
                            confirm={`Lô chuyển sang trạng thái Đã thu hồi kèm lý do bạn nhập. Có thể đảo lại bằng "Khôi phục lô".`}
                          />
                        </details>
                      )}
                      {item.status === 'revoked' && (
                        <Command endpoint={`${root}/${item.id}/restore`} label="Khôi phục lô" />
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
