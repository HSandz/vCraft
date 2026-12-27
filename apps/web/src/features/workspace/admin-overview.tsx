import { useState } from 'react';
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
import { Icon } from '../../components/icons';
import { useMinWidth } from '../../lib/media-query';
import { useFactorStatus } from '../auth/two-factor';
import { resolveFactorGate } from '../payments/finance-rules';
import { vnd } from '../../lib/format';
import { canAggregateWeekly, collapseSeriesToWeeks } from '../analytics/admin-chart';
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
import { buildAdminWorkGroups, useAdminWorkOverview, type AdminWorkGroupView } from './work-items';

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
  const finance = FINANCE_ROLES.some((role) => role === user?.role);
  const figures = useQuery({
    queryKey: ['overview', user?.id, 'admin-figures', period.value],
    queryFn: ({ signal }) => getAdminAnalytics(period.value, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const late = groups.find((group) => group.key === 'lateOrders');
  const queues = groups.filter(
    ({ key }) => key === 'receipts' || key === 'refunds' || key === 'payouts',
  );
  const financeFirst = user?.role === 'finance_admin' && queues.length > 0;
  const showLatePriority = !work.isError && !financeFirst && Boolean(late?.items.length);
  const priority = !work.isError && (financeFirst || showLatePriority);
  const shownPriorityItems = showLatePriority && late ? late.items.slice(0, 2) : [];
  const excludedKeys = new Set(shownPriorityItems.map((item) => item.key));
  const statsPath =
    period.value === '30d' ? '/quan-tri/thong-ke' : `/quan-tri/thong-ke?ky=${period.value}`;

  return (
    <Workspace title="Bàn điều hành" subtitle={adminDateLine()}>
      {priority &&
        (financeFirst ? (
          <FinancePriority groups={queues} />
        ) : (
          late && (
            <section className={styles.urgent} aria-label="Cần xử lý trước">
              <div className={styles.priorityHeading}>
                <div className={styles.priorityTitleRow}>
                  <h2>Cần xử lý trước</h2>
                  <span className={styles.urgentCountPill}>
                    {late.total.toLocaleString('vi-VN')} đơn trễ hạn
                  </span>
                </div>
                <MoreLink to={late.all}>Xem tất cả</MoreLink>
              </div>
              <ul className={styles.urgentList}>
                {shownPriorityItems.map((item) => (
                  <li key={item.key}>
                    <Link to={item.to} className={styles.urgentOrder}>
                      <span className={styles.urgentOrderText}>
                        <strong>{item.title}</strong>
                        {item.meta && <small>{item.meta}</small>}
                      </span>
                      <span className={styles.urgentOrderDue}>{item.rightTop}</span>
                      <Icon name="arrowRight" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )
        ))}
      <section className={styles.figures} aria-label={`${period.days} ngày qua`}>
        <div className={styles.periodControl}>
          <Segmented
            label="Kỳ xem số liệu"
            value={period.value}
            options={PERIODS}
            onChange={(value) => setParams(value === '30d' ? {} : { ky: value }, { replace: true })}
          />
          <Link to={statsPath} aria-label="Chi tiết số liệu">
            Chi tiết <Icon name="arrowRight" />
          </Link>
        </div>
        {figures.isPending ? (
          <div className={finance ? styles.loadingTall : styles.loading}>
            <SkeletonCard lines={finance ? 6 : 1} />
          </div>
        ) : figures.isError ? (
          <ErrorState error={figures.error} retry={() => void figures.refetch()} />
        ) : (
          <Figures
            data={figures.data}
            days={PERIODS.find((p) => p.value === figures.data.period)?.days ?? period.days}
          />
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
            <AdminWorkList groups={groups} excludeKeys={excludedKeys} />
          )}
        </section>
        {finance ? <TopFarms data={figures.data} statsPath={statsPath} /> : <BqlVillageMap />}
      </div>
    </Workspace>
  );
}

function FinancePriority({ groups }: { groups: AdminWorkGroupView[] }) {
  const status = useFactorStatus();
  const gate = resolveFactorGate(status.data, status.isError);
  const head = groups[0]!;
  const label =
    gate === 'setup'
      ? 'Chưa thiết lập 2FA'
      : gate === 'verify'
        ? 'Phiên cần xác thực 2FA'
        : 'Đang chờ xử lý';
  const gated = gate === 'setup' || gate === 'verify';
  return (
    <section className={styles.finance} aria-label="Việc tài chính">
      <div className={styles.lead} data-gated={gated || undefined}>
        <strong className={styles.priorityLabel}>{label}</strong>
        <h2>
          {head.total.toLocaleString('vi-VN')} {head.label.toLocaleLowerCase('vi-VN')}
        </h2>
        {gate === 'loading' ? (
          <p role="status">Đang kiểm tra phiên xác thực…</p>
        ) : status.isError ? (
          <ErrorState error={status.error} retry={() => void status.refetch()} />
        ) : (
          <>
            {gated && (
              <p>Bạn vẫn có thể xem các khoản. Cần xác thực hai bước trước khi ghi nhận.</p>
            )}
            <ActionLink to={gated ? '/tai-khoan?muc=bao-mat#xac-thuc-hai-buoc' : head.all}>
              {gate === 'setup'
                ? 'Thiết lập xác thực hai bước'
                : gate === 'verify'
                  ? 'Xác thực phiên'
                  : 'Mở danh sách xử lý'}
              <Icon name="arrowRight" />
            </ActionLink>
          </>
        )}
      </div>
      <div className={styles.queueLinks}>
        <h3>
          {groups.reduce((sum, group) => sum + group.total, 0).toLocaleString('vi-VN')} việc tài
          chính
        </h3>
        {groups.map((group) => (
          <Link key={group.key} to={group.all}>
            <strong>{group.total.toLocaleString('vi-VN')}</strong>
            <span>{group.label}</span>
            <Icon name="arrowRight" />
          </Link>
        ))}
      </div>
    </section>
  );
}

function Figures({ data, days }: { data: AdminAnalyticsResponse; days: number }) {
  const wideChart = useMinWidth(640);
  const [granularity, setGranularity] = useState<'auto' | 'day' | 'week'>('auto');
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
  const rawSeries = revenueSeries(data);
  const supportsWeekly = canAggregateWeekly(rawSeries);
  const useWeekly =
    supportsWeekly && (granularity === 'week' || (granularity === 'auto' && !wideChart));
  const series = useWeekly ? collapseSeriesToWeeks(rawSeries) : rawSeries;
  const change = previous?.gmvVnd == null ? null : revenueChange(total, previous.gmvVnd);
  return (
    <div className={styles.revenue}>
      <div className={styles.revenueMain}>
        <div className={styles.revenueHead}>
          <div>
            <p className={styles.label}>Doanh số · {days} ngày qua</p>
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
          <div className={styles.chartMeta}>
            <RevenueLegend split={series.split} />
            {supportsWeekly && !wideChart && (
              <button
                type="button"
                className={styles.grainToggle}
                aria-pressed={useWeekly}
                onClick={() => setGranularity(useWeekly ? 'day' : 'week')}
              >
                {useWeekly ? 'Xem từng ngày' : 'Gộp theo tuần'}
              </button>
            )}
          </div>
        </div>
        <RevenueChart title="Doanh số" series={series} />
      </div>
      <KpiList items={kpis} layout="rail" />
    </div>
  );
}

/** Năm nhà vườn doanh số cao nhất trong kỳ; thanh so theo vườn đứng đầu. */
function TopFarms({
  data,
  statsPath,
}: {
  data: AdminAnalyticsResponse | undefined;
  statsPath: string;
}) {
  const farms = (data?.finance?.farmLeaderboard ?? [])
    .filter((farm) => BigInt(farm.gmvVnd) > 0n)
    .slice(0, 5);
  const max = Math.max(...farms.map((farm) => Number(farm.gmvVnd)), 1);
  return (
    <section className={styles.card} aria-labelledby="admin-top-farms">
      <div className={styles.cardHead}>
        <h2 id="admin-top-farms">Nhà vườn bán chạy</h2>
        <MoreLink to={statsPath}>Xem tất cả</MoreLink>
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
