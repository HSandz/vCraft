import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Checkbox } from '../../components/controls';
import { ActionLink, Empty, ListRow, StatusPill } from '../../components/ui';
import { date, money, unitName } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { requestStages } from '../quotations/api';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { PartComplaints } from './complaints';
import { ProposeReallocation, ReallocationHistory } from './reallocation';
import {
  allocationStatuses,
  orderStatuses,
  type Allocation,
  type OrderDetail,
  type OrderSummary,
} from './api';

export function BuyerOrdersPage() {
  return (
    <Protected roles={['buyer']}>
      <OrderList role="buyer" />
    </Protected>
  );
}
export function BuyerOrderPage() {
  return (
    <Protected roles={['buyer']}>
      <OrderLoader role="buyer" />
    </Protected>
  );
}

export function OrderList({
  role,
  before,
}: {
  role: 'buyer' | 'admin' | 'artisan';
  before?: ReactNode;
}) {
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? '';
  const late = params.get('tre-han') === '1';
  const [lateChecked, setLateChecked] = useSyncedState(late);
  const filter = new URLSearchParams({ page: String(page) });
  if (status) filter.set('status', status);
  if (late) filter.set('late', '1');
  const query = useWorkspaceQuery<Page<OrderSummary>>(`/api/orders?${filter}`);
  const prefix = { buyer: '/don-hang', admin: '/quan-tri/don-hang', artisan: '/quan-ly/phan-viec' }[
    role
  ];
  const title = {
    buyer: 'Đơn hàng của tôi',
    admin: 'Quản lý đơn hàng',
    artisan: 'Phần việc của nhà vườn',
  }[role];
  const chips = [
    ...(status
      ? [
          {
            key: 'status',
            label: `Trạng thái: ${orderStatuses[status as keyof typeof orderStatuses] ?? status}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('trang-thai');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
    ...(late
      ? [
          {
            key: 'late',
            label: 'Chỉ đơn trễ hạn',
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('tre-han');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
  ];
  return (
    <Workspace title={title}>
      {before}
      <section className={styles.panel} aria-label={title}>
        <ListFilters
          statuses={orderStatuses}
          initialStatus={status}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(values, options) => {
            const next = new URLSearchParams();
            if (values.get('status')) next.set('trang-thai', String(values.get('status')));
            if (values.get('late')) next.set('tre-han', '1');
            setParams(next, options);
          }}
        >
          <Checkbox
            name="late"
            value="1"
            label="Chỉ hiện đơn trễ hạn"
            checked={lateChecked}
            onChange={(event) => setLateChecked(event.target.checked)}
          />
        </ListFilters>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Chưa tìm thấy đơn hàng"
          next={
            role === 'buyer' ? (
              <Link to="/yeu-cau-bao-gia">Theo dõi yêu cầu báo giá của bạn</Link>
            ) : (
              'Thử bỏ bộ lọc hoặc quay lại khi có đơn mới.'
            )
          }
        >
          {(data) => (
            <ul className={styles.rowList}>
              {data.items.map((order) => (
                <ListRow
                  key={order.id}
                  accent={order.late ? 'late' : order.awaitingBuyer ? 'turn' : undefined}
                  to={`${prefix}/${order.id}`}
                  title={order.title}
                  meta={
                    <>
                      {order.code} · {order.partsDelivered}/{order.partsTotal} phần đã giao ·{' '}
                      {order.quantity.toLocaleString('vi-VN')} {unitName[order.unit]}
                    </>
                  }
                  statuses={
                    <>
                      <StatusPill status={order.status} label={requestStages[order.status]} />
                      {order.late && order.awaitingBuyer && <StatusPill status="your_turn" />}
                    </>
                  }
                  right={
                    <span>
                      <strong>Cần giao</strong>
                      <br />
                      {date(order.neededOn)}
                    </span>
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

export function OrderLoader({
  role,
  actions,
}: {
  role: 'buyer' | 'admin' | 'artisan';
  actions?: (part: Allocation) => ReactNode;
}) {
  const { id = '' } = useParams();
  const query = useWorkspaceQuery<OrderDetail>(`/api/orders/${id}`);
  const prefix = { buyer: '/don-hang', admin: '/quan-tri/don-hang', artisan: '/quan-ly/phan-viec' }[
    role
  ];
  return (
    <Workspace
      title={query.data?.title || 'Chi tiết đơn hàng'}
      actions={
        <ActionLink to={prefix} quiet>
          Về danh sách
        </ActionLink>
      }
    >
      <QueryContent query={query}>
        {(order) => <OrderBody order={order} role={role} actions={actions} />}
      </QueryContent>
    </Workspace>
  );
}

function OrderBody({
  order,
  role,
  actions,
}: {
  order: OrderDetail;
  role: 'buyer' | 'admin' | 'artisan';
  actions?: (part: Allocation) => ReactNode;
}) {
  const unit = unitName[order.unit] ?? order.unit;
  const open = ['accepted', 'in_production'].includes(order.status);
  return (
    <>
      <section className={styles.panel}>
        <h2>Thông tin đơn</h2>
        <p>
          {order.code} · <StatusPill status={order.status} label={requestStages[order.status]} />
        </p>
        <p>{order.specification}</p>
        <dl className={styles.stats}>
          <dt>Ngày cần giao</dt>
          <dd>{date(order.neededOn)}</dd>
          <dt>Nhận hoa</dt>
          <dd>{order.receiveMethod === 'pickup' ? 'Nhận tại vườn' : order.deliveryAddress}</dd>
          <dt>Liên hệ khách mua</dt>
          <dd>
            {order.buyer.name} · <a href={`tel:${order.buyer.phone}`}>{order.buyer.phone}</a>
          </dd>
          {order.partsTotal != null && (
            <>
              <dt>Số lượng đã giao</dt>
              <dd>
                {order.deliveredQty?.toLocaleString('vi-VN') ?? 0}/
                {order.orderQuantity.toLocaleString('vi-VN')} {unit}
              </dd>
              <dt>Phần đã giao</dt>
              <dd>
                {order.partsDelivered}/{order.partsTotal}
              </dd>
            </>
          )}
          {order.totalValue != null && (
            <>
              <dt>Tổng giá trị</dt>
              <dd>{money(order.totalValue)}</dd>
            </>
          )}
          {Boolean(order.missingQty) && (
            <>
              <dt>Số lượng thiếu</dt>
              <dd>
                {order.missingQty?.toLocaleString('vi-VN')} {unit}
              </dd>
            </>
          )}
          {order.cancelReason && (
            <>
              <dt>Lý do hủy</dt>
              <dd>{order.cancelReason}</dd>
            </>
          )}
        </dl>
        {role === 'buyer' && (
          <Link to={`/yeu-cau-bao-gia/${order.requestId}`}>Xem yêu cầu báo giá</Link>
        )}
        {role === 'admin' &&
          open &&
          !order.allocations.some((part) => part.status === 'delivered') && (
            <Command
              danger
              reason="required"
              label="Hủy đơn"
              endpoint={`/api/admin/orders/${order.id}/cancel`}
              confirm="Đơn và mọi phần phân bổ chưa giao bị hủy theo lý do bạn nhập; khách mua và các nhà vườn liên quan được báo. Không hoàn tác được."
            />
          )}
      </section>
      {role !== 'artisan' && <ReallocationHistory order={order} role={role} />}
      <section className={styles.panel}>
        <h2>{role === 'artisan' ? 'Phần việc được giao' : 'Các phần phân bổ'}</h2>
        {order.allocations.length ? (
          <ul className={styles.list}>
            {order.allocations.map((part) => (
              <li key={part.id}>
                <AllocationView part={part} unit={unit} />
                {actions?.(part)}
                {role !== 'artisan' && (
                  <PartComplaints
                    part={part}
                    role={role}
                    canSend={role === 'buyer' && order.status !== 'cancelled'}
                  />
                )}
                {role === 'buyer' && part.status === 'delivered' && !part.receivedAt && (
                  <Command
                    endpoint={`/api/allocations/${part.id}/confirm-received`}
                    label="Xác nhận đã nhận hàng"
                    confirm="Bạn xác nhận đã nhận phần hàng này. Không thể đổi lại sau khi xác nhận."
                  />
                )}
                {role === 'admin' && <ProposeReallocation part={part} order={order} />}
                {role === 'admin' &&
                  open &&
                  part.status !== 'delivered' &&
                  part.status !== 'cancelled' &&
                  order.allocations.filter(({ status }) => status !== 'cancelled').length > 1 && (
                    <Command
                      danger
                      reason="required"
                      endpoint={`/api/admin/allocations/${part.id}/cancel`}
                      label="Hủy phần phân bổ"
                      confirm="Phần phân bổ này bị hủy theo lý do bạn nhập; khách mua và nhà vườn liên quan được báo. Không hoàn tác được."
                    />
                  )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="Chưa có phần phân bổ">Hãy kiểm tra lại khi đơn hàng được cập nhật.</Empty>
        )}
      </section>
    </>
  );
}

export function AllocationView({ part, unit }: { part: Allocation; unit: string }) {
  return (
    <>
      <h3>{part.artisan?.name ?? 'Nhà vườn'}</h3>
      <p>
        <strong>{allocationStatuses[part.status] ?? part.status}</strong> ·{' '}
        {part.quantity.toLocaleString('vi-VN')} {unit} · {money(part.total)}
      </p>
      <p>
        Ngày cam kết {date(part.committedOn)}{' '}
        {part.late && <strong className={styles.danger}>· Trễ hạn</strong>}
      </p>
      {part.deliveredOn && (
        <p>
          Đã giao {part.deliveredQty?.toLocaleString('vi-VN')} {unit} ngày {date(part.deliveredOn)}
        </p>
      )}
      {part.receivedAt && <p>Khách đã nhận ngày {date(part.receivedAt)}</p>}
      {part.shortfallReason && <p>Lý do giao thiếu: {part.shortfallReason}</p>}
      {part.cancelReason && <p>Lý do hủy: {part.cancelReason}</p>}
      {part.contact && (
        <p>
          {part.contact.address} · <a href={`tel:${part.contact.phone}`}>{part.contact.phone}</a>
        </p>
      )}
      {!!part.notes.length && (
        <ul>
          {part.notes.map((note) => (
            <li key={note.id}>
              {date(note.at)} · {note.note}
            </li>
          ))}
        </ul>
      )}
      {!!part.batches.length && (
        <ul>
          {part.batches.map((batch) => (
            <li key={batch.id}>
              <Link to={`/lo/${batch.code}`}>
                {batch.name} · {batch.code}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
