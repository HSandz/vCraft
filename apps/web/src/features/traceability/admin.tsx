import { Icon } from '../../components/icons';
import local from './admin.module.css';
import { MODERATOR_ROLES } from '../auth/api';
import { StatusPill } from '../../components/ui';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { ActionMenu } from '../workspace/action-menu';
import { Command } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { batchStatuses, type BatchSummary } from './manage-api';

const root = '/api/admin/batches';
type AdminBatch = BatchSummary & {
  artisanName: string;
  revokeReason: string | null;
  affectedRetail: number;
  affectedWholesale: number;
};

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
        <h2 data-list-title>Danh sách lô hoa</h2>
        <ListFilters
          search={search}
          searchPlaceholder="Tên lô hoặc mã lô…"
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
            <DataTable
              label="Danh sách lô hoa"
              rows={items}
              rowKey={(item) => item.id}
              columns={[
                {
                  key: 'name',
                  header: 'Lô hoa',
                  title: true,
                  cell: (item) => (
                    <>
                      {item.name}
                      <span className={`${styles.tableMeta} ${local.code}`}>
                        <span className={local.srOnly}>Xem trang truy xuất </span>
                        {item.code}
                        <Icon name="link" />
                      </span>
                    </>
                  ),
                },
                { key: 'farm', header: 'Nhà vườn', cell: (item) => item.artisanName },
                { key: 'product', header: 'Sản phẩm', cell: (item) => item.productName },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (item) => (
                    <>
                      <StatusPill status={item.status} label={batchStatuses[item.status]} />
                      {item.affectedRetail + item.affectedWholesale > 0 && (
                        <span className={styles.tableMeta}>
                          Đang thực hiện · {item.affectedRetail} đơn lẻ, {item.affectedWholesale}{' '}
                          đơn sỉ
                        </span>
                      )}
                      {item.revokeReason && (
                        <span className={styles.tableMeta}>Lý do thu hồi: {item.revokeReason}</span>
                      )}
                    </>
                  ),
                },
              ]}
              rowHref={(item) => `/lo/${item.code}`}
              rowActions={(item) => (
                <ActionMenu compact context={item.code}>
                  {['published', 'closed'].includes(item.status) && (
                    <Command
                      endpoint={`${root}/${item.id}/revoke`}
                      icon="linkOff"
                      label="Thu hồi lô"
                      danger
                      reason="required"
                      confirm={`Thu hồi lô ${item.code} sẽ ẩn trang QR và tạm dừng giao cho ${item.affectedRetail} đơn lẻ, ${item.affectedWholesale} đơn sỉ liên quan. Các bên nhận được thông báo. Ban quản lý có thể khôi phục lô.`}
                    />
                  )}
                  {item.status === 'revoked' && (
                    <Command endpoint={`${root}/${item.id}/restore`} label="Khôi phục lô" />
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
