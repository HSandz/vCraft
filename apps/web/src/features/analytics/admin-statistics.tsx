import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Segmented } from '../../components/ui';
import { decimal } from '../../lib/format';
import { PeriodInfo } from './period-info';
import { useMinWidth } from '../../lib/media-query';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { vnd } from '../payments/commercial';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  adminStatisticsPermissions,
  canAggregateWeekly,
  collapseSeriesToWeeks,
  type AdminStatisticsPermissions,
} from './admin-chart';
import { getAdminAnalytics, type AdminAnalyticsResponse, type Period } from './api';
import { RevenueChart, RevenueLegend } from './charts/revenue-chart';
import { CHANNELS, revenueSeries } from './charts/revenue-data';
import { countChange, revenueChange } from './delta';
import { KpiList, type Kpi } from './kpi';
import styles from './admin-statistics.module.css';

const PERIODS: { value: Period; label: string }[] = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '90d', label: '90 ngày' },
  { value: '12m', label: '12 tháng' },
];
const BQL = ['admin', 'super_admin', 'moderator', 'coordinator', 'finance_admin'] as const;
const pct = (bps: number) => `${decimal(bps / 100)}%`;
const count = (value: number) => value.toLocaleString('vi-VN');

export function AdminAnalyticsPage() {
  return (
    <Protected roles={[...BQL]}>
      <AdminStatistics />
    </Protected>
  );
}

function AdminStatistics() {
  const user = useSession().data?.user;
  const [params, setParams] = useSearchParams();
  const period: Period = PERIODS.find((item) => item.value === params.get('ky'))?.value ?? '30d';
  const perms = adminStatisticsPermissions(user?.role);
  const query = useQuery({
    queryKey: ['admin-analytics', period],
    queryFn: ({ signal }) => getAdminAnalytics(period, signal),
  });
  return (
    <Workspace
      title="Thống kê vận hành làng hoa"
      actions={
        <div className={styles.headActions}>
          <Segmented
            label="Chọn kỳ thống kê"
            value={period}
            options={PERIODS}
            onChange={(value) => setParams(value === '30d' ? {} : { ky: value }, { replace: true })}
          />
          {query.data && !query.data.financeRestricted && (
            <a
              className={styles.csv}
              href={`/api/admin/analytics/export.csv?period=${period}`}
              download
            >
              Tải CSV đối soát
            </a>
          )}
        </div>
      }
    >
      <QueryContent query={query}>{(data) => <Report data={data} perms={perms} />}</QueryContent>
    </Workspace>
  );
}

function Report({
  data,
  perms,
}: {
  data: AdminAnalyticsResponse;
  perms: AdminStatisticsPermissions;
}) {
  const { overview, previous, finance } = data;
  const orders = overview.wholesaleOrders + overview.retailOrders;
  const kpis: Kpi[] = [
    {
      label: 'Nhà vườn đang hoạt động',
      value: count(overview.activeFarms),
      note: `${count(overview.activeBuyers)} người mua`,
    },
    {
      label: 'Đơn sỉ và bán lẻ',
      value: count(orders),
      change: countChange(orders, previous && previous.wholesaleOrders + previous.retailOrders),
      note: `${overview.wholesaleOrders} sỉ, ${overview.retailOrders} lẻ`,
    },
    {
      label: 'Lượt đặt tham quan',
      value: count(overview.tourBookings),
      change: countChange(overview.tourBookings, previous?.tourBookings),
    },
    {
      label: 'Khiếu nại đã xử lý',
      value: overview.disputesOpened ? pct(overview.disputeResolveRateBps) : '—',
      note: `${overview.disputesResolved}/${overview.disputesOpened} vụ`,
    },
  ];
  return (
    <div className={styles.page}>
      <PeriodInfo data={data} />
      <section className={styles.card} aria-label="Số liệu chính">
        <KpiList items={kpis} layout="row" />
      </section>

      {finance ? (
        <>
          <Revenue data={data} />
          <>
            <Channels finance={finance} />
            <div className={styles.halves}>
              <Escrow finance={finance} />
              <Overdue alerts={data.operations.slaAlerts} perms={perms} />
            </div>
          </>
        </>
      ) : (
        <p className={`${styles.card} ${styles.restricted}`}>
          Số liệu tài chính chi tiết và xuất CSV chỉ hiển thị cho Quản trị tài chính hoặc Quản trị
          viên cao cấp.
        </p>
      )}

      <div className={finance ? styles.halves : styles.thirds}>
        <RfqFunnel funnel={data.operations.rfqFunnel} />
        <FarmApproval funnel={data.operations.kycFunnel} canOpen={perms.canViewArtisans} />
        {!finance && <Overdue alerts={data.operations.slaAlerts} perms={perms} />}
      </div>

      <div className={finance ? styles.halves : undefined}>
        {finance && <Ranking farms={finance.farmLeaderboard} />}
        <Categories categories={data.categories} />
      </div>
    </div>
  );
}

function Card({
  title,
  aside,
  flush = false,
  children,
}: {
  title: string;
  aside?: ReactNode;
  /** Bảng chạy sát mép khung. */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.card}>
      <div className={styles.cardHead}>
        <h2>{title}</h2>
        {aside}
      </div>
      <div className={flush ? undefined : styles.cardBody}>{children}</div>
    </section>
  );
}

function Revenue({ data }: { data: AdminAnalyticsResponse }) {
  const wideChart = useMinWidth(640);
  const [granularity, setGranularity] = useState<'auto' | 'day' | 'week'>('auto');
  const rawSeries = revenueSeries(data);
  const supportsWeekly = canAggregateWeekly(rawSeries);
  const useWeekly =
    supportsWeekly && (granularity === 'week' || (granularity === 'auto' && !wideChart));
  const series = useWeekly ? collapseSeriesToWeeks(rawSeries) : rawSeries;
  const total = data.finance!.channels.total.gmvVnd;
  const before = data.previous?.gmvVnd;
  const change = before == null ? null : revenueChange(total, before);
  return (
    <section className={`${styles.card} ${styles.revenue}`} aria-labelledby="stats-revenue">
      <div className={styles.revenueHead}>
        <div>
          <h2 id="stats-revenue" className={styles.label}>
            Doanh số toàn sàn
          </h2>
          <p className={styles.big}>
            {BigInt(total).toLocaleString('vi-VN')} <small>đ</small>
          </p>
          <p className={styles.label}>Theo ngày tất toán, gồm phí giao nếu có, đã trừ tiền hoàn.</p>
          {change && (
            <p className={styles.label}>
              <strong className={styles[change.tone]}>{change.text}</strong>
              {change.tone !== 'flat' && <span> so với kỳ trước ({vnd(before!)})</span>}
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
      <RevenueChart title="Doanh thu toàn sàn" series={series} />
    </section>
  );
}

type Finance = NonNullable<AdminAnalyticsResponse['finance']>;

function Channels({ finance }: { finance: Finance }) {
  const total = Number(finance.channels.total.gmvVnd);
  const share = (gmv: string) => (total ? `${decimal((Number(gmv) / total) * 100)}%` : '—');
  const matched = finance.escrow.mismatchVnd === '0';
  return (
    <Card
      title="Doanh số toàn sàn và đối soát ký quỹ"
      flush
      aside={
        <span className={matched ? styles.ok : styles.warn}>
          Chênh lệch ký quỹ: {vnd(finance.escrow.mismatchVnd)}
        </span>
      }
    >
      <Scroll label="Doanh số theo kênh">
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Kênh</th>
              <th scope="col" className={styles.num}>
                Doanh số
              </th>
              <th scope="col" className={styles.num}>
                Phí sàn
              </th>
              <th scope="col" className={styles.num}>
                Nhà vườn nhận
              </th>
              <th scope="col" className={styles.num}>
                Tỷ trọng
              </th>
            </tr>
          </thead>
          <tbody>
            {[
              ...CHANNELS.map((channel) => ({ ...channel, row: finance.channels[channel.key] })),
              { key: 'total', label: 'Tổng toàn sàn', color: null, row: finance.channels.total },
            ].map(({ key, label, color, row }) => (
              <tr key={key} className={color ? undefined : styles.totalRow}>
                <th scope="row">
                  {color && <i style={{ background: color }} aria-hidden="true" />}
                  {label}
                </th>
                <td className={styles.num}>{vnd(row.gmvVnd)}</td>
                <td className={styles.num}>{vnd(row.commissionVnd)}</td>
                <td className={styles.num}>{vnd(row.netEarningsVnd)}</td>
                <td className={styles.num}>{share(row.gmvVnd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
    </Card>
  );
}

function Escrow({ finance }: { finance: Finance }) {
  return (
    <Card title="Ký quỹ và chi trả">
      <dl className={styles.figures}>
        <div>
          <dt>Đang ký quỹ</dt>
          <dd>{vnd(finance.escrow.pendingEscrowVnd)}</dd>
        </div>
        <div>
          <dt>Khả dụng trong ví</dt>
          <dd>{vnd(finance.escrow.availableBalanceVnd)}</dd>
        </div>
        <div>
          <dt>Đã chi</dt>
          <dd>{vnd(finance.escrow.totalWithdrawnVnd)}</dd>
        </div>
      </dl>
    </Card>
  );
}

/** Thanh tỷ lệ kèm số; chữ nói đủ nghĩa nên thanh chỉ để nhìn. */
function Bars({
  items,
}: {
  items: { key: string; label: ReactNode; value: number; text: string; tone?: string }[];
}) {
  const max = Math.max(...items.map((item) => item.value), 1);
  return (
    <ul className={styles.bars}>
      {items.map((item) => (
        <li key={item.key}>
          <span>
            <span>{item.label}</span>
            <strong>{item.text}</strong>
          </span>
          <span className={styles.track} aria-hidden="true">
            <i data-tone={item.tone} style={{ inlineSize: `${(item.value / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function RfqFunnel({ funnel }: { funnel: AdminAnalyticsResponse['operations']['rfqFunnel'] }) {
  return (
    <Card title="Phễu yêu cầu báo giá sỉ">
      <Bars
        items={[
          { key: 'sent', label: 'Đã gửi trong kỳ', value: funnel.sent, text: count(funnel.sent) },
          {
            key: 'converted',
            label: 'Chuyển thành đơn hàng',
            value: funnel.converted,
            text: `${count(funnel.converted)} (${pct(funnel.conversionRateBps)})`,
            tone: 'good',
          },
          {
            key: 'unfulfilled',
            label: 'Không thành (hết hạn, thiếu chào giá)',
            value: funnel.unfulfilled,
            text: `${count(funnel.unfulfilled)} (${pct(funnel.unfulfilledRateBps)})`,
            tone: 'bad',
          },
        ]}
      />
    </Card>
  );
}

function FarmApproval({
  funnel,
  canOpen,
}: {
  funnel: AdminAnalyticsResponse['operations']['kycFunnel'];
  canOpen: boolean;
}) {
  const rows = [
    ['active', 'Đang hoạt động', 'good'],
    ['pending', 'Chờ duyệt', 'wait'],
    ['rejected', 'Bị từ chối', 'bad'],
    ['suspended', 'Tạm khóa', 'bad'],
  ] as const;
  return (
    <Card
      title="Phễu duyệt hồ sơ nhà vườn"
      aside={
        canOpen ? (
          <Link to="/quan-tri/duyet-nha-vuon" className={styles.action}>
            Xem hồ sơ
          </Link>
        ) : (
          <span className={styles.ownerNote}>Bộ phận kiểm duyệt</span>
        )
      }
    >
      <Bars
        items={rows.map(([key, label, tone]) => ({
          key,
          label,
          value: funnel[key],
          text: count(funnel[key]),
          tone,
        }))}
      />
    </Card>
  );
}

function Overdue({
  alerts,
  perms,
}: {
  alerts: AdminAnalyticsResponse['operations']['slaAlerts'];
  perms: AdminStatisticsPermissions;
}) {
  const total = alerts.lateAllocations + alerts.openDisputesOver24h;
  return (
    <Card
      title="Việc vận hành quá hạn"
      aside={
        <span className={total ? styles.warn : styles.ok}>{total ? 'Cần xử lý' : 'Ổn định'}</span>
      }
    >
      <dl className={styles.figures}>
        <div>
          <dt>
            {perms.canViewOrders ? (
              <Link to="/quan-tri/don-hang?tre-han=1">Phần việc trễ hạn giao</Link>
            ) : (
              <span>
                Phần việc trễ hạn giao <span className={styles.ownerNote}>(Bộ phận điều phối)</span>
              </span>
            )}
          </dt>
          <dd>{count(alerts.lateAllocations)}</dd>
        </div>
        <div>
          <dt>
            {perms.canViewDisputes ? (
              <Link to="/quan-tri/phan-anh">Khiếu nại mở quá 24 giờ</Link>
            ) : (
              <span>
                Khiếu nại mở quá 24 giờ{' '}
                <span className={styles.ownerNote}>(Bộ phận điều phối)</span>
              </span>
            )}
          </dt>
          <dd>{count(alerts.openDisputesOver24h)}</dd>
        </div>
      </dl>
    </Card>
  );
}

function Ranking({ farms }: { farms: Finance['farmLeaderboard'] }) {
  const rows = farms.filter((farm) => BigInt(farm.gmvVnd) > 0n);
  return (
    <Card title="Bảng xếp hạng nhà vườn trong kỳ" flush>
      {!rows.length ? (
        <p className={styles.quiet}>Chưa có giao dịch hoàn tất trong kỳ.</p>
      ) : (
        <Scroll label="Bảng xếp hạng nhà vườn trong kỳ">
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Nhà vườn</th>
                <th scope="col" className={styles.num}>
                  Doanh số
                </th>
                <th scope="col" className={styles.num}>
                  Thực nhận
                </th>
                <th scope="col" className={styles.num}>
                  Vé
                </th>
                <th scope="col" className={styles.num}>
                  Đánh giá
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((farm) => (
                <tr key={farm.artisanId}>
                  <th scope="row">
                    <Link to={`/nha-vuon/${farm.slug}`}>{farm.farmName}</Link>
                  </th>
                  <td className={styles.num}>{vnd(farm.gmvVnd)}</td>
                  <td className={styles.num}>{vnd(farm.netEarningsVnd)}</td>
                  <td className={styles.num}>{farm.tourBookingsCount}</td>
                  <td className={styles.num}>
                    {farm.ratingAverage > 0 ? `${decimal(farm.ratingAverage)}★` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
      )}
    </Card>
  );
}

/** Thanh xếp theo số sản phẩm đang bán; doanh số bán lẻ trong kỳ ghi cạnh nếu có. */
function Categories({ categories }: { categories: AdminAnalyticsResponse['categories'] }) {
  const rows = categories
    .filter((cat) => cat.visibleProducts > 0 || BigInt(cat.retailGmvVnd) > 0n)
    .sort((a, b) => b.visibleProducts - a.visibleProducts);
  return (
    <Card title="Theo loại hoa">
      <p className={styles.quiet}>
        Giá trị hoa theo ngày tạo đơn lẻ đã được xác nhận. Chưa tính phí giao và chưa trừ hoàn một
        phần.
      </p>
      {!rows.length ? (
        <p className={styles.quiet}>
          Chưa có sản phẩm hiển thị hoặc đơn bán lẻ được xác nhận trong kỳ.
        </p>
      ) : (
        <Bars
          items={rows.map((cat) => ({
            key: cat.categoryName,
            label: cat.categoryName,
            value: cat.visibleProducts,
            text:
              `${count(cat.visibleProducts)} sản phẩm` +
              (BigInt(cat.retailGmvVnd) > 0n ? `, đã đặt ${vnd(cat.retailGmvVnd)}` : ''),
          }))}
        />
      )}
    </Card>
  );
}

/** Bảng rộng cuộn ngang trên màn hẹp; vùng cuộn nhận focus để dùng được bằng bàn phím. */
function Scroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className={styles.scroll}
      role="region"
      aria-label={`${label} (bảng số liệu, cuộn ngang)`}
      tabIndex={0}
    >
      {children}
    </div>
  );
}
