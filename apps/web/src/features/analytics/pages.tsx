import type { ReactNode } from 'react';
import { revenueChange } from './delta';
import { PeriodInfo } from './period-info';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Segmented } from '../../components/ui';
import { decimal, responseTime, unitName } from '../../lib/format';
import { Protected } from '../auth/pages';
import { vnd } from '../payments/commercial';
import { QueryContent, Workspace } from '../workspace/layout';
import { getFarmAnalytics, type FarmAnalyticsResponse, type Period } from './api';
import { RevenueChart } from './charts/revenue-chart';
import { revenueSeries } from './charts/revenue-data';
import { KpiList, type Kpi } from './kpi';
import styles from './pages.module.css';

const PERIODS: { value: Period; label: string }[] = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '90d', label: '90 ngày' },
  { value: '12m', label: '12 tháng' },
];

const VALID_PERIODS = new Set<Period>(['7d', '30d', '90d', '12m']);

const pct = (bps: number) => `${decimal(bps / 100)}%`;

/** Giữ chữ "đ" luôn dính liền với con số, không rơi xuống dòng ở màn 320 px (FARM-13). */
const nbVnd = (amount: string) => vnd(amount).replace(/ đ$/, '\u00A0đ');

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
  const [params, setParams] = useSearchParams();
  const rawPeriod = params.get('ky') as Period | null;
  const period: Period = rawPeriod && VALID_PERIODS.has(rawPeriod) ? rawPeriod : '30d';
  const setPeriod = (next: Period) => {
    const updated = new URLSearchParams(params);
    updated.set('ky', next);
    setParams(updated, { replace: true });
  };

  const query = useQuery({
    queryKey: ['farm-analytics', period],
    queryFn: ({ signal }) => getFarmAnalytics(period, signal),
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

function remainingLabel(batch: FarmAnalyticsResponse['lowStockBatches'][number]) {
  if (batch.capacityQty === 0 && batch.actual) return 'Không có sản lượng';
  return `${batch.availableQty.toLocaleString('vi-VN')}/${batch.capacityQty.toLocaleString('vi-VN')} ${unitName[batch.unit] ?? batch.unit}`;
}

function Report({ data }: { data: FarmAnalyticsResponse }) {
  const { operations, wallet, channels } = data;
  const change = data.previous && revenueChange(channels.total.gmvVnd, data.previous.gmvVnd);
  const reconciled = channels.total.reconciled && wallet.walletMatchesLedger;
  const kpis: Kpi[] = [
    {
      label: 'Số dư khả dụng',
      value: nbVnd(wallet.availableBalanceVnd),
      note: <Link to="/quan-ly/vi-tien">Chờ giải ngân {nbVnd(wallet.pendingEscrowVnd)}</Link>,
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
      <PeriodInfo data={data} />
      <section className={styles.card} aria-labelledby="farm-revenue">
        <div className={styles.revenue}>
          <div className={styles.revenueHead}>
            <div>
              <h2 id="farm-revenue" className={styles.label}>
                Doanh số đã tất toán
              </h2>
              <p className={styles.big}>
                {BigInt(channels.total.gmvVnd).toLocaleString('vi-VN')}
                <small>{'\u00A0'}đ</small>
              </p>
              {change && (
                <p className={styles.label}>
                  {change.text}
                  {change.tone !== 'flat' &&
                    data.previous &&
                    ` so với kỳ trước (${nbVnd(data.previous.gmvVnd)})`}
                </p>
              )}
              <p className={styles.label}>
                Theo ngày ghi sổ, gồm phí giao nếu có, đã trừ tiền hoàn.
              </p>
              <p className={styles.label}>
                Thực nhận{' '}
                <span className={styles.money}>{nbVnd(channels.total.netEarningsVnd)}</span>, phí
                sàn <span className={styles.money}>{nbVnd(channels.total.commissionVnd)}</span>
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

      <section className={`${styles.card} ${styles.kpiCard}`} aria-label="Vận hành">
        <KpiList items={kpis} layout="row" />
      </section>

      <section className={styles.card} aria-labelledby="farm-channels">
        <div className={styles.cardHead}>
          <h2 id="farm-channels">Doanh thu theo 3 kênh (khớp sổ cái)</h2>
          <span className={reconciled ? styles.ok : styles.warn}>
            {reconciled ? 'Số dư ví khớp sổ cái' : 'Đang đối soát'}
          </span>
        </div>

        {/* Máy tính & máy tính bảng: bảng 4 cột chuẩn; màn hẹp (<= 639 px): đưa Thực nhận cạnh tên kênh (FARM-13). */}
        <div className={styles.desktopTable}>
          <Scroll label="Doanh thu theo 3 kênh">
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
                    Thực nhận
                  </th>
                </tr>
              </thead>
              <tbody>
                {CHANNEL_ROWS.map(([key, label]) => (
                  <tr key={key} className={key === 'total' ? styles.totalRow : undefined}>
                    <th scope="row">{label}</th>
                    <td className={styles.num}>{nbVnd(channels[key].gmvVnd)}</td>
                    <td className={styles.num}>{nbVnd(channels[key].commissionVnd)}</td>
                    <td className={`${styles.num} ${styles.netCell}`}>
                      {nbVnd(channels[key].netEarningsVnd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        </div>

        <ul className={styles.mobileRows} aria-label="Doanh thu theo 3 kênh">
          {CHANNEL_ROWS.map(([key, label]) => (
            <li key={key} className={key === 'total' ? styles.mobileTotalRow : undefined}>
              <div className={styles.mobileRowTop}>
                <strong>{label}</strong>
                <span className={styles.mobilePrimaryNum}>
                  <small>Thực nhận</small>
                  <b>{nbVnd(channels[key].netEarningsVnd)}</b>
                </span>
              </div>
              <dl className={styles.mobileRowSub}>
                <div>
                  <dt>Doanh số</dt>
                  <dd>{nbVnd(channels[key].gmvVnd)}</dd>
                </div>
                <div>
                  <dt>Phí sàn</dt>
                  <dd>{nbVnd(channels[key].commissionVnd)}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>

        <p className={styles.foot}>
          Đã rút lũy kế <span className={styles.money}>{nbVnd(wallet.totalWithdrawnVnd)}</span>, đã
          chi trả trong kỳ <span className={styles.money}>{nbVnd(wallet.paidInPeriodVnd)}</span>
        </p>
      </section>

      <div className={styles.halves}>
        <section className={styles.card} aria-labelledby="farm-top">
          <div className={styles.cardHead}>
            <h2 id="farm-top">Giá trị hoa đã đặt</h2>
          </div>
          <p className={styles.foot}>
            Theo ngày tạo đơn lẻ từ khi được xác nhận, gồm cả đơn đang giao. Chưa tính phí giao và
            chưa trừ hoàn một phần.
          </p>
          {data.topProducts.length === 0 ? (
            <p className={`${styles.cardBody} ${styles.quiet}`}>
              Chưa có đơn bán lẻ được xác nhận trong kỳ.
            </p>
          ) : (
            <>
              <div className={styles.desktopTable}>
                <Scroll label="Giá trị hoa đã đặt">
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">Sản phẩm</th>
                        <th scope="col" className={styles.num}>
                          Đã đặt
                        </th>
                        <th scope="col" className={styles.num}>
                          Giá trị hoa
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topProducts.map((product) => {
                        const unit = unitName[product.unit] ?? product.unit;
                        return (
                          <tr key={product.productId + product.unit}>
                            <th scope="row">{product.productName}</th>
                            <td className={styles.num}>
                              {product.unitsSold.toLocaleString('vi-VN')}
                              {unit ? `\u00A0${unit}` : ''}
                            </td>
                            <td className={styles.num}>{nbVnd(product.revenueVnd)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Scroll>
              </div>
              <ul className={styles.mobileRows} aria-label="Giá trị hoa đã đặt">
                {data.topProducts.map((product) => {
                  const unit = unitName[product.unit] ?? product.unit;
                  return (
                    <li key={product.productId + product.unit}>
                      <div className={styles.mobileRowTop}>
                        <strong>{product.productName}</strong>
                        <span className={styles.mobilePrimaryNum}>
                          <b>{nbVnd(product.revenueVnd)}</b>
                        </span>
                      </div>
                      <p className={styles.mobileMeta}>
                        Đã đặt:{' '}
                        <strong>
                          {product.unitsSold.toLocaleString('vi-VN')}
                          {unit ? ` ${unit}` : ''}
                        </strong>
                      </p>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <section className={styles.card} aria-labelledby="farm-low">
          <div className={styles.cardHead}>
            <h2 id="farm-low">Lô sắp hết hoặc đã hết</h2>
            <Link className={styles.action} to="/quan-ly/lo">
              Xem tất cả lô
            </Link>
          </div>
          {data.lowStockBatches.length === 0 ? (
            <p className={`${styles.cardBody} ${styles.quiet}`}>
              Chưa có lô còn trong hạn nhận đơn với lượng còn lại từ 50 đơn vị trở xuống hoặc tối đa
              20%.
            </p>
          ) : (
            <>
              <div className={styles.desktopTable}>
                <Scroll label="Lô sắp hết hoặc đã hết">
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
                            {remainingLabel(batch)}
                            <small>{batch.actual ? 'Theo thực thu' : 'Theo dự kiến'}</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Scroll>
              </div>
              <ul className={styles.mobileRows} aria-label="Lô sắp hết hoặc đã hết">
                {data.lowStockBatches.map((batch) => (
                  <li key={batch.id}>
                    <div className={styles.mobileRowTop}>
                      <Link className={styles.mobileLink} to={`/quan-ly/lo/${batch.id}`}>
                        {batch.batchName}
                      </Link>
                      <span className={styles.mobilePrimaryNum}>
                        <b>{remainingLabel(batch)}</b>
                      </span>
                    </div>
                    <p className={styles.mobileMeta}>
                      {batch.productName} · {batch.code} ·{' '}
                      {batch.actual ? 'Theo thực thu' : 'Theo dự kiến'}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** Bảng rộng cuộn ngang trên khung hẹp kèm gợi ý bóng cuộn; vùng cuộn nhận focus bàn phím. */
function Scroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className={styles.scroll}
      role="region"
      aria-label={`${label} (bảng số liệu)`}
      tabIndex={0}
    >
      {children}
    </div>
  );
}
