import { StatusPill } from '../../components/ui';
import { dateTime, money } from '../../lib/format';
import type { Page } from '../../lib/types';
import { ORDER_ADMIN_ROLES } from '../auth/api';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import type { AdminRetailOrder } from './api';
import { OrderList, OrderLoader } from './pages';

export function AdminOrdersPage() {
  return (
    <Protected roles={[...ORDER_ADMIN_ROLES]}>
      <OrderList role="admin" />
    </Protected>
  );
}
export function AdminOrderPage() {
  return (
    <Protected roles={[...ORDER_ADMIN_ROLES]}>
      <OrderLoader role="admin" />
    </Protected>
  );
}
export function AdminRetailOrdersPage() {
  return (
    <Protected roles={[...ORDER_ADMIN_ROLES]}>
      <RetailOrderList />
    </Protected>
  );
}

const retailStatuses: Record<string, string> = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận',
  preparing: 'Đang chuẩn bị',
  in_transit: 'Đang giao',
  delivered: 'Đã giao',
  completed: 'Hoàn tất',
  disputed: 'Đang khiếu nại',
  refunded: 'Đã hoàn tiền',
  cancelled: 'Đã hủy',
};

/** Đơn bán lẻ toàn làng, chỉ xem: nhà vườn xử lý đơn, BQL tra cứu khi khách hỏi. */
function RetailOrderList() {
  const { params, setParams, page } = useListParams();
  const search = params.get('tim') ?? '';
  const status = params.get('trang-thai') ?? '';
  const filter = new URLSearchParams({ page: String(page), pageSize: '20' });
  if (status) filter.set('status', status);
  if (search) filter.set('q', search);
  const query = useWorkspaceQuery<Page<AdminRetailOrder>>(`/api/admin/retail-orders?${filter}`);
  const without = (key: string) => () => {
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete('trang');
    setParams(next);
  };
  const chips = [
    ...(search ? [{ key: 'q', label: `Từ khóa: ${search}`, onRemove: without('tim') }] : []),
    ...(status
      ? [
          {
            key: 'status',
            label: `Trạng thái: ${retailStatuses[status] ?? status}`,
            onRemove: without('trang-thai'),
          },
        ]
      : []),
  ];
  return (
    <Workspace title="Đơn bán lẻ">
      <section className={styles.panel} aria-label="Đơn bán lẻ">
        <ListFilters
          search={search}
          searchPlaceholder="Mã đơn, nhà vườn, người mua"
          statuses={retailStatuses}
          initialStatus={status}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(values, options) => {
            const next = new URLSearchParams();
            const q = String(values.get('q') ?? '').trim();
            if (q) next.set('tim', q);
            if (values.get('status')) next.set('trang-thai', String(values.get('status')));
            setParams(next, options);
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Chưa tìm thấy đơn bán lẻ"
          next="Thử bỏ bộ lọc hoặc quay lại khi có đơn mới."
        >
          {({ items }) => (
            <DataTable
              label="Danh sách đơn bán lẻ"
              rows={items}
              rowKey={(order) => order.id}
              columns={[
                {
                  key: 'code',
                  header: 'Mã đơn',
                  title: true,
                  nowrap: true,
                  cell: (order) => order.code,
                },
                { key: 'farm', header: 'Nhà vườn', cell: (order) => order.farmName },
                { key: 'buyer', header: 'Người mua', cell: (order) => order.buyerName },
                {
                  key: 'total',
                  header: 'Giá trị',
                  numeric: true,
                  cell: (order) => money(Number(order.totalVnd)),
                },
                {
                  key: 'created',
                  header: 'Đặt lúc',
                  numeric: true,
                  cell: (order) => dateTime(order.createdAt),
                },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (order) => (
                    <StatusPill status={order.status} label={retailStatuses[order.status]} />
                  ),
                },
              ]}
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
