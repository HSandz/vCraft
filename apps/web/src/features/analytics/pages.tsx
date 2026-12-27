import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Segmented } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { decimal, responseTime, unitName } from '../../lib/format';
import type { Page } from '../../lib/types';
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

interface MyProductUnit {
  id: string;
  unit: string;
}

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
    placeholderData: keepPreviousData,
  });

  // Đọc danh sách sản phẩm của chính vườn để gắn đúng đơn vị tính thật (cành/bó/chậu...) vào cột Đã bán (FARM-13).
  const productsQuery = useQuery({
    queryKey: ['workspace', 'my-products-units'],
    queryFn: async ({ signal }) => {
      const first = await apiFetch<Page<MyProductUnit>>('/api/my/products?page=1', { signal });
      const items = [...first.items];
      const pages = Math.min(10, Math.ceil(first.total / Math.max(first.items.length, 20)));
      if (pages > 1) {
        const rest = await Promise.all(
          Array.from({ length: pages - 1 }, (_, i) =>
            apiFetch<Page<MyProductUnit>>(`/api/my/products?page=${i + 2}`, { signal }),
          ),
        );
        for (const p of rest) items.push(...p.items);
      }
      return items;
    },
    staleTime: 5 * 60_000,
  });

  const unitByProductId = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of productsQuery.data ?? []) {
      map.set(p.id, unitName[p.unit] ?? p.unit);
    }
    return map;
  }, [productsQuery.data]);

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
      <QueryContent query={query}>
        {(data) => <Report data={data} unitByProductId={unitByProductId} />}
      </QueryContent>
    </Workspace>
  );
}

function Report({
  data,
  unitByProductId,
}: {
  data: FarmAnalyticsResponse;
  unitByProductId: Map<string, string>;
}) {
  const { operations, wallet, channels } = data;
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
            <h2 id="farm-top">Sản phẩm bán chạy</h2>
          </div>
          {data.topProducts.length === 0 ? (
            <p className={`${styles.cardBody} ${styles.quiet}`}>
              Chưa có đơn bán lẻ hoàn tất trong kỳ.
            </p>
          ) : (
            <>
              <div className={styles.desktopTable}>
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
                      {data.topProducts.slice(0, 6).map((product) => {
                        const unit = (product as { unit?: string | null }).unit
                          ? (unitName[(product as { unit?: string }).unit!] ??
                            (product as { unit?: string }).unit)
                          : unitByProductId.get(product.productId);
                        return (
                          <tr key={product.productId}>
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
              <ul className={styles.mobileRows} aria-label="Sản phẩm bán chạy">
                {data.topProducts.slice(0, 6).map((product) => {
                  const unit = (product as { unit?: string | null }).unit
                    ? (unitName[(product as { unit?: string }).unit!] ??
                      (product as { unit?: string }).unit)
                    : unitByProductId.get(product.productId);
                  return (
                    <li key={product.productId}>
                      <div className={styles.mobileRowTop}>
                        <strong>{product.productName}</strong>
                        <span className={styles.mobilePrimaryNum}>
                          <b>{nbVnd(product.revenueVnd)}</b>
                        </span>
                      </div>
                      <p className={styles.mobileMeta}>
                        Đã bán:{' '}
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
            <>
              <div className={styles.desktopTable}>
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
              </div>
              <ul className={styles.mobileRows} aria-label="Lô hoa sắp hết hàng">
                {data.lowStockBatches.map((batch) => (
                  <li key={batch.id}>
                    <div className={styles.mobileRowTop}>
                      <Link className={styles.mobileLink} to={`/quan-ly/lo/${batch.id}`}>
                        {batch.batchName}
                      </Link>
                      <span className={styles.mobilePrimaryNum}>
                        <b>
                          {batch.availableQty}/{batch.capacityQty}{' '}
                          {unitName[batch.unit] ?? batch.unit}
                        </b>
                      </span>
                    </div>
                    <p className={styles.mobileMeta}>
                      {batch.productName} · {batch.code}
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
