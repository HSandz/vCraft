import type { ReactNode } from 'react';
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Segmented } from '../../components/ui';
import { decimal, responseTime, unitName } from '../../lib/format';
import { Protected } from '../auth/pages';
import { vnd } from '../payments/commercial';
import { QueryContent, Workspace } from '../workspace/layout';
import { getFarmAnalytics, type FarmAnalyticsResponse, type Period } from './api';
import { RevenueChart } from './charts/revenue-chart';
import { revenueSeries } from './charts/revenue-data';
import { KpiList, type Kpi } from './kpi';
import styles from './admin-statistics.module.css';

const PERIODS: { value: Period; label: string }[] = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '90d', label: '90 ngày' },
  { value: '12m', label: '12 tháng' },
];

const pct = (bps: number) => `${decimal(bps / 100)}%`;

const CHANNEL_ROWS = [
  ['wholesale', 'Bán sỉ B2B'],
  ['retail', 'Bán lẻ & hộp mẫu'],
  ['tourism', 'Tham quan vườn'],
  ['total', 'Tổng cộng'],
] as const;

export function FarmAnalyticsPage() {
  return (
    <Protected farm={{ owner: true }}>
      <FarmStatistics />
    </Protected>
  );
}

function FarmStatistics() {
  const [period, setPeriod] = useState<Period>('30d');
  const query = useQuery({
    queryKey: ['farm-analytics', period],
    queryFn: ({ signal }) => getFarmAnalytics(period, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <Workspace
      title="Thống kê nhà vườn"
      actions={
        <div className={styles.headActions}>
          <Segmented
            label="Chọn kỳ thống kê"
            value={period}
            options={PERIODS}
            onChange={(value) => setPeriod(value as Period)}
          />
          <a className={styles.csv} href={`/api/my/analytics/export.csv?period=${period}`} download>
            Tải CSV đối soát
          </a>
        </div>
      }
    >
      <QueryContent query={query}>{(data) => <Report data={data} />}</QueryContent>
    </Workspace>
  );
}

function Report({ data }: { data: FarmAnalyticsResponse }) {
  const { operations, wallet, channels } = data;
  const reconciled = channels.total.reconciled && wallet.walletMatchesLedger;
  const kpis: Kpi[] = [
    {
      label: 'Số dư khả dụng',
      value: vnd(wallet.availableBalanceVnd),
      note: <Link to="/quan-ly/vi-tien">Chờ giải ngân {vnd(wallet.pendingEscrowVnd)}</Link>,
    },
    {
      label: 'Tỷ lệ chào giá được chọn',
      value: operations.bidsSubmitted ? pct(operations.winRateBps) : '—',
      note: `${operations.bidsChosen}/${operations.bidsSubmitted} chào giá`,
    },
    {
      label: 'Phản hồi báo giá',
      value:
        operations.medianResponseMinutes === null
          ? '—'
          : responseTime(operations.medianResponseMinutes),
    },
    {
      label: 'Giao đúng hẹn',
      value: operations.deliveriesCount > 0 ? pct(operations.onTimeRateBps) : '—',
      note:
        operations.ratingCount > 0
          ? `${decimal(operations.ratingAverage)}★, ${operations.ratingCount} đánh giá`
          : 'Chưa có đánh giá',
    },
  ];

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="farm-revenue">
        <div className={styles.revenue}>
          <div className={styles.revenueHead}>
            <div>
              <h2 id="farm-revenue" className={styles.label}>
                Doanh số đã tất toán
              </h2>
              <p className={styles.big}>
                {BigInt(channels.total.gmvVnd).toLocaleString('vi-VN')} <small>đ</small>
              </p>
              <p className={styles.label}>
                Thực nhận {vnd(channels.total.netEarningsVnd)}, phí sàn{' '}
                {vnd(channels.total.commissionVnd)}
              </p>
            </div>
          </div>
          <RevenueChart
            asImage
            title="Biểu đồ doanh thu"
            series={revenueSeries({
              period: data.period,
              from: data.from,
              to: data.to,
              finance: { dailySeries: data.dailySeries },
            })}
          />
        </div>
      </section>

      <section className={styles.card} aria-label="Vận hành">
        <KpiList items={kpis} layout="row" />
      </section>

      <section className={styles.card} aria-labelledby="farm-channels">
        <div className={styles.cardHead}>
          <h2 id="farm-channels">Doanh thu theo 3 kênh (khớp sổ cái)</h2>
          <span className={reconciled ? styles.ok : styles.warn}>
            {reconciled ? 'Số dư ví khớp sổ cái' : 'Đang đối soát'}
          </span>
        </div>
        <Scroll label="Doanh thu theo 3 kênh">
          <table className={`${styles.table} ${styles.dense}`}>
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
                  Thực nhận
                </th>
              </tr>
            </thead>
            <tbody>
              {CHANNEL_ROWS.map(([key, label]) => (
                <tr key={key} className={key === 'total' ? styles.totalRow : undefined}>
                  <th scope="row">{label}</th>
                  <td className={styles.num}>{vnd(channels[key].gmvVnd)}</td>
                  <td className={styles.num}>{vnd(channels[key].commissionVnd)}</td>
                  <td className={styles.num}>{vnd(channels[key].netEarningsVnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
        <p className={styles.foot}>
          Đã rút lũy kế {vnd(wallet.totalWithdrawnVnd)}, đã chi trả trong kỳ{' '}
          {vnd(wallet.paidInPeriodVnd)}
        </p>
      </section>

      <div className={styles.halves}>
        <section className={styles.card} aria-labelledby="farm-top">
          <div className={styles.cardHead}>
            <h2 id="farm-top">Sản phẩm bán chạy</h2>
          </div>
          {data.topProducts.length === 0 ? (
            <p className={`${styles.cardBody} ${styles.quiet}`}>
              Chưa có đơn bán lẻ hoàn tất trong kỳ.
            </p>
          ) : (
            <Scroll label="Sản phẩm bán chạy">
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Sản phẩm</th>
                    <th scope="col" className={styles.num}>
                      Đã bán
                    </th>
                    <th scope="col" className={styles.num}>
                      Doanh thu bán lẻ
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.slice(0, 6).map((product) => (
                    <tr key={product.productId}>
                      <th scope="row">{product.productName}</th>
                      <td className={styles.num}>{product.unitsSold.toLocaleString('vi-VN')}</td>
                      <td className={styles.num}>{vnd(product.revenueVnd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
          )}
        </section>
        <section className={styles.card} aria-labelledby="farm-low">
          <div className={styles.cardHead}>
            <h2 id="farm-low">Lô hoa sắp hết hàng</h2>
            <Link className={styles.action} to="/quan-ly/lo">
              Xem tất cả lô
            </Link>
          </div>
          {data.lowStockBatches.length === 0 ? (
            <p className={`${styles.cardBody} ${styles.quiet}`}>
              Chưa có lô đang mở bán dưới ngưỡng tồn 20%.
            </p>
          ) : (
            <Scroll label="Lô hoa sắp hết hàng">
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Lô</th>
                    <th scope="col" className={styles.num}>
                      Còn lại
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.lowStockBatches.map((batch) => (
                    <tr key={batch.id}>
                      <th scope="row">
                        <Link to={`/quan-ly/lo/${batch.id}`}>{batch.batchName}</Link>
                        <small>
                          {batch.productName}, {batch.code}
                        </small>
                      </th>
                      <td className={styles.num}>
                        {batch.availableQty}/{batch.capacityQty}{' '}
                        {unitName[batch.unit] ?? batch.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
          )}
        </section>
      </div>
    </div>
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
