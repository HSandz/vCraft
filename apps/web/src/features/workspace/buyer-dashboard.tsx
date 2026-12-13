import { Link } from 'react-router';
import { Stepper } from '../../components/stepper';
import { QUOTATION_STEPS } from '../../components/stepper-model';
import { Ticket } from '../../components/ticket';
import { ActionLink, ListRow, StatusPill } from '../../components/ui';
import { date } from '../../lib/format';
import { remaining } from '../../lib/deadline';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { orderStatuses } from '../orders/api';
import { vnd } from '../payments/commercial';
import { retailStates } from '../retail/api';
import styles from './buyer-dashboard.module.css';
import { buildBuyerTodo, orderKinds, orderPath, type BuyerDashboardData } from './buyer-work';
import { useWorkspaceQuery } from './data';
import { DataTable, type Column } from './data-table';
import { BuyerOverviewTiles } from './overview';
import { RoleBanner } from './role-banner';
import { useBuyerWorkOverview } from './work-items';
import { QueryContent, Workspace } from './layout';
import workspaceStyles from './workspace.module.css';

export function BuyerDashboardPage() {
  return (
    <Protected roles={['member']}>
      <Workspace
        title="Tổng quan mua hàng"
        actions={
          <ActionLink tone="secondary" to="/yeu-cau-bao-gia/tao">
            Tạo yêu cầu báo giá
          </ActionLink>
        }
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

function BuyerDashboard() {
  const user = useSession().data?.user;
  const overview = useBuyerWorkOverview(user, 'dashboard');
  return (
    <>
      <RoleBanner
        role="buyer"
        kicker="Sổ đặt hoa · Khách mua"
        userName={user?.fullName}
        subtitle="Theo dõi chào giá sỉ, tiến trình giao nhận và vé tham quan vườn Tây Tựu."
      />
      <QueryContent query={overview.dashboard}>
        {(data) => {
          const activeWholesale =
            data.latestWholesale &&
            !['cancelled', 'unfulfilled'].includes(data.latestWholesale.status)
              ? data.latestWholesale
              : null;
          return (
            <>
              <BuyerOverviewTiles {...overview} />
              <div className={styles.priorities}>
                <div>
                  <Todo data={data} />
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

function Todo({ data }: { data: BuyerDashboardData }) {
  const items = buildBuyerTodo(data);
  return (
    <section
      className={workspaceStyles.panel}
      id="viec-can-lam"
      data-buyer-tasks
      aria-labelledby="buyer-todo"
    >
      <h2 id="buyer-todo">Việc cần làm</h2>
      {!items.length ? (
        <p className={workspaceStyles.allDone}>Không có việc nào đang chờ bạn.</p>
      ) : (
        <>
          <ul className={workspaceStyles.rowList}>
            {items.map((item, index) => {
              const left = item.deadline ? remaining(item.deadline) : null;
              return (
                <ListRow
                  key={item.key}
                  to={item.to}
                  accent={left?.text === 'đã quá hạn' ? 'late' : undefined}
                  title={item.title}
                  meta={item.meta}
                  statuses={<StatusPill status={item.status} label={item.statusLabel} />}
                  right={
                    left && (
                      <>
                        <span>
                          {item.deadlineLabel} <strong>{item.deadlineText}</strong>
                        </span>
                        <span>{left.text}</span>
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
      <Ticket
        code={tour.code}
        title={tour.experienceTitle}
        farmName={tour.farmName}
        dateLabel={date(tour.visitDate)}
        timeLabel={`${tour.startTime}–${tour.endTime}`}
        guestsLabel={`${tour.guests} khách`}
        status={<StatusPill status={tour.status} label="Đã xác nhận" />}
        media={
          tour.photo ? (
            <img src={tour.photo.medium || tour.photo.thumb} alt={tour.farmName} loading="lazy" />
          ) : undefined
        }
        qr={
          ticket.data?.qrImage ? (
            <img src={ticket.data.qrImage} alt={`Mã QR vé ${tour.code}`} width={136} height={136} />
          ) : (
            <span className={styles.qrPlaceholder}>
              {ticket.isPending ? 'Đang tải mã QR…' : 'Mở vé để xem mã QR'}
            </span>
          )
        }
        actions={
          <ActionLink to={'/ve-tham-quan/' + tour.code} tone="secondary">
            Mở vé
          </ActionLink>
        }
      />
      {moreTours.length > 0 && (
        <ul className={workspaceStyles.rowList}>
          {moreTours.map((item) => (
            <ListRow
              key={item.id}
              to={'/ve-tham-quan/' + item.code}
              title={item.experienceTitle}
              meta={`${item.code} · ${item.farmName} · ${date(item.visitDate)} (${item.startTime}–${item.endTime})`}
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

const recentColumns: Column<RecentOrder>[] = [
  { key: 'code', header: 'Mã đơn', title: true, cell: (row) => row.code },
  { key: 'title', header: 'Nội dung', cell: (row) => row.title },
  { key: 'kind', header: 'Loại', cell: (row) => orderKinds[row.kind] },
  {
    key: 'status',
    header: 'Trạng thái',
    bare: true,
    cell: (row) => (
      <StatusPill
        status={row.status}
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
