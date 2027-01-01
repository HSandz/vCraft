import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { Stepper } from '../../components/stepper';
import { QUOTATION_STEPS } from '../../components/stepper-model';
import {
  ActionLink,
  Button,
  Empty,
  ListRow,
  Notice,
  Skeleton,
  SkeletonCard,
  SkeletonTable,
  StatusPill,
  type PillTone,
} from '../../components/ui';
import { date } from '../../lib/format';
import { remaining } from '../../lib/deadline';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { getHome } from '../catalog/api';
import { ProductCard } from '../catalog/components';
import { orderStatuses } from '../orders/api';
import { vnd } from '../payments/commercial';
import { retailStates } from '../retail/api';
import { tourBookingLabel, type TourBookingDetail } from '../tourism/api';
import { useTicketRefresh } from '../tourism/ticket-refresh';
import styles from './buyer-dashboard.module.css';
import {
  buyerOverviewPlan,
  orderKinds,
  orderPath,
  type BuyerDashboardData,
  type BuyerTodo,
} from './buyer-work';
import { useWorkspaceQuery } from './data';
import { DataTable, type Column } from './data-table';
import { adminDateLine } from './admin-date-line';
import { BuyerOverviewTiles } from './overview';
import { useBuyerWorkOverview } from './work-items';
import { QueryContent, Workspace } from './layout';
import workspaceStyles from './workspace.module.css';

const INITIAL_REST_LIMIT = 5;

export function BuyerDashboardPage() {
  return (
    <Protected roles={['member']}>
      <BuyerDashboard />
    </Protected>
  );
}

function wholesaleStepKey(status: string): string {
  if (status === 'awaiting_deposit') return 'accepted';
  if (status === 'completed' || status === 'delivered') return 'delivered';
  if (['draft', 'sent', 'bidding', 'accepted', 'in_production'].includes(status)) return status;
  return 'bidding';
}

function BuyerDashboardSkeleton() {
  return (
    <>
      <ul className={workspaceStyles.tileGrid} aria-label="Đang tải tổng quan" aria-busy="true">
        {Array.from({ length: 3 }, (_, idx) => (
          <li key={idx} className={workspaceStyles.tileSkeleton}>
            <Skeleton width="55%" height={13} />
            <Skeleton width="42%" height={30} />
          </li>
        ))}
      </ul>
      <div className={workspaceStyles.panel}>
        <SkeletonCard lines={3} />
      </div>
      <div className={workspaceStyles.panel}>
        <SkeletonTable columns={5} rows={4} />
      </div>
    </>
  );
}

function BuyerDashboard() {
  const user = useSession().data?.user;
  const overview = useBuyerWorkOverview(user, 'dashboard');
  useTicketRefresh(overview.dashboard.data?.upcomingTours, overview.dashboard);
  const extra = { turnTotal: overview.turnTotal, lateTotal: overview.lateTotal };
  const plan = overview.dashboard.data ? buyerOverviewPlan(overview.dashboard.data, extra) : null;
  const create = (
    <ActionLink to="/yeu-cau-bao-gia/tao" tone={plan?.createPrimary ? undefined : 'secondary'}>
      Tạo yêu cầu báo giá
    </ActionLink>
  );

  return (
    <Workspace
      title="Tổng quan mua hàng"
      subtitle={adminDateLine()}
      actions={plan?.mode === 'idle' && create}
    >
      <QueryContent query={overview.dashboard} skeleton={<BuyerDashboardSkeleton />}>
        {(data) => {
          const activePlan = buyerOverviewPlan(data, extra);
          if (activePlan.mode === 'fresh') return <Start />;
          const activeWholesale =
            data.latestWholesale &&
            !['cancelled', 'unfulfilled'].includes(data.latestWholesale.status)
              ? data.latestWholesale
              : null;
          const anyNumber = overview.tiles.some((tile) =>
            tile.value ? /[1-9]/.test(tile.value) : Boolean(tile.count),
          );
          const hasLeftWork =
            activePlan.mode === 'tasks'
              ? activePlan.rest.length > 0 || data.inTransit.length > 0
              : activePlan.mode === 'idle';
          return (
            <>
              {activePlan.lead && (
                <NextFocus
                  item={activePlan.lead}
                  totalCount={activePlan.totalActionCount}
                  restCount={activePlan.rest.length}
                  anchorId={activePlan.rest.length === 0 ? 'viec-can-lam' : undefined}
                />
              )}
              {!!data.receipts?.length && (
                <Notice tone="info" title="Đang đối soát biên lai">
                  Không chuyển tiền lần nữa trong lúc chờ xác minh.{' '}
                  {data.receipts.map((r) => (
                    <Link key={r.id} to={`/don-hang/${r.id}#thanh-toan`}>
                      {r.code} · {r.title}{' '}
                    </Link>
                  ))}
                </Notice>
              )}
              {activePlan.mode === 'tour' && <NextTicket tours={data.upcomingTours} primary />}
              {!activePlan.createPrimary && <div className={styles.secondaryCreate}>{create}</div>}
              {(anyNumber || Boolean(overview.error)) && <BuyerOverviewTiles {...overview} />}
              {activePlan.mode === 'tour' ? (
                <InTransit data={data} />
              ) : hasLeftWork || data.upcomingTours.length > 0 ? (
                <div className={styles.priorities}>
                  {hasLeftWork && (
                    <div className={styles.workColumn}>
                      {activePlan.mode === 'tasks' && activePlan.rest.length > 0 && (
                        <Todo
                          items={activePlan.rest}
                          shownTotal={activePlan.todo.length}
                          totalActionCount={activePlan.totalActionCount}
                        />
                      )}
                      {activePlan.mode === 'idle' && data.inTransit.length > 0 && (
                        <InTransit data={data} />
                      )}
                      {activePlan.mode === 'idle' && !data.receipts?.length && <EmptyTodo />}
                      {activePlan.mode === 'tasks' && <InTransit data={data} />}
                    </div>
                  )}
                  {data.upcomingTours.length > 0 && <NextTicket tours={data.upcomingTours} />}
                </div>
              ) : null}
              {activeWholesale && (
                <section className={workspaceStyles.panel} aria-labelledby="buyer-wholesale-flow">
                  <div className={workspaceStyles.panelHead}>
                    <h2 id="buyer-wholesale-flow">Đơn sỉ gần nhất · {activeWholesale.code}</h2>
                    <Link
                      to={
                        activeWholesale.orderId
                          ? `/don-hang/${activeWholesale.orderId}`
                          : `/yeu-cau-bao-gia/${activeWholesale.id}`
                      }
                    >
                      {activeWholesale.title || 'Xem chi tiết'}
                    </Link>
                  </div>
                  <Stepper
                    steps={QUOTATION_STEPS}
                    current={wholesaleStepKey(activeWholesale.status)}
                    finished={
                      activeWholesale.status === 'completed' ||
                      activeWholesale.status === 'delivered'
                    }
                    label="Tiến trình yêu cầu và đơn sỉ"
                  />
                </section>
              )}

              <RecentOrders orders={data.recentOrders} />
            </>
          );
        }}
      </QueryContent>
    </Workspace>
  );
}

/** Việc gần hạn nhất được đưa lên đầu trang với tên đơn, hạn đậm và một lệnh chính duy nhất. */
function NextFocus({
  item,
  totalCount,
  restCount,
  anchorId,
}: {
  item: BuyerTodo;
  totalCount: number;
  restCount: number;
  anchorId?: string;
}) {
  const left = item.deadline ? remaining(item.deadline) : null;
  const urgent = item.status === 'late' || Boolean(left?.urgent);
  return (
    <section
      id={anchorId}
      className={`${workspaceStyles.panel} ${styles.focus}`}
      data-urgent={urgent ? '' : undefined}
      aria-labelledby="buyer-focus-title"
    >
      <div className={styles.focusBody}>
        <div className={styles.focusEyebrow}>
          <span className={styles.focusKicker}>Bước gần nhất</span>
          <StatusPill status={item.status} label={item.statusLabel} />
          {totalCount > 1 && <span className={styles.focusCount}>1/{totalCount} việc chờ</span>}
        </div>
        <h2 id="buyer-focus-title" className={styles.focusTitle}>
          <Link to={item.to}>{item.title}</Link>
        </h2>
        <p className={styles.focusMeta}>{item.meta}</p>
      </div>
      <div className={styles.focusAside}>
        {left ? (
          <div className={styles.focusDue}>
            <span className={styles.focusDueLabel}>
              {item.deadlineLabel} <strong>{item.deadlineText}</strong>
            </span>
            <span className={urgent ? styles.dueUrgent : styles.dueTime}>{left.text}</span>
          </div>
        ) : item.status === 'late' ? (
          <p className={styles.dueUrgent}>Cần kiểm tra tiến độ giao ngay</p>
        ) : null}
        <div className={styles.focusActions}>
          <ActionLink to={item.to}>{item.action}</ActionLink>
          {restCount > 0 && (
            <a href="#viec-can-lam" className={styles.moreLink}>
              Xem {restCount} việc khác
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

const startWays = [
  {
    icon: 'shoppingBag',
    title: 'Mua lẻ',
    text: 'Chọn hoa đang bán, thêm vào giỏ rồi thanh toán.',
    to: '/hoa',
    action: 'Xem hoa đang bán',
  },
  {
    icon: 'fileText',
    title: 'Đặt sỉ theo báo giá',
    text: 'Gửi số lượng và ngày cần, nhận chào giá từ nhiều vườn rồi chốt và đặt cọc.',
    to: '/yeu-cau-bao-gia/tao',
    action: 'Tạo yêu cầu báo giá',
  },
  {
    icon: 'ticket',
    title: 'Tham quan vườn',
    text: 'Chọn vườn, ngày và giờ; nhận vé có mã QR để vào vườn.',
    to: '/trai-nghiem',
    action: 'Đặt lịch tham quan vườn',
  },
] as const;

/** Tài khoản chưa có gì: ba lối bắt đầu và hoa đang mùa thay cho các khối rỗng. */
function Start() {
  return (
    <>
      <section className={styles.start} aria-labelledby="buyer-start">
        <h2 id="buyer-start">Bắt đầu mua hoa</h2>
        <p>Bạn chưa có đơn, yêu cầu báo giá hay vé tham quan nào.</p>
        <ul className={styles.ways}>
          {startWays.map((way, index) => (
            <li key={way.to} className={`${workspaceStyles.panel} ${styles.way}`}>
              <Icon name={way.icon} />
              <h3>{way.title}</h3>
              <p>{way.text}</p>
              <ActionLink to={way.to} tone={index === 0 ? undefined : 'secondary'}>
                {way.action}
              </ActionLink>
            </li>
          ))}
        </ul>
      </section>
      <SeasonalFlowers />
    </>
  );
}

/** Hoa thật từ dữ liệu trang chủ công khai; lỗi hoặc không có hoa thì không dựng khối. */
function SeasonalFlowers() {
  const home = useQuery({ queryKey: ['home'], queryFn: ({ signal }) => getHome(signal) });
  const seasonal = home.data?.seasonal;
  if (!seasonal?.products.length) return null;
  return (
    <section className={styles.flowers} aria-labelledby="buyer-flowers">
      <div className={workspaceStyles.panelHead}>
        <h2 id="buyer-flowers">{seasonal.inSeason ? 'Hoa đang mùa' : 'Hoa đang bán'}</h2>
        <Link to="/hoa">Xem tất cả hoa</Link>
      </div>
      <div className={styles.flowerGrid}>
        {seasonal.products.slice(0, 6).map((product) => (
          <ProductCard key={product.id} product={product} headingLevel={3} />
        ))}
      </div>
    </section>
  );
}

function EmptyTodo() {
  return (
    <section
      className={workspaceStyles.panel}
      id="viec-can-lam"
      data-buyer-tasks
      aria-labelledby="buyer-todo"
    >
      <h2 id="buyer-todo">Việc cần làm</h2>
      <Empty
        compact
        illustration="chrysanthemum-8"
        title="Không có việc nào đang chờ bạn."
        action={{ label: 'Xem hoa đang mùa', to: '/hoa' }}
      >
        Chưa có chào giá, khoản thanh toán hoặc phần hàng nào cần bạn xác nhận.
      </Empty>
    </section>
  );
}

function Todo({
  items,
  shownTotal,
  totalActionCount,
}: {
  items: BuyerTodo[];
  shownTotal: number;
  totalActionCount: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, INITIAL_REST_LIMIT);
  const hiddenCount = items.length - visible.length;
  return (
    <section
      className={workspaceStyles.panel}
      id="viec-can-lam"
      data-buyer-tasks
      aria-labelledby="buyer-todo"
    >
      <div className={workspaceStyles.panelHead}>
        <h2 id="buyer-todo">Việc cần làm khác ({items.length})</h2>
        <p className={styles.todoLinks}>
          <Link to="/yeu-cau-bao-gia?den-luot=1">Báo giá đến lượt</Link>
          <Link to="/don-hang">Đơn sỉ</Link>
          <Link to="/don-mua">Đơn lẻ</Link>
          <Link to="/ve-tham-quan">Vé tham quan</Link>
        </p>
      </div>
      <ul className={workspaceStyles.rowList}>
        {visible.map((item) => {
          const left = item.deadline ? remaining(item.deadline) : null;
          const isUrgent = item.status === 'late' || Boolean(left?.urgent);
          return (
            <ListRow
              key={item.key}
              to={item.to}
              accent={
                item.status === 'late' || left?.text === 'đã quá hạn'
                  ? 'late'
                  : item.status === 'your_turn'
                    ? 'turn'
                    : undefined
              }
              title={item.title}
              meta={item.meta}
              statuses={
                item.status === 'late' || item.status === 'your_turn' ? undefined : (
                  <StatusPill status={item.status} label={item.statusLabel} />
                )
              }
              right={
                left && (
                  <>
                    <span className={styles.due}>
                      {item.deadlineLabel} <strong>{item.deadlineText}</strong>
                    </span>
                    <span className={`${styles.due} ${isUrgent ? styles.dueUrgent : ''}`.trim()}>
                      {left.text}
                    </span>
                  </>
                )
              }
              action={
                <ActionLink to={item.to} tone="secondary">
                  {item.action}
                </ActionLink>
              }
            />
          );
        })}
      </ul>
      {items.length > INITIAL_REST_LIMIT && (
        <div className={styles.expandRow}>
          <Button
            type="button"
            tone="quiet"
            aria-expanded={expanded}
            onClick={() => setExpanded((old) => !old)}
          >
            {expanded ? 'Thu gọn danh sách' : `Xem thêm ${hiddenCount} việc`}
          </Button>
        </div>
      )}
      {totalActionCount > shownTotal && (
        <p className={workspaceStyles.todoMore}>
          Đang hiện {shownTotal} trong {totalActionCount} việc, hạn gần nhất trước.
        </p>
      )}
    </section>
  );
}

function InTransit({ data }: { data: BuyerDashboardData }) {
  if (!data.inTransit.length) return null;
  return (
    <section className={workspaceStyles.panel} id="dang-giao" aria-labelledby="buyer-moving">
      <h2 id="buyer-moving">Đang giao</h2>
      <ul className={workspaceStyles.rowList}>
        {data.inTransit.map((item) => (
          <ListRow
            key={item.id}
            to={orderPath(item.kind, item.id)}
            title={item.title}
            meta={`${item.code} · ${orderKinds[item.kind]}`}
            statuses={<StatusPill status="in_transit" label="Đang giao" />}
          />
        ))}
      </ul>
    </section>
  );
}

function NextTicket({
  tours,
  primary = false,
}: {
  tours: BuyerDashboardData['upcomingTours'];
  /** Đặt vé lên đầu khi khách không có việc nào khác cần xử lý. */
  primary?: boolean;
}) {
  const [tour, ...moreTours] = tours;
  // Mã QR chỉ có ở chi tiết vé; máy chủ kiểm tra vé thuộc về người đang đăng nhập.
  const ticket = useWorkspaceQuery<TourBookingDetail>(
    '/api/tour-bookings/' + tour.code,
    tour.status === 'confirmed',
  );
  useTicketRefresh(ticket.data && [ticket.data], ticket);
  const current = tour.status === 'confirmed' && ticket.data ? ticket.data : tour;
  return (
    <section
      className={`${workspaceStyles.panel} ${styles.nextTicket} ${primary ? styles.nextTicketPrimary : ''}`.trim()}
      aria-labelledby="buyer-ticket"
    >
      <div className={workspaceStyles.panelHead}>
        <h2 id="buyer-ticket">Vé tham quan tiếp theo</h2>
        <Link to="/ve-tham-quan">Tất cả vé của bạn</Link>
      </div>
      <div className={styles.next}>
        <div className={styles.nextHead}>
          <strong>{tour.experienceTitle}</strong>
          <StatusPill status={current.status} label={tourBookingLabel(current)} />
        </div>
        <FactList
          className={styles.nextFacts}
          items={[
            { label: 'Mã vé', value: tour.code },
            { label: 'Vườn', value: tour.farmName },
            { label: 'Ngày', value: date(tour.visitDate) },
            { label: 'Giờ', value: `${tour.startTime}–${tour.endTime}` },
            { label: 'Số khách', value: `${tour.guests} khách` },
          ]}
        />
        <div className={styles.nextPass}>
          {tour.status !== 'confirmed' ? null : ticket.isSuccess && ticket.data.qrImage ? (
            <img src={ticket.data.qrImage} alt={`Mã QR vé ${tour.code}`} width={136} height={136} />
          ) : (
            <span className={styles.qrPlaceholder}>
              {ticket.isPending ? 'Đang tải mã QR…' : 'Mở vé để xem chi tiết'}
            </span>
          )}
          <ActionLink to={'/ve-tham-quan/' + tour.code} tone={primary ? undefined : 'secondary'}>
            Mở vé
          </ActionLink>
        </div>
      </div>
      {moreTours.length > 0 && (
        <ul className={workspaceStyles.rowList}>
          {moreTours.map((item) => (
            <ListRow
              key={item.id}
              to={'/ve-tham-quan/' + item.code}
              title={item.experienceTitle}
              meta={`${item.code}, ${date(item.visitDate)} ${item.startTime}–${item.endTime}, ${item.farmName}`}
              statuses={<StatusPill status={item.status} label={tourBookingLabel(item)} />}
              action={
                <ActionLink to={'/ve-tham-quan/' + item.code} tone="secondary">
                  Mở vé
                </ActionLink>
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

type RecentOrder = BuyerDashboardData['recentOrders'][number];

/** Gom màu trạng thái trong bảng "Đơn gần đây" về 4 nhóm dễ quét thay vì 5–6 màu khác nhau. */
function recentStatusTone(status: string): PillTone {
  if (status === 'completed' || status === 'delivered') return 'success';
  if (status === 'disputed' || status === 'late') return 'danger';
  if (status === 'pending_payment' || status === 'awaiting_deposit') return 'warn';
  if (
    status === 'confirmed' ||
    status === 'preparing' ||
    status === 'in_transit' ||
    status === 'in_production' ||
    status === 'accepted' ||
    status === 'bidding' ||
    status === 'sent'
  ) {
    return 'info';
  }
  return 'neutral';
}

const recentColumns: Column<RecentOrder>[] = [
  { key: 'code', header: 'Mã đơn', title: true, nowrap: true, cell: (row) => row.code },
  { key: 'title', header: 'Nội dung', cell: (row) => row.title },
  { key: 'kind', header: 'Loại', cell: (row) => orderKinds[row.kind] },
  {
    key: 'status',
    header: 'Trạng thái',
    bare: true,
    cell: (row) => (
      <StatusPill
        status={row.status}
        tone={recentStatusTone(row.status)}
        label={(row.kind === 'retail' ? retailStates : orderStatuses)[row.status]}
      />
    ),
  },
  { key: 'total', header: 'Tổng tiền', numeric: true, cell: (row) => vnd(row.totalVnd) },
  { key: 'created', header: 'Ngày đặt', numeric: true, cell: (row) => date(row.createdAt) },
];

function RecentOrders({ orders }: { orders: RecentOrder[] }) {
  return (
    <section className={workspaceStyles.panel}>
      <div className={workspaceStyles.panelHead}>
        <h2>Đơn gần đây</h2>
        {orders.length > 0 && (
          <p>
            <ActionLink to="/don-mua" tone="quiet">
              Đơn mua lẻ
            </ActionLink>
            <ActionLink to="/don-hang" tone="quiet">
              Đơn sỉ
            </ActionLink>
          </p>
        )}
      </div>
      <DataTable
        label="Đơn gần đây"
        columns={recentColumns}
        rows={orders}
        rowKey={(row) => row.id}
        rowHref={(row) => orderPath(row.kind, row.id)}
        emptyTitle="Bạn chưa đặt đơn nào"
        emptyIcon="shoppingBag"
        emptyAction={<ActionLink to="/hoa">Xem hoa đang bán</ActionLink>}
      />
    </section>
  );
}
