import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { Stepper } from '../../components/stepper';
import { QUOTATION_STEPS } from '../../components/stepper-model';
import {
  ActionLink,
  Empty,
  ListRow,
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
import styles from './buyer-dashboard.module.css';
import {
  buildBuyerTodo,
  orderKinds,
  orderPath,
  type BuyerDashboardData,
  type BuyerSidebarCounts,
} from './buyer-work';
import { useWorkspaceQuery } from './data';
import { DataTable, type Column } from './data-table';
import { adminDateLine } from './admin-date-line';
import { BuyerOverviewTiles } from './overview';
import { useBuyerWorkOverview } from './work-items';
import { QueryContent, Workspace } from './layout';
import workspaceStyles from './workspace.module.css';

export function BuyerDashboardPage() {
  return (
    <Protected roles={['member']}>
      <Workspace
        title="Tổng quan mua hàng"
        subtitle={adminDateLine()}
        actions={<ActionLink to="/yeu-cau-bao-gia/tao">Tạo yêu cầu báo giá</ActionLink>}
      >
        <BuyerDashboard />
      </Workspace>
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
  return (
    <>
      <QueryContent query={overview.dashboard} skeleton={<BuyerDashboardSkeleton />}>
        {(data) => {
          const activeWholesale =
            data.latestWholesale &&
            !['cancelled', 'unfulfilled'].includes(data.latestWholesale.status)
              ? data.latestWholesale
              : null;
          const fresh =
            !data.recentOrders.length &&
            !data.upcomingTours.length &&
            !data.inTransit.length &&
            !data.latestWholesale &&
            !buildBuyerTodo(data, {
              turnTotal: overview.turnTotal,
              lateTotal: overview.lateTotal,
            }).length;
          if (fresh) return <Start />;
          const anyNumber = overview.tiles.some((tile) =>
            tile.value ? /[1-9]/.test(tile.value) : Boolean(tile.count),
          );
          return (
            <>
              {(anyNumber || Boolean(overview.error)) && <BuyerOverviewTiles {...overview} />}
              <div className={styles.priorities}>
                <div>
                  <Todo
                    data={data}
                    extra={{ turnTotal: overview.turnTotal, lateTotal: overview.lateTotal }}
                  />
                  <InTransit data={data} />
                </div>
                {data.upcomingTours.length > 0 && <NextTicket tours={data.upcomingTours} />}
              </div>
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
    </>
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

function Todo({ data, extra }: { data: BuyerDashboardData; extra?: BuyerSidebarCounts }) {
  const items = buildBuyerTodo(data, extra);
  return (
    <section
      className={workspaceStyles.panel}
      id="viec-can-lam"
      data-buyer-tasks
      aria-labelledby="buyer-todo"
    >
      <h2 id="buyer-todo">Việc cần làm</h2>
      {!items.length ? (
        <Empty
          compact
          illustration="chrysanthemum-8"
          title="Không có việc nào đang chờ bạn."
          action={{ label: 'Xem hoa đang mùa', to: '/hoa' }}
        >
          Mọi chào giá, đặt cọc và kiểm nhận đều đã xong.
        </Empty>
      ) : (
        <>
          <ul className={workspaceStyles.rowList}>
            {items.map((item, index) => {
              const left = item.deadline ? remaining(item.deadline) : null;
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
                        <span className={styles.due}>{left.text}</span>
                      </>
                    )
                  }
                  action={
                    <ActionLink to={item.to} tone={index === 0 ? undefined : 'secondary'}>
                      {item.action}
                    </ActionLink>
                  }
                />
              );
            })}
          </ul>
          {data.counts.action > items.length && (
            <p className={workspaceStyles.todoMore}>
              Đang hiện {items.length} trong {data.counts.action} việc, hạn gần nhất trước.
            </p>
          )}
        </>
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

function NextTicket({ tours }: { tours: BuyerDashboardData['upcomingTours'] }) {
  const [tour, ...moreTours] = tours;
  // Mã QR chỉ có ở chi tiết vé; máy chủ kiểm tra vé thuộc về người đang đăng nhập.
  const ticket = useWorkspaceQuery<{ qrImage: string | null }>('/api/tour-bookings/' + tour.code);
  return (
    <section
      className={`${workspaceStyles.panel} ${styles.nextTicket}`}
      aria-labelledby="buyer-ticket"
    >
      <div className={workspaceStyles.panelHead}>
        <h2 id="buyer-ticket">Vé tham quan tiếp theo</h2>
        <Link to="/ve-tham-quan">Tất cả vé của bạn</Link>
      </div>
      <div className={styles.next}>
        <div className={styles.nextHead}>
          <strong>{tour.experienceTitle}</strong>
          <StatusPill status={tour.status} label="Đã xác nhận" />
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
          {ticket.data?.qrImage ? (
            <img src={ticket.data.qrImage} alt={`Mã QR vé ${tour.code}`} width={136} height={136} />
          ) : (
            <span className={styles.qrPlaceholder}>
              {ticket.isPending ? 'Đang tải mã QR…' : 'Mở vé để xem mã QR'}
            </span>
          )}
          <ActionLink to={'/ve-tham-quan/' + tour.code} tone="secondary">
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
              statuses={<StatusPill status={item.status} label="Đã xác nhận" />}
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
