import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import {
  ActionLink,
  Empty,
  ErrorState,
  Segmented,
  SkeletonCard,
  MoreLink,
} from '../../components/ui';
import { vnd } from '../../lib/format';
import { getAdminAnalytics, type AdminAnalyticsResponse, type Period } from '../analytics/api';
import { RevenueChart, RevenueLegend } from '../analytics/charts/revenue-chart';
import { revenueSeries } from '../analytics/charts/revenue-data';
import { countChange, revenueChange } from '../analytics/delta';
import { KpiList, type Kpi } from '../analytics/kpi';
import { FINANCE_ROLES, MODERATOR_ROLES, ORDER_ADMIN_ROLES, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { adminDateLine } from './admin-date-line';
import styles from './admin-overview.module.css';
import { BqlVillageMap } from './bql-village-map';
import { AdminWorkList } from './admin-work-list';
import { Workspace } from './layout';
import { buildAdminWorkGroups, useAdminWorkOverview } from './work-items';

const PERIODS: { value: Period; label: string; days: number }[] = [
  { value: '7d', label: '7 ngày', days: 7 },
  { value: '30d', label: '30 ngày', days: 30 },
  { value: '90d', label: '90 ngày', days: 90 },
];

export function AdminOverview() {
  return (
    <Protected roles={[...new Set([...MODERATOR_ROLES, ...ORDER_ADMIN_ROLES])]}>
      <AdminDashboard />
    </Protected>
  );
}

function AdminDashboard() {
  const user = useSession().data?.user;
  const [params, setParams] = useSearchParams();
  const period = PERIODS.find((item) => item.value === params.get('ky')) ?? PERIODS[1]!;
  const work = useAdminWorkOverview(user);
  const groups = work.data ? buildAdminWorkGroups(work.data) : [];
  const finance = user?.role === 'super_admin' || FINANCE_ROLES.some((role) => role === user?.role);
  const figures = useQuery({
    queryKey: ['overview', user?.id, 'admin-figures', period.value],
    queryFn: ({ signal }) => getAdminAnalytics(period.value, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  return (
    <Workspace
      title="Tổng quan"
      subtitle={adminDateLine()}
      actions={
        <div className={styles.headActions}>
          <Segmented
            label="Kỳ xem số liệu"
            value={period.value}
            options={PERIODS}
            onChange={(value) => setParams(value === '30d' ? {} : { ky: value }, { replace: true })}
          />
          <ActionLink to="/quan-tri/thong-ke" tone="secondary">
            Xem số liệu
          </ActionLink>
        </div>
      }
    >
      <section className={styles.figures} aria-label={`${period.days} ngày qua`}>
        {figures.isPending ? (
          <div className={finance ? styles.loadingTall : styles.loading}>
            <SkeletonCard lines={finance ? 6 : 1} />
          </div>
        ) : figures.isError ? (
          <ErrorState error={figures.error} retry={() => void figures.refetch()} />
        ) : (
          <Figures data={figures.data} days={period.days} />
        )}
      </section>

      <div className={styles.columns}>
        <section className={styles.card} aria-labelledby="admin-todo">
          <h2 id="admin-todo" className={styles.cardTitle}>
            Việc cần xử lý
          </h2>
          {work.isPending ? (
            <div className={styles.cardBody}>
              <SkeletonCard lines={4} />
            </div>
          ) : work.isError ? (
            <ErrorState error={work.error} retry={() => void work.refetch()} />
          ) : !groups.length ? (
            <Empty compact illustration={null} title="Mọi việc đã xong.">
              Hiện không có mục nào đang chờ bạn xử lý.
            </Empty>
          ) : (
            <AdminWorkList groups={groups} />
          )}
        </section>
        {finance ? <TopFarms data={figures.data} /> : <BqlVillageMap />}
      </div>
    </Workspace>
  );
}

function Figures({ data, days }: { data: AdminAnalyticsResponse; days: number }) {
  const { overview, previous, operations, finance } = data;
  const orders = overview.wholesaleOrders + overview.retailOrders;
  const pending = operations.kycFunnel.pending;
  const kpis: Kpi[] = [
    {
      label: 'Đơn hàng',
      value: orders.toLocaleString('vi-VN'),
      change: countChange(orders, previous && previous.wholesaleOrders + previous.retailOrders),
      note: `${overview.wholesaleOrders} sỉ, ${overview.retailOrders} lẻ`,
    },
    {
      label: 'Vé tham quan',
      value: overview.tourBookings.toLocaleString('vi-VN'),
      change: countChange(overview.tourBookings, previous?.tourBookings),
    },
    finance
      ? { label: 'Đang ký quỹ', value: vnd(finance.escrow.pendingEscrowVnd) }
      : { label: 'Khiếu nại mới', value: overview.disputesOpened.toLocaleString('vi-VN') },
    {
      label: 'Nhà vườn hoạt động',
      value: overview.activeFarms.toLocaleString('vi-VN'),
      note: pending ? `${pending} chờ duyệt` : undefined,
    },
  ];
  if (!finance) return <KpiList items={kpis} layout="row" />;

  const total = finance.channels.total.gmvVnd;
  const series = revenueSeries(data);
  const change = previous?.gmvVnd == null ? null : revenueChange(total, previous.gmvVnd);
  return (
    <div className={styles.revenue}>
      <div className={styles.revenueMain}>
        <div className={styles.revenueHead}>
          <div>
            <p className={styles.label}>Doanh số {days} ngày qua</p>
            <p className={styles.big}>
              {BigInt(total).toLocaleString('vi-VN')} <small>đ</small>
            </p>
            {change && previous?.gmvVnd != null && (
              <p className={styles.change}>
                <strong className={styles[change.tone]}>{change.text}</strong>
                {change.tone !== 'flat' && (
                  <span>
                    {' '}
                    so với {days} ngày trước ({vnd(previous.gmvVnd)})
                  </span>
                )}
              </p>
            )}
          </div>
          <RevenueLegend split={series.split} />
        </div>
        <RevenueChart title="Doanh số" series={series} />
      </div>
      <KpiList items={kpis} layout="rail" />
    </div>
  );
}

/** Năm nhà vườn doanh số cao nhất trong kỳ; thanh so theo vườn đứng đầu. */
function TopFarms({ data }: { data: AdminAnalyticsResponse | undefined }) {
  const farms = (data?.finance?.farmLeaderboard ?? [])
    .filter((farm) => BigInt(farm.gmvVnd) > 0n)
    .slice(0, 5);
  const max = Math.max(...farms.map((farm) => Number(farm.gmvVnd)), 1);
  return (
    <section className={styles.card} aria-labelledby="admin-top-farms">
      <div className={styles.cardHead}>
        <h2 id="admin-top-farms">Nhà vườn bán chạy</h2>
        <MoreLink to="/quan-tri/thong-ke">Xem tất cả</MoreLink>
      </div>
      {!data ? (
        <div className={styles.cardBody}>
          <SkeletonCard lines={4} />
        </div>
      ) : farms.length === 0 ? (
        <p className={styles.quiet}>Chưa có nhà vườn nào phát sinh doanh số trong kỳ.</p>
      ) : (
        <ol className={styles.farms}>
          {farms.map((farm) => (
            <li key={farm.artisanId}>
              <span>
                <Link to={`/nha-vuon/${farm.slug}`}>{farm.farmName}</Link>
                <strong>{vnd(farm.gmvVnd)}</strong>
              </span>
              <span className={styles.track} aria-hidden="true">
                <i style={{ inlineSize: `${(Number(farm.gmvVnd) / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
