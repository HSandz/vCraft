import { itemCount, quantityLabel } from './amounts';
import { detailFromList, LIST_RETURN } from '../../lib/list-navigation';
import { useListBack } from '../quotations/request-table';
import { DetailLayout } from '../workspace/detail-layout';
import { ThreadAction } from '../messaging/thread-action';
import { OpenDispute } from '../disputes/pages';
import { DropForm, ManifestForm, OrderShipments } from '../logistics/pages';
import { resolveFarmTripsBack } from '../logistics/run-sheet-model';
import { BuyerPaymentPanel, receiptPending, useOrderPayments } from '../payments/pages';
import { COORDINATOR_ROLES, useSession } from '../auth/api';
import { useEffect, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router';
import { Checkbox } from '../../components/controls';
import controls from '../../components/ui.module.css';
import { FactList, type FactItem } from '../../components/fact-list';
import { Empty, StatusPill, ActionLink } from '../../components/ui';
import { date, dateTime, money, unitName } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ReviewForm } from '../reviews/components';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import orderStyles from './orders.module.css';
import { PartComplaints } from './complaints';
import { ProposeReallocation, ReallocationHistory } from './reallocation';
import {
  allocationStatuses,
  orderStatuses,
  type Allocation,
  type OrderDetail,
  type OrderSummary,
} from './api';
import { ActionMenu } from '../workspace/action-menu';
import { PageStatusHeader } from '../workspace/page-status';
import { formatOverdue } from '../workspace/wait-time';

export function BuyerOrdersPage() {
  return (
    <Protected roles={['member']}>
      <OrderList role="buyer" />
    </Protected>
  );
}
export function BuyerOrderPage() {
  return (
    <Protected roles={['member']}>
      <OrderLoader role="buyer" />
    </Protected>
  );
}

export function OrderList({
  role,
  before,
  after,
}: {
  role: 'buyer' | 'admin' | 'artisan';
  before?: ReactNode;
  after?: ReactNode;
}) {
  const { params, setParams, page } = useListParams();
  const location = useLocation();
  const status = params.get('trang-thai') ?? '';
  const late = params.get('tre-han') === '1';
  const [lateChecked, setLateChecked] = useSyncedState(late);
  // Chỉ danh sách của Ban quản lý có ô tìm (mã, tên đơn, người mua).
  const search = role === 'admin' ? (params.get('tim') ?? '') : '';
  const filter = new URLSearchParams({ page: String(page) });
  if (status) filter.set('status', status);
  if (late) filter.set('late', '1');
  if (search) filter.set('q', search);
  // Một thành viên có thể vừa là khách mua vừa thuộc nhà vườn: nói rõ phía cần xem.
  if (role === 'artisan') filter.set('as', 'farm');
  const query = useWorkspaceQuery<Page<OrderSummary>>(`/api/orders?${filter}`);
  const prefix = { buyer: '/don-hang', admin: '/quan-tri/don-hang', artisan: '/quan-ly/phan-viec' }[
    role
  ];
  const title = {
    buyer: 'Đơn sỉ của tôi',
    admin: 'Quản lý đơn hàng',
    artisan: 'Phần việc của nhà vườn',
  }[role];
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
          search={role === 'admin' ? search : undefined}
          searchPlaceholder="Mã, tên đơn, người mua"
          statuses={orderStatuses}
          initialStatus={status}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(values, options) => {
            const next = new URLSearchParams();
            const q = String(values.get('q') ?? '').trim();
            if (q) next.set('tim', q);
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
            <DataTable
              label={role === 'artisan' ? 'Danh sách phần việc' : 'Danh sách đơn sỉ'}
              rows={data.items}
              rowKey={(order) => order.id}
              rowHref={(order) => detailFromList(prefix, order.id, location.search)}
              rowTone={(order) =>
                order.late ? 'late' : order.awaitingBuyer && role === 'buyer' ? 'turn' : undefined
              }
              columns={[
                {
                  key: 'title',
                  header: 'Đơn sỉ',
                  title: true,
                  cell: (order) => (
                    <>
                      {order.title}
                      {role === 'admin' && order.buyerName && (
                        <span className={styles.tableMeta}>{order.buyerName}</span>
                      )}
                      {role === 'buyer' && order.awaitingBuyer && (
                        <span className={styles.tableMeta}>Đến lượt bạn</span>
                      )}
                    </>
                  ),
                },
                { key: 'code', header: 'Mã', nowrap: true, cell: (order) => order.code },
                {
                  key: 'quantity',
                  header: 'Số lượng',
                  numeric: true,
                  cell: (order) =>
                    (order.units?.length ?? 0) > 1
                      ? order.unitTotals
                          ?.map(
                            ({ unit, quantity }) =>
                              `${quantity.toLocaleString('vi-VN')} ${unitName[unit]}`,
                          )
                          .join(' · ')
                      : `${order.quantity.toLocaleString('vi-VN')} ${unitName[order.units?.[0] ?? order.unit]}`,
                },
                ...(role === 'admin'
                  ? [
                      {
                        key: 'total',
                        header: 'Giá trị',
                        numeric: true,
                        cell: (order: OrderSummary) =>
                          order.totalValue != null ? money(order.totalValue) : '—',
                      },
                    ]
                  : []),
                {
                  key: 'parts',
                  header: 'Phần đã giao',
                  numeric: true,
                  cell: (order) => `${order.partsDelivered}/${order.partsTotal}`,
                },
                {
                  key: 'needed',
                  header: 'Hẹn giao',
                  cell: (order) => {
                    const overdue = order.late ? formatOverdue(order.committedOn) : null;
                    return (
                      <>
                        {order.committedOn && (
                          <strong className={order.late ? orderStyles.overdue : undefined}>
                            Vườn hẹn {date(order.committedOn)}
                            {order.late
                              ? ` · ${overdue?.replace('Quá hạn', 'trễ') ?? 'trễ hẹn'}`
                              : ''}
                          </strong>
                        )}
                        <span className={styles.tableMeta}>Khách cần {date(order.neededOn)}</span>
                        {!!order.lateParts && order.partsTotal > 1 && (
                          <span className={orderStyles.overdue}>{order.lateParts} phần trễ</span>
                        )}
                      </>
                    );
                  },
                },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (order) =>
                    role === 'artisan' &&
                    order.status !== 'awaiting_deposit' &&
                    order.workStatus ? (
                      <StatusPill
                        status={order.workStatus}
                        label={allocationStatuses[order.workStatus]}
                      />
                    ) : (
                      <StatusPill
                        status={order.status}
                        label={orderStatuses[order.status] ?? order.status}
                      />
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
      {after}
    </Workspace>
  );
}

export function OrderLoader({
  role,
  actions,
}: {
  role: 'buyer' | 'admin' | 'artisan';
  actions?: (part: Allocation, order: OrderDetail) => ReactNode;
}) {
  const { id = '' } = useParams();
  const { state } = useLocation();
  const query = useWorkspaceQuery<OrderDetail>(`/api/orders/${id}`);
  const prefix = { buyer: '/don-hang', admin: '/quan-tri/don-hang', artisan: '/quan-ly/phan-viec' }[
    role
  ];
  const fromList = useListBack(prefix);
  const back = resolveFarmTripsBack(role, state) ?? { to: fromList, label: 'Về danh sách' };
  return (
    <Workspace title={query.data?.title || 'Chi tiết đơn hàng'} back={back}>
      <QueryContent query={query}>
        {(order) => <OrderBody order={order} role={role} actions={actions} />}
      </QueryContent>
    </Workspace>
  );
}

type Role = 'buyer' | 'admin' | 'artisan';

const disputeSteps = {
  awaiting_vendor_response: 'Chờ nhà vườn phản hồi',
  under_mediation: 'Chờ điều phối hòa giải',
  resolved: 'Chờ tài chính quyết toán',
  replacement: 'Chờ nhà vườn giao bù',
  closed: 'Hồ sơ đã đóng',
};

/** Đang giao, đã tới nơi một phần: BQL chốt được giao thiếu (máy chủ kiểm tra không còn chuyến mở). */
const canCloseShort = (part: Allocation) =>
  part.status === 'in_transit' && !!part.deliveredQty && part.deliveredQty < part.quantity;

/** Phần đã giao đang chờ chính khách mua xác nhận. */
const awaitingReceipt = (order: OrderDetail) =>
  order.allocations.filter(
    (part) => part.status === 'delivered' && (order.commercial || !part.receivedAt),
  );

function ConfirmPart({
  order,
  part,
  primary = false,
}: {
  order: OrderDetail;
  part: Allocation;
  primary?: boolean;
}) {
  const received = quantityLabel([part], order.unit, 'delivered');
  const farm = part.artisan?.name ?? 'nhà vườn';
  if (order.commercial && part.shortRefundVnd === null)
    return <p role="status">Chờ điều phối đối chiếu từng dòng trước khi kiểm nhận.</p>;
  return order.commercial ? (
    <Command
      primary={primary}
      endpoint={`/api/orders/${order.id}/allocations/${part.id}/confirm`}
      label={`Xác nhận đã nhận ${received} từ ${farm}`}
      confirm={`Bạn xác nhận phần hàng ${received} từ ${farm} đạt chất lượng. ${part.shortRefundVnd ? 'Bạn được hoàn ' + money(part.shortRefundVnd) + '. ' : ''}Giá trị phần đã nhận ${money(part.total - (part.shortRefundVnd ?? 0))}.${part.netAfterFeesVnd ? ' Vườn nhận ' + money(Number(part.netAfterFeesVnd)) + ' sau phí sàn.' : ''} Xác nhận sẽ kết thúc kiểm nhận phần hàng này.`}
    />
  ) : (
    <Command
      primary={primary}
      endpoint={`/api/allocations/${part.id}/confirm-received`}
      label="Xác nhận đã nhận hàng"
      confirm="Bạn xác nhận đã nhận phần hàng này. Không thể đổi lại sau khi xác nhận."
    />
  );
}

function OrderStatusHeader({
  order,
  role,
  payments,
}: {
  order: OrderDetail;
  role: Role;
  payments: ReturnType<typeof useOrderPayments>;
}) {
  const actor = useSession().data?.user?.role;
  const superAdmin = actor === 'admin' || actor === 'super_admin';
  const open = ['accepted', 'in_production', 'awaiting_deposit'].includes(order.status);
  const depositing =
    role === 'buyer' &&
    order.status === 'awaiting_deposit' &&
    (!payments.data || payments.data.status === 'awaiting_deposit');
  const reconciling = depositing && receiptPending(payments.data);
  const waiting = role === 'buyer' ? awaitingReceipt(order) : [];
  const inspectionEnds = waiting
    .map((part) => part.inspectionEndsAt)
    .filter((at): at is string => Boolean(at))
    .sort()[0];
  const depositDue = payments.data?.depositDueAt;
  const canDeposit =
    depositing &&
    payments.data?.due &&
    !payments.data.depositExpired &&
    !payments.data.paymentBlocked &&
    !reconciling;
  const facts = [
    { label: 'Mã đơn', value: order.code },
    { label: 'Khách cần', value: date(order.neededOn) },
    ...(order.totalValue != null
      ? [{ label: 'Tổng giá trị', value: money(order.totalValue) }]
      : []),
    ...(order.partsTotal != null
      ? [
          {
            label: 'Đã giao',
            value: `${quantityLabel(order.allocations, order.unit, 'delivered')} / ${quantityLabel(order.allocations, order.unit)}`,
          },
          {
            label: 'Phần đã giao',
            value: `${order.partsDelivered}/${order.partsTotal}`,
          },
        ]
      : []),
  ];
  return (
    <PageStatusHeader
      status={
        <StatusPill status={order.status} label={orderStatuses[order.status] ?? order.status} />
      }
      deadline={
        depositing && depositDue && !reconciling
          ? { label: 'Hạn đặt cọc', at: depositDue }
          : inspectionEnds
            ? { label: 'Hạn kiểm nhận', at: inspectionEnds }
            : undefined
      }
      facts={facts}
      action={
        canDeposit ? (
          <a href="#thanh-toan" className={`${controls.button} ${controls.primary}`}>
            Đặt cọc
          </a>
        ) : waiting.length === 1 ? (
          <ConfirmPart order={order} part={waiting[0]!} primary />
        ) : waiting.length > 1 ? (
          <a href="#cac-phan" className={`${controls.button} ${controls.primary}`}>
            Kiểm nhận {waiting.length} phần
          </a>
        ) : undefined
      }
      menu={
        <ActionMenu>
          {role === 'admin' &&
            superAdmin &&
            open &&
            !order.allocations.some((part) =>
              ['delivered', 'confirmed', 'disputed'].includes(part.status),
            ) && (
              <Command
                danger
                reason="required"
                label="Hủy đơn"
                endpoint={`/api/admin/orders/${order.id}/cancel`}
                confirm="Đơn và mọi phần chưa giao bị hủy, chuyến chờ giao bị hủy theo. Toàn bộ tiền đã ký quỹ được hoàn cho khách mua; khách và nhà vườn được báo. Không hoàn tác được."
              />
            )}
          {depositing && (
            <Command
              endpoint={`/api/orders/${order.id}/cancel`}
              label="Hủy đơn chờ đặt cọc"
              danger
              confirm="Hủy đơn và trả lại phần sản lượng đã giữ chỗ."
            />
          )}
        </ActionMenu>
      }
    >
      {reconciling
        ? 'Đã nhận biên lai. Ban quản lý đang đối soát, bạn không cần chuyển lại.'
        : canDeposit
          ? 'Đặt cọc trước hạn để nhà vườn bắt đầu sản xuất.'
          : waiting.length
            ? 'Kiểm tra riêng từng phần hàng đã giao. Nếu có vấn đề, gửi khiếu nại trong thời hạn kiểm nhận của phần đó.'
            : undefined}
    </PageStatusHeader>
  );
}

function OrderBody({
  order,
  role,
  actions,
}: {
  order: OrderDetail;
  role: Role;
  actions?: (part: Allocation, order: OrderDetail) => ReactNode;
}) {
  const unit = unitName[order.unit] ?? order.unit;
  const source = new URLSearchParams(useLocation().search).get(LIST_RETURN);
  const user = useSession().data?.user;
  const actor = user?.role;
  const client = useQueryClient();
  const showPayments = role === 'buyer' && Boolean(order.commercial);
  const payments = useOrderPayments(order.id, showPayments);
  const paymentStatus = payments.data?.status;
  useEffect(() => {
    if (showPayments && paymentStatus && paymentStatus !== order.status) {
      void client.invalidateQueries({
        queryKey: ['workspace', user?.id, `/api/orders/${order.id}`],
      });
    }
  }, [client, user?.id, order.id, order.status, showPayments, paymentStatus]);
  const superAdmin = actor === 'admin' || actor === 'super_admin';
  const coordinator = !!actor && (COORDINATOR_ROLES as readonly string[]).includes(actor);
  const open = ['accepted', 'in_production', 'awaiting_deposit'].includes(order.status);
  // Chỉ một phần chờ nhận thì nút xác nhận nằm ở dải trạng thái đầu trang.
  const confirmInList = role === 'buyer' && awaitingReceipt(order).length > 1;
  return (
    <DetailLayout
      asideFirst
      aside={
        <>
          <OrderStatusHeader order={order} role={role} payments={payments} />
          <section className={styles.panel}>
            <h2>Thông tin đơn</h2>
            {order.specification && (
              <div className={orderStyles.specBlock}>
                <p className={orderStyles.specLabel}>
                  {role === 'buyer' ? 'Yêu cầu của bạn' : 'Yêu cầu của khách'}
                </p>
                <p className={orderStyles.specText}>{order.specification}</p>
              </div>
            )}
            <FactList
              items={[
                {
                  label: 'Hình thức nhận hoa',
                  value: receiveMethods[order.receiveMethod] ?? 'Theo thỏa thuận trong đơn',
                },
                { label: 'Giờ khách mong muốn', value: order.deliveryTimeSlot },
                { label: 'Người liên hệ', value: order.buyer.name, hint: order.buyer.organization },
                {
                  label: 'Điện thoại',
                  value: order.buyer.phone && (
                    <a href={`tel:${order.buyer.phone}`}>{order.buyer.phone}</a>
                  ),
                },
                {
                  label: 'Email',
                  value: order.buyer.email && (
                    <a href={`mailto:${order.buyer.email}`}>{order.buyer.email}</a>
                  ),
                },
                {
                  label:
                    order.receiveMethod === 'pickup' ? 'Địa chỉ khách cung cấp' : 'Giao cho khách',
                  value: order.deliveryAddress,
                  wide: (order.deliveryAddress?.length ?? 0) > 32,
                },
                {
                  label: 'Số lượng thiếu',
                  value: order.missingQty
                    ? quantityLabel(order.allocations, order.unit, 'missing') ||
                      `${order.missingQty.toLocaleString('vi-VN')} ${unit}`
                    : null,
                },
                { label: 'Lý do hủy', value: order.cancelReason, wide: true },
              ]}
              min="14rem"
            />
            {(role === 'buyer' ||
              (role === 'artisan' && order.allocations.some((part) => part.artisan))) && (
              <div className={orderStyles.infoFooter}>
                {role === 'buyer' && (
                  <ActionLink tone="secondary" to={`/yeu-cau-bao-gia/${order.requestId}`}>
                    Xem yêu cầu báo giá
                  </ActionLink>
                )}
                {role === 'artisan' &&
                  order.allocations
                    .filter((part) => part.artisan)
                    .slice(0, 1)
                    .map((part) => (
                      <ThreadAction
                        key={part.id}
                        label="Nhắn tin với khách mua"
                        context={{
                          contextType: 'order_thread',
                          contextId: order.id,
                          artisanId: part.artisanId,
                        }}
                      />
                    ))}
              </div>
            )}
          </section>
        </>
      }
    >
      {role !== 'artisan' && <ReallocationHistory order={order} role={role} />}
      {showPayments && <BuyerPaymentPanel orderId={order.id} query={payments} />}
      <section className={styles.panel} id="cac-phan">
        {role === 'artisan' && order.canViewRequest && (
          <Link
            className={orderStyles.requestBack}
            to={`/quan-ly/yeu-cau-nhan-duoc/${order.requestId}?tu=phan-viec${source ? '&loc=' + encodeURIComponent(source) : ''}`}
          >
            {order.code} · Xem yêu cầu và chào giá của vườn
          </Link>
        )}
        <h2>{role === 'artisan' ? 'Phần việc được giao' : 'Các phần phân bổ'}</h2>
        {order.allocations.length ? (
          <ul className={orderStyles.allocationGrid}>
            {order.allocations.map((part) => (
              <li
                key={part.id}
                id={'phan-' + part.id}
                tabIndex={-1}
                className={orderStyles.allocationCard}
              >
                <AllocationView
                  part={part}
                  receiveMethod={order.receiveMethod}
                  unit={unit}
                  extraFacts={[
                    {
                      label: 'Kiểm nhận đến',
                      value:
                        order.commercial &&
                        role === 'buyer' &&
                        part.status === 'delivered' &&
                        part.inspectionEndsAt
                          ? dateTime(part.inspectionEndsAt)
                          : null,
                    },
                    {
                      label: 'Đánh giá',
                      value:
                        role === 'buyer' && part.review ? (
                          <StatusPill
                            status="completed"
                            label={`Đã đánh giá ${part.review.overallRating}★`}
                          />
                        ) : null,
                      hint: part.review && `ngày ${date(part.review.createdAt)}`,
                    },
                  ]}
                />
                <div className={orderStyles.partActions}>
                  {role !== 'artisan' && part.artisan && (
                    <ThreadAction
                      label={`Nhắn tin với ${part.artisan.name}`}
                      context={{
                        contextType: 'order_thread',
                        contextId: order.id,
                        artisanId: part.artisanId,
                      }}
                    />
                  )}
                  {order.commercial && role === 'buyer' && part.status === 'delivered' && (
                    <>
                      {confirmInList && <ConfirmPart order={order} part={part} />}
                      <OpenDispute orderId={order.id} allocationId={part.id} />
                    </>
                  )}
                  {order.commercial && role === 'buyer' && part.disputeId && (
                    <ActionLink tone="quiet" to={`/khieu-nai/${part.disputeId}`}>
                      {part.disputeStatus === 'closed'
                        ? 'Xem khiếu nại đã đóng'
                        : 'Theo dõi khiếu nại'}
                    </ActionLink>
                  )}
                  {!order.commercial &&
                    confirmInList &&
                    part.status === 'delivered' &&
                    !part.receivedAt && <ConfirmPart order={order} part={part} />}
                  {role === 'admin' &&
                    superAdmin &&
                    (open || order.status === 'disputed') &&
                    ['pending', 'in_production', 'packed'].includes(part.status) &&
                    order.allocations.filter(
                      ({ status }) => status !== 'cancelled' && status !== 'reallocated',
                    ).length > 1 && (
                      <ActionMenu>
                        <Command
                          danger
                          reason="required"
                          endpoint={`/api/admin/allocations/${part.id}/cancel`}
                          label="Hủy phần hàng"
                          confirm={
                            order.commercial
                              ? `Phần hàng trị giá ${money(part.total)} bị hủy, chuyến chờ giao bị hủy theo. Tiền đã ký quỹ cho phần này được hoàn cho khách mua; khách và nhà vườn được báo. Không hoàn tác được.`
                              : 'Phần này bị hủy theo lý do bạn nhập; khách mua và nhà vườn liên quan được báo. Không hoàn tác được.'
                          }
                        />
                      </ActionMenu>
                    )}
                  {role === 'artisan' &&
                    user?.farm?.isOwner &&
                    part.disputeId &&
                    part.disputeStatus === 'closed' && (
                      <ActionLink tone="quiet" to={`/quan-ly/khieu-nai/${part.disputeId}`}>
                        Xem khiếu nại đã đóng
                      </ActionLink>
                    )}
                  {role === 'admin' && part.disputeId && (
                    <ActionLink tone="quiet" to={`/quan-tri/phan-anh/${part.disputeId}`}>
                      Mở khiếu nại
                    </ActionLink>
                  )}
                  {role === 'admin' &&
                    coordinator &&
                    order.commercial &&
                    canCloseShort(part) &&
                    (part.hasOpenShipment ? (
                      <p>Hoàn tất hoặc hủy chuyến còn mở trước khi chốt thiếu.</p>
                    ) : part.shortRefundPreviewVnd == null ? (
                      <p role="alert">
                        Cần đối chiếu số đã giao của từng dòng trước khi chốt thiếu.
                      </p>
                    ) : (
                      <Command
                        danger
                        reason="required"
                        reasonField={{
                          key: 'reason',
                          label: 'Lý do giao thiếu',
                          min: 5,
                          max: 300,
                          hint: 'Từ 5 đến 300 ký tự. Hủy hết chuyến còn chờ hoặc đang giao trước.',
                        }}
                        endpoint={`/api/admin/allocations/${part.id}/close-short`}
                        label="Chốt giao thiếu"
                        confirm={`${part.artisan?.name ?? 'Vườn'} đã giao ${quantityLabel([part], order.unit, 'delivered')} trên ${quantityLabel([part], order.unit)}. Khi khách kiểm nhận hoặc hết 48 giờ, ${money(Number(part.shortRefundPreviewVnd))} của số chưa giao được hoàn cho khách, phần còn lại được quyết toán cho nhà vườn. Không hoàn tác được.`}
                      />
                    ))}
                </div>
                {actions?.(part, order)}
                {role === 'admin' &&
                  coordinator &&
                  order.commercial &&
                  ['packed', 'in_transit'].includes(part.status) && (
                    <DropForm order={order} part={part} coordinator />
                  )}
                {order.commercial && role === 'buyer' && part.status === 'in_transit' && (
                  <p>Hàng quá hẹn chưa tới? Gửi phản ánh cho Ban quản lý.</p>
                )}
                {role !== 'artisan' && (
                  <PartComplaints
                    part={part}
                    role={role}
                    canSend={
                      role === 'buyer' &&
                      order.status !== 'cancelled' &&
                      (!order.commercial || part.status === 'in_transit')
                    }
                  />
                )}
                {role === 'buyer' && part.canReview && (
                  <ReviewForm
                    allocationId={part.id}
                    artisanName={part.artisan?.name ?? 'Nhà vườn'}
                  />
                )}
                {role === 'admin' && coordinator && (
                  <ProposeReallocation part={part} order={order} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="Chưa có phần phân bổ">Hãy kiểm tra lại khi đơn hàng được cập nhật.</Empty>
        )}
      </section>
      {order.commercial && (role !== 'admin' || coordinator) && (
        <OrderShipments orderId={order.id} farm={role === 'artisan'} />
      )}
      {order.commercial && role === 'admin' && coordinator && <ManifestForm order={order} />}
    </DetailLayout>
  );
}

const receiveMethods: Record<string, string> = {
  pickup: 'Khách nhận tại vườn',
  delivery: 'Giao tới địa chỉ',
  farm_delivery: 'Nhà vườn giao',
  cooperative_cold_truck: 'Xe lạnh hợp tác xã',
  '3pl': 'Đơn vị vận chuyển',
};

export function AllocationView({
  part,
  receiveMethod,
  unit,
  extraFacts = [],
}: {
  part: Allocation;
  receiveMethod: string;
  unit: string;
  /** Dữ kiện phụ thuộc vai trò người xem (hạn kiểm nhận, đánh giá) do trang chi tiết đơn truyền vào. */
  extraFacts?: FactItem[];
}) {
  const facts: FactItem[] = [
    { label: 'Số lượng', value: quantityLabel([part], unit) },
    { label: 'Thành tiền', value: money(part.total) },
    { label: 'Ngày cam kết', value: date(part.committedOn) },
    {
      label: 'Đã giao',
      value: part.deliveredQty ? quantityLabel([part], unit, 'delivered') : null,
      hint: part.deliveredOn && date(part.deliveredOn),
    },
    {
      label: 'Hoàn phần giao thiếu',
      value: part.shortRefundVnd ? money(part.shortRefundVnd) : null,
    },
    { label: 'Khách đã nhận', value: part.receivedAt ? date(part.receivedAt) : null },
    ...extraFacts,
    {
      label: 'Khiếu nại',
      value: part.disputeStatus ? <span>{disputeSteps[part.disputeStatus]}</span> : null,
      hint:
        part.disputeDueAt &&
        `${part.disputeStatus === 'replacement' ? 'Hạn giao bù' : 'Hạn phản hồi'} · ${dateTime(part.disputeDueAt)}`,
      wide: true,
    },
    // contact của phần hàng luôn thuộc vườn. Điểm hẹn cuối cùng nằm trong lịch chuyến.
    {
      label:
        receiveMethod === 'pickup'
          ? 'Khách nhận tại vườn'
          : receiveMethod === 'cooperative_cold_truck' || receiveMethod === '3pl'
            ? 'Lấy tại vườn'
            : 'Địa chỉ nhà vườn',
      value: part.contact?.address,
      wide: true,
    },
    {
      label: 'Liên hệ nhà vườn',
      value: part.contact?.phone && <a href={`tel:${part.contact.phone}`}>{part.contact.phone}</a>,
    },
  ];
  return (
    <>
      <div className={orderStyles.partHead}>
        <h3>{part.artisan?.name ?? 'Nhà vườn'}</h3>
        <div className={orderStyles.partBadges}>
          <StatusPill status={part.status} label={allocationStatuses[part.status] ?? part.status} />
          {part.late && <StatusPill status="late" />}
        </div>
      </div>
      <FactList items={facts} min="7.5rem" />
      {part.contractSnapshot?.lines?.length ? (
        <div className={orderStyles.partSection}>
          <p className={orderStyles.partSectionLabel}>Chi tiết dòng hoa</p>
          <ul className={orderStyles.partLines}>
            {part.contractSnapshot.lines.map((line) => {
              const source = part.batches.find(
                (b) =>
                  b.id ===
                  (line.batchId ??
                    part.lineSources?.find((s) => s.rfqLineItemId === line.rfqLineItemId)?.batchId),
              );
              const count = itemCount(part, line.rfqLineItemId);
              return (
                <li key={line.rfqLineItemId}>
                  <strong>{line.title}</strong>
                  <span>
                    {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]} ×{' '}
                    {money(Number(line.unitPriceVnd))}
                  </span>
                  <span>
                    {source
                      ? `${line.batchId ? 'Đã chốt' : source.allocatedQty ? 'Nguồn thực hiện' : 'Chỉ truy xuất'} · ${source.code}`
                      : 'Chưa chọn lô'}
                  </span>
                  {!!part.deliveredQty && (
                    <span>
                      {count == null
                        ? 'Chờ đối chiếu'
                        : `Đã giao ${count}/${line.quantity} ${unitName[line.unit]}`}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {part.shortfallReason && (
        <p className={orderStyles.partReason}>Lý do giao thiếu: {part.shortfallReason}</p>
      )}
      {part.cancelReason && (
        <p className={orderStyles.partReason}>Lý do hủy: {part.cancelReason}</p>
      )}
      {!!part.batches.length && (
        <div className={orderStyles.partSection}>
          <p className={orderStyles.partSectionLabel}>Lô hoa liên kết</p>
          <ul className={orderStyles.batchList}>
            {part.batches.map((batch) => (
              <li key={batch.id}>
                {batch.status === 'revoked' ? (
                  <strong role="alert">
                    {batch.name} · {batch.code} đã thu hồi. Liên hệ điều phối.
                  </strong>
                ) : (
                  <Link className={orderStyles.batchChip} to={`/lo/${batch.code}`}>
                    {batch.name} · {batch.code}
                    {batch.allocatedQty
                      ? ` (${batch.allocatedQty.toLocaleString('vi-VN')} ${unitName[batch.unit ?? ''] ?? unit})`
                      : ' · Chỉ truy xuất'}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!!part.notes.length && (
        <div className={orderStyles.partSection}>
          <p className={orderStyles.partSectionLabel}>Ghi chú tiến độ</p>
          <ul className={orderStyles.partNotes}>
            {part.notes.map((note) => (
              <li key={note.id}>
                {date(note.at)} · {note.note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
