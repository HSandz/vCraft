import type { ReactNode } from 'react';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Sparkline } from '../../components/sparkline';
import { StatCard } from '../../components/stat-card';
import { ActionLink } from '../../components/ui';
import { unitName, decimal, responseTime } from '../../lib/format';
import { occasionsInDateRange } from '../../lib/lunar';
import { Protected } from '../auth/pages';
import { vnd } from '../payments/commercial';
import { QueryContent, Workspace } from '../workspace/layout';
import { getAdminAnalytics, getFarmAnalytics, type ChannelBreakdown, type Period } from './api';
import styles from './analytics.module.css';

const PERIODS: { id: Period; label: string }[] = [
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: '90d', label: '90 ngày' },
  { id: '12m', label: '12 tháng' },
];

const BQL = ['admin', 'super_admin', 'moderator', 'coordinator', 'finance_admin'] as const;

const pct = (bps: number) => `${decimal(bps / 100)}%`;

function PeriodToolbar({
  period,
  onChange,
  csvHref,
}: {
  period: Period;
  onChange: (p: Period) => void;
  csvHref?: string;
}) {
  return (
    <div className={styles.toolbar}>
      <div className={styles.periods} role="group" aria-label="Chọn kỳ thống kê">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={period === p.id ? styles.periodActive : styles.periodBtn}
            aria-pressed={period === p.id}
            onClick={() => onChange(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {csvHref && (
        <a className={styles.csvLink} href={csvHref} download>
          Tải CSV đối soát
        </a>
      )}
    </div>
  );
}

function HorizontalBarChart({
  label,
  items,
  tone = 'night',
}: {
  label: string;
  items: { key: string; label: string; value: number; valueText: string }[];
  tone?: 'night' | 'leaf' | 'kraft';
}) {
  const positive = items.filter((item) => item.value > 0);
  if (!positive.length) return null;
  const max = Math.max(...positive.map((item) => item.value), 1);
  const rowHeight = 40;
  const chartHeight = positive.length * rowHeight + 8;
  const barWidth = 420;
  const fillClass =
    tone === 'leaf'
      ? styles.barFillLeaf
      : tone === 'kraft'
        ? styles.barFillKraft
        : styles.barFillNight;
  return (
    <svg
      className={styles.barChart}
      viewBox={`0 0 600 ${chartHeight}`}
      role="img"
      aria-label={`${label}: ${positive.map((i) => `${i.label} ${i.valueText}`).join(', ')}`}
    >
      <title>{label}</title>
      {positive.map((item, idx) => {
        const y = idx * rowHeight + 6;
        const w = Math.max(6, Math.round((item.value / max) * barWidth));
        const shortLabel = item.label.length > 36 ? `${item.label.slice(0, 35)}…` : item.label;
        return (
          <g key={item.key}>
            <text x="0" y={y + 12} className={styles.barLabel}>
              {shortLabel}
            </text>
            <text x="600" y={y + 12} textAnchor="end" className={styles.barValue}>
              {item.valueText}
            </text>
            <rect x="0" y={y + 18} width="600" height="10" rx="5" className={styles.barTrack} />
            <rect
              x="0"
              y={y + 18}
              width={Math.round((w / barWidth) * 600)}
              height="10"
              rx="5"
              className={fillClass}
            >
              <title>
                {item.label}: {item.valueText}
              </title>
            </rect>
          </g>
        );
      })}
    </svg>
  );
}

function RevenueBars({
  title,
  items,
}: {
  title: string;
  items: { label: string; amountVnd: string; hint?: string }[];
}) {
  const values = items.map((item) => BigInt(item.amountVnd));
  const max = values.reduce((m, val) => (val > m ? val : m), 0n);
  const observedDays = values.filter((value) => value > 0n).length;
  const points = values.map((value, index) => ({
    x: 48 + (items.length < 2 ? 0 : (index * 624) / (items.length - 1)),
    y: 210 - (max > 0n ? Number((value * 160n) / max) : 0),
  }));
  const line = points
    .map((point, index) => (index ? 'L' : 'M') + ' ' + point.x + ' ' + point.y)
    .join(' ');
  const isDailyIso =
    items.length >= 2 &&
    /^\d{4}-\d{2}-\d{2}$/.test(items[0]!.label) &&
    /^\d{4}-\d{2}-\d{2}$/.test(items[items.length - 1]!.label);
  const holidays = isDailyIso
    ? (() => {
        const startMs = Date.parse(items[0]!.label + 'T00:00:00Z');
        const endMs = Date.parse(items[items.length - 1]!.label + 'T00:00:00Z');
        const span = endMs - startMs;
        if (span <= 0) return [];
        return occasionsInDateRange(items[0]!.label, items[items.length - 1]!.label).map((occ) => {
          const posMs = Date.parse(occ.isoDate + 'T00:00:00Z');
          const x = 48 + ((posMs - startMs) / span) * 624;
          return { ...occ, x };
        });
      })()
    : [];

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2>{title}</h2>
      </div>
      {observedDays === 0 ? (
        <p className={styles.notice}>Chưa có giao dịch giải ngân trong kỳ đã chọn.</p>
      ) : observedDays < 3 ? (
        <HorizontalBarChart
          label={title}
          items={items
            .filter((item) => BigInt(item.amountVnd) > 0n)
            .map((item) => ({
              key: item.label,
              label: item.label,
              value: Number(item.amountVnd),
              valueText: vnd(item.amountVnd),
            }))}
        />
      ) : (
        <>
          <div className={styles.chartScroll}>
            <svg className={styles.chart} viewBox="0 0 700 260" role="img" aria-label={title}>
              {[50, 100, 150, 210].map((y) => (
                <line key={y} x1="48" x2="672" y1={y} y2={y} className={styles.gridLine} />
              ))}
              {holidays.map((h) => (
                <g key={`${h.isoDate}-${h.shortLabel}`}>
                  <line x1={h.x} x2={h.x} y1="38" y2="210" className={styles.holidayLine} />
                  <text x={h.x} y="30" textAnchor="middle" className={styles.holidayLabel}>
                    {h.shortLabel}
                  </text>
                </g>
              ))}
              <line x1="48" x2="48" y1="40" y2="210" className={styles.axisLine} />
              <line x1="48" x2="672" y1="210" y2="210" className={styles.axisLine} />
              <text x="42" y="54" textAnchor="end" className={styles.axisText}>
                {vnd(max.toString())}
              </text>
              <text x="42" y="214" textAnchor="end" className={styles.axisText}>
                0 đ
              </text>
              <path d={line} className={styles.chartLine} />
              {points.map((point, index) => (
                <g key={items[index]!.label}>
                  <circle cx={point.x} cy={point.y} r="5" className={styles.chartPoint}>
                    <title>
                      {items[index]!.label}: {vnd(items[index]!.amountVnd)}
                    </title>
                  </circle>
                  {(index === 0 || index === items.length - 1 || index % 2 === 0) && (
                    <text x={point.x} y="235" textAnchor="middle" className={styles.axisText}>
                      {items[index]!.label.slice(5)}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
          {holidays.length > 0 && (
            <p className={styles.holidayLegend} aria-label="Dịp lễ hoa trong kỳ">
              <strong>Mốc dịp lễ hoa:</strong>{' '}
              {holidays.map((h) => `${h.name} (${h.isoDate.slice(5)})`).join(' · ')}
            </p>
          )}
        </>
      )}
      {observedDays > 0 && (
        <TableScroll label={title}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>{title}</caption>
            <thead>
              <tr>
                <th>Ngày</th>
                <th className={styles.num}>Doanh số</th>
                {items.some((item) => item.hint) && <th>Chi tiết</th>}
              </tr>
            </thead>
            <tbody>
              {items
                .filter((item) => observedDays >= 3 || BigInt(item.amountVnd) > 0n)
                .map((item) => (
                  <tr key={item.label}>
                    <td>{item.label}</td>
                    <td className={styles.num}>{vnd(item.amountVnd)}</td>
                    {items.some((row) => row.hint) && <td>{item.hint || '—'}</td>}
                  </tr>
                ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
}

export function FarmAnalyticsPage() {
  return (
    <Protected farm={{ owner: true }}>
      <Workspace title="Thống kê nhà vườn">
        <FarmAnalyticsContent />
      </Workspace>
    </Protected>
  );
}

function FarmAnalyticsContent() {
  const [period, setPeriod] = useState<Period>('30d');
  const query = useQuery({
    queryKey: ['farm-analytics', period],
    queryFn: ({ signal }) => getFarmAnalytics(period, signal),
  });

  return (
    <div className={styles.page}>
      <PeriodToolbar
        period={period}
        onChange={setPeriod}
        csvHref={`/api/my/analytics/export.csv?period=${period}`}
      />
      <QueryContent query={query}>
        {(data) => {
          const gmvSeries = data.dailySeries.slice(-14).map((d) => Number(d.gmvVnd));
          const netSeries = data.dailySeries.slice(-14).map((d) => Number(d.netEarningsVnd));
          return (
            <>
              <div className={styles.stats}>
                <StatCard
                  label="Tổng doanh số đã tất toán"
                  value={vnd(data.channels.total.gmvVnd)}
                  icon="chart"
                  hint={`Thực nhận ${vnd(data.channels.total.netEarningsVnd)} · Phí sàn ${vnd(data.channels.total.commissionVnd)}`}
                  sparkline={<Sparkline values={gmvSeries} tone="night" />}
                />
                <StatCard
                  label="Số dư khả dụng"
                  value={vnd(data.wallet.availableBalanceVnd)}
                  icon="wallet"
                  to="/quan-ly/vi-tien"
                  hint={`Chờ giải ngân: ${vnd(data.wallet.pendingEscrowVnd)}`}
                  sparkline={<Sparkline values={netSeries} tone="leaf" />}
                />
                <StatCard
                  label="Tỷ lệ chào giá được chọn"
                  value={data.operations.bidsSubmitted ? pct(data.operations.winRateBps) : '—'}
                  icon="clipboardCheck"
                  hint={`${data.operations.bidsChosen}/${data.operations.bidsSubmitted} chào giá · Phản hồi ${
                    data.operations.medianResponseMinutes === null
                      ? 'Chưa có dữ liệu'
                      : responseTime(data.operations.medianResponseMinutes)
                  }`}
                />
                <StatCard
                  label="Giao đúng hẹn & đánh giá"
                  value={
                    data.operations.deliveriesCount > 0 ? pct(data.operations.onTimeRateBps) : '—'
                  }
                  icon="flowerBed"
                  hint={
                    data.operations.ratingCount > 0
                      ? `${decimal(data.operations.ratingAverage)}★ (${data.operations.ratingCount} đánh giá)`
                      : 'Chưa có đánh giá'
                  }
                />
              </div>

              <div className={styles.grid}>
                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <h2>Doanh thu theo 3 kênh (khớp sổ cái)</h2>
                    <span
                      className={
                        data.channels.total.reconciled && data.wallet.walletMatchesLedger
                          ? styles.badgeOk
                          : styles.badgeWarn
                      }
                    >
                      {data.channels.total.reconciled && data.wallet.walletMatchesLedger
                        ? 'Số dư ví khớp sổ cái'
                        : 'Đang đối soát'}
                    </span>
                  </div>
                  <HorizontalBarChart
                    label="So sánh doanh số theo 3 kênh"
                    items={[
                      {
                        key: 'wholesale',
                        label: 'Bán sỉ B2B',
                        value: Number(data.channels.wholesale.gmvVnd),
                        valueText: vnd(data.channels.wholesale.gmvVnd),
                      },
                      {
                        key: 'retail',
                        label: 'Bán lẻ & hộp mẫu',
                        value: Number(data.channels.retail.gmvVnd),
                        valueText: vnd(data.channels.retail.gmvVnd),
                      },
                      {
                        key: 'tourism',
                        label: 'Tham quan vườn',
                        value: Number(data.channels.tourism.gmvVnd),
                        valueText: vnd(data.channels.tourism.gmvVnd),
                      },
                    ]}
                  />
                  <TableScroll label="Doanh thu theo 3 kênh">
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Kênh</th>
                          <th className={styles.num}>Doanh số</th>
                          <th className={styles.num}>Thực nhận</th>
                          <th className={styles.num}>Phí sàn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          ['Bán sỉ B2B', data.channels.wholesale],
                          ['Bán lẻ & hộp mẫu', data.channels.retail],
                          ['Tham quan vườn', data.channels.tourism],
                          ['Tổng cộng', data.channels.total],
                        ].map(([label, row]) => (
                          <tr key={label as string}>
                            <td>{label as string}</td>
                            <td className={styles.num}>{vnd((row as ChannelBreakdown).gmvVnd)}</td>
                            <td className={styles.num}>
                              {vnd((row as ChannelBreakdown).netEarningsVnd)}
                            </td>
                            <td className={styles.num}>
                              {vnd((row as ChannelBreakdown).commissionVnd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableScroll>
                  <p className={styles.statSub}>
                    Đã rút lũy kế: {vnd(data.wallet.totalWithdrawnVnd)} · Đã chi trả trong kỳ:{' '}
                    {vnd(data.wallet.paidInPeriodVnd)}
                  </p>
                </section>

                <RevenueBars
                  title="Biểu đồ doanh thu theo ngày"
                  items={data.dailySeries.slice(-10).map((d) => ({
                    label: d.day,
                    amountVnd: d.gmvVnd,
                    hint: `Thực nhận ${vnd(d.netEarningsVnd)}`,
                  }))}
                />
              </div>

              <div className={styles.grid}>
                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <h2>Sản phẩm bán chạy</h2>
                  </div>
                  {data.topProducts.length === 0 ? (
                    <p className={styles.notice}>Chưa có đơn bán lẻ hoàn tất trong kỳ.</p>
                  ) : (
                    <>
                      <HorizontalBarChart
                        label="Biểu đồ sản phẩm bán chạy"
                        tone="leaf"
                        items={data.topProducts.slice(0, 6).map((p) => ({
                          key: p.productId,
                          label: p.productName,
                          value: Number(p.revenueVnd),
                          valueText: `${p.unitsSold} đv · ${vnd(p.revenueVnd)}`,
                        }))}
                      />
                      <ul className={styles.list}>
                        {data.topProducts.map((p) => (
                          <li className={styles.listItem} key={p.productId}>
                            <span>{p.productName}</span>
                            <strong>
                              {p.unitsSold} đv · {vnd(p.revenueVnd)}
                            </strong>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>

                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <h2>Lô hoa sắp hết hàng</h2>
                    <ActionLink tone="quiet" to="/quan-ly/lo">
                      Xem tất cả lô
                    </ActionLink>
                  </div>
                  {data.lowStockBatches.length === 0 ? (
                    <p className={styles.notice}>Chưa có lô đang mở bán dưới ngưỡng tồn 20%.</p>
                  ) : (
                    <ul className={styles.list}>
                      {data.lowStockBatches.map((b) => (
                        <li className={styles.listItem} key={b.id}>
                          <span>
                            {b.productName} — {b.batchName} ({b.code})
                          </span>
                          <strong>
                            Còn {b.availableQty}/{b.capacityQty} {unitName[b.unit] ?? b.unit}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          );
        }}
      </QueryContent>
    </div>
  );
}

export function AdminAnalyticsPage() {
  return (
    <Protected roles={[...BQL]}>
      <Workspace title="Thống kê vận hành làng hoa">
        <AdminAnalyticsContent />
      </Workspace>
    </Protected>
  );
}

function AdminAnalyticsContent() {
  const [period, setPeriod] = useState<Period>('30d');
  const query = useQuery({
    queryKey: ['admin-analytics', period],
    queryFn: ({ signal }) => getAdminAnalytics(period, signal),
  });

  return (
    <div className={styles.page}>
      <PeriodToolbar
        period={period}
        onChange={setPeriod}
        csvHref={
          query.data && !query.data.financeRestricted
            ? `/api/admin/analytics/export.csv?period=${period}`
            : undefined
        }
      />
      <QueryContent query={query}>
        {(data) => {
          const gmvSeries = data.finance
            ? data.finance.dailySeries.slice(-14).map((d) => Number(d.gmvVnd))
            : [];
          const commissionSeries = data.finance
            ? data.finance.dailySeries.slice(-14).map((d) => Number(d.commissionVnd))
            : [];
          return (
            <>
              <div className={styles.stats}>
                <StatCard
                  label="Nhà vườn đang hoạt động"
                  value={data.overview.activeFarms}
                  icon="flowerBed"
                  to="/quan-tri/duyet-nha-vuon"
                  hint={`${data.overview.activeBuyers} người mua`}
                />
                <StatCard
                  label="Đơn sỉ & bán lẻ"
                  value={data.overview.wholesaleOrders + data.overview.retailOrders}
                  icon="chart"
                  to="/quan-tri/don-hang"
                  hint={`${data.overview.wholesaleOrders} sỉ · ${data.overview.retailOrders} lẻ`}
                  sparkline={
                    gmvSeries.length >= 2 ? (
                      <Sparkline values={gmvSeries} tone="night" />
                    ) : undefined
                  }
                />
                <StatCard
                  label="Lượt đặt tham quan"
                  value={data.overview.tourBookings}
                  icon="ticket"
                  hint={`Trong kỳ ${PERIODS.find((item) => item.id === data.period)?.label}`}
                  sparkline={
                    commissionSeries.length >= 2 ? (
                      <Sparkline values={commissionSeries} tone="leaf" />
                    ) : undefined
                  }
                />
                <StatCard
                  label="Khiếu nại đã xử lý"
                  value={
                    data.overview.disputesOpened ? pct(data.overview.disputeResolveRateBps) : '—'
                  }
                  icon="clipboardCheck"
                  to="/quan-tri/phan-anh"
                  tone={data.operations.slaAlerts.openDisputesOver24h > 0 ? 'warn' : 'default'}
                  hint={`${data.overview.disputesResolved}/${data.overview.disputesOpened} vụ`}
                />
              </div>

              <div className={styles.grid}>
                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <h2>Phễu yêu cầu báo giá sỉ</h2>
                  </div>
                  <ul className={styles.list}>
                    <li className={styles.listItem}>
                      <span>Yêu cầu đã gửi trong kỳ</span>
                      <strong>{data.operations.rfqFunnel.sent}</strong>
                    </li>
                    <li className={styles.listItem}>
                      <span>Chuyển thành đơn hàng</span>
                      <strong>
                        {data.operations.rfqFunnel.converted} (
                        {pct(data.operations.rfqFunnel.conversionRateBps)})
                      </strong>
                    </li>
                    <li className={styles.listItem}>
                      <span>Không thành (hết hạn / thiếu chào giá)</span>
                      <strong>
                        {data.operations.rfqFunnel.unfulfilled} (
                        {pct(data.operations.rfqFunnel.unfulfilledRateBps)})
                      </strong>
                    </li>
                  </ul>
                </section>

                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <h2>Việc vận hành quá hạn</h2>
                    <span
                      className={
                        data.operations.slaAlerts.lateAllocations +
                          data.operations.slaAlerts.openDisputesOver24h ===
                        0
                          ? styles.badgeOk
                          : styles.badgeWarn
                      }
                    >
                      {data.operations.slaAlerts.lateAllocations +
                        data.operations.slaAlerts.openDisputesOver24h ===
                      0
                        ? 'Ổn định'
                        : 'Cần xử lý'}
                    </span>
                  </div>
                  <ul className={styles.list}>
                    <li className={styles.listItem}>
                      <Link to="/quan-tri/don-hang">Phần việc trễ hạn giao</Link>
                      <strong>{data.operations.slaAlerts.lateAllocations}</strong>
                    </li>
                    <li className={styles.listItem}>
                      <Link to="/quan-tri/phan-anh">Khiếu nại mở quá 24 giờ</Link>
                      <strong>{data.operations.slaAlerts.openDisputesOver24h}</strong>
                    </li>
                  </ul>
                </section>

                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <h2>Phễu duyệt hồ sơ nhà vườn</h2>
                    <ActionLink tone="quiet" to="/quan-tri/duyet-nha-vuon">
                      Xem hồ sơ
                    </ActionLink>
                  </div>
                  <ul className={styles.list}>
                    <li className={styles.listItem}>
                      <span>Chờ duyệt</span>
                      <strong>{data.operations.kycFunnel.pending}</strong>
                    </li>
                    <li className={styles.listItem}>
                      <span>Đang hoạt động</span>
                      <strong>{data.operations.kycFunnel.active}</strong>
                    </li>
                    <li className={styles.listItem}>
                      <span>Bị từ chối</span>
                      <strong>{data.operations.kycFunnel.rejected}</strong>
                    </li>
                    <li className={styles.listItem}>
                      <span>Tạm khóa</span>
                      <strong>{data.operations.kycFunnel.suspended}</strong>
                    </li>
                  </ul>
                </section>
              </div>

              {data.finance ? (
                <>
                  <div className={styles.grid}>
                    <section className={styles.panel}>
                      <div className={styles.panelHeader}>
                        <h2>Doanh số toàn sàn và đối soát ký quỹ</h2>
                        <span
                          className={
                            data.finance.escrow.mismatchVnd === '0'
                              ? styles.badgeOk
                              : styles.badgeWarn
                          }
                        >
                          Chênh lệch ký quỹ: {vnd(data.finance.escrow.mismatchVnd)}
                        </span>
                      </div>
                      <HorizontalBarChart
                        label="So sánh doanh số toàn sàn theo kênh"
                        items={[
                          {
                            key: 'wholesale',
                            label: 'Sỉ B2B',
                            value: Number(data.finance.channels.wholesale.gmvVnd),
                            valueText: vnd(data.finance.channels.wholesale.gmvVnd),
                          },
                          {
                            key: 'retail',
                            label: 'Bán lẻ',
                            value: Number(data.finance.channels.retail.gmvVnd),
                            valueText: vnd(data.finance.channels.retail.gmvVnd),
                          },
                          {
                            key: 'tourism',
                            label: 'Tham quan',
                            value: Number(data.finance.channels.tourism.gmvVnd),
                            valueText: vnd(data.finance.channels.tourism.gmvVnd),
                          },
                        ]}
                      />
                      <div className={styles.stats}>
                        <StatCard
                          label="Đang ký quỹ"
                          value={vnd(data.finance.escrow.pendingEscrowVnd)}
                          icon="shieldCheck"
                        />
                        <StatCard
                          label="Khả dụng trong ví"
                          value={vnd(data.finance.escrow.availableBalanceVnd)}
                          icon="wallet"
                        />
                        <StatCard
                          label="Đã chi"
                          value={vnd(data.finance.escrow.totalWithdrawnVnd)}
                          icon="chart"
                        />
                      </div>
                      <TableScroll label="Doanh số toàn sàn và đối soát ký quỹ">
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th>Kênh</th>
                              <th className={styles.num}>Doanh số</th>
                              <th className={styles.num}>Nhà vườn nhận</th>
                              <th className={styles.num}>Phí sàn</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              ['Sỉ B2B', data.finance.channels.wholesale],
                              ['Bán lẻ', data.finance.channels.retail],
                              ['Tham quan', data.finance.channels.tourism],
                              ['Tổng toàn sàn', data.finance.channels.total],
                            ].map(([label, row]) => (
                              <tr key={label as string}>
                                <td>{label as string}</td>
                                <td className={styles.num}>
                                  {vnd((row as ChannelBreakdown).gmvVnd)}
                                </td>
                                <td className={styles.num}>
                                  {vnd((row as ChannelBreakdown).netEarningsVnd)}
                                </td>
                                <td className={styles.num}>
                                  {vnd((row as ChannelBreakdown).commissionVnd)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </TableScroll>
                    </section>

                    <RevenueBars
                      title="Doanh thu toàn sàn theo ngày"
                      items={data.finance.dailySeries.slice(-10).map((d) => ({
                        label: d.day,
                        amountVnd: d.gmvVnd,
                        hint: `Phí ${vnd(d.commissionVnd)}`,
                      }))}
                    />
                  </div>

                  <section className={styles.panel}>
                    <div className={styles.panelHeader}>
                      <h2>Bảng xếp hạng nhà vườn trong kỳ</h2>
                    </div>
                    <HorizontalBarChart
                      label="Biểu đồ doanh số theo nhà vườn"
                      tone="leaf"
                      items={data.finance.farmLeaderboard
                        .filter((farm) => BigInt(farm.gmvVnd) > 0n)
                        .slice(0, 8)
                        .map((farm) => ({
                          key: farm.artisanId,
                          label: farm.farmName,
                          value: Number(farm.gmvVnd),
                          valueText: vnd(farm.gmvVnd),
                        }))}
                    />
                    <TableScroll label="Bảng xếp hạng nhà vườn trong kỳ">
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>Nhà vườn</th>
                            <th className={styles.num}>Doanh số</th>
                            <th className={styles.num}>Thực nhận</th>
                            <th className={styles.num}>Vé tham quan</th>
                            <th className={styles.num}>Đánh giá</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.finance.farmLeaderboard
                            .filter((farm) => BigInt(farm.gmvVnd) > 0n)
                            .map((farm) => (
                              <tr key={farm.artisanId}>
                                <td>
                                  <Link to={`/nha-vuon/${farm.slug}`}>{farm.farmName}</Link>
                                </td>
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
                    </TableScroll>
                    {data.finance.farmLeaderboard.every((farm) => BigInt(farm.gmvVnd) === 0n) && (
                      <p className={styles.notice}>Chưa có giao dịch hoàn tất trong kỳ.</p>
                    )}
                  </section>
                </>
              ) : (
                <p className={styles.notice}>
                  Số liệu tài chính chi tiết và xuất CSV chỉ hiển thị cho Quản trị tài chính hoặc
                  Quản trị viên cao cấp.
                </p>
              )}

              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h2>Theo loại hoa</h2>
                </div>
                <HorizontalBarChart
                  label="Biểu đồ sản phẩm theo loại hoa"
                  tone="kraft"
                  items={data.categories
                    .filter((cat) => cat.visibleProducts > 0 || BigInt(cat.retailGmvVnd) > 0n)
                    .slice(0, 8)
                    .map((cat) => ({
                      key: cat.categoryName,
                      label: cat.categoryName,
                      value:
                        BigInt(cat.retailGmvVnd) > 0n
                          ? Number(cat.retailGmvVnd)
                          : cat.visibleProducts,
                      valueText:
                        BigInt(cat.retailGmvVnd) > 0n
                          ? `${cat.visibleProducts} SP · ${vnd(cat.retailGmvVnd)}`
                          : `${cat.visibleProducts} sản phẩm`,
                    }))}
                />
                <TableScroll label="Theo loại hoa">
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Loại hoa</th>
                        <th className={styles.num}>Sản phẩm đang bán</th>
                        <th className={styles.num}>Doanh số bán lẻ trong kỳ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.categories
                        .filter((cat) => cat.visibleProducts > 0 || BigInt(cat.retailGmvVnd) > 0n)
                        .map((cat) => (
                          <tr key={cat.categoryName}>
                            <td>{cat.categoryName}</td>
                            <td className={styles.num}>{cat.visibleProducts}</td>
                            <td className={styles.num}>
                              {BigInt(cat.retailGmvVnd) > 0n ? vnd(cat.retailGmvVnd) : '—'}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </TableScroll>
                {data.categories.every(
                  (cat) => cat.visibleProducts === 0 && BigInt(cat.retailGmvVnd) === 0n,
                ) && (
                  <p className={styles.notice}>
                    Chưa có sản phẩm bán hoặc doanh thu bán lẻ trong kỳ.
                  </p>
                )}
              </section>
            </>
          );
        }}
      </QueryContent>
    </div>
  );
}

/** Bảng rộng cuộn ngang trên màn hẹp; vùng cuộn nhận focus để dùng được bằng bàn phím. */
function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className={styles.tableWrap}
      role="region"
      aria-label={`${label} (bảng số liệu, cuộn ngang)`}
      tabIndex={0}
    >
      {children}
    </div>
  );
}
