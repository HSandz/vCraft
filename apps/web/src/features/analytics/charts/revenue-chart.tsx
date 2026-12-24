import { lazy, Suspense } from 'react';
import { Disclosure } from '../../../components/disclosure';
import { vnd } from '../../../lib/format';
import { CHANNELS, grainLabel, TOTAL_CHANNEL, type RevenueSeries } from './revenue-data';
import styles from './revenue-chart.module.css';

const RevenuePlot = lazy(() => import('./revenue-plot'));
const HEIGHT = 240;

export function RevenueLegend({ split }: { split: boolean }) {
  if (!split) return null;
  return (
    <ul className={styles.legend} aria-label="Kênh bán">
      {CHANNELS.map((channel) => (
        <li key={channel.key}>
          <i style={{ background: channel.color }} aria-hidden="true" />
          {channel.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Cột chồng doanh số theo kênh, dùng chung cho Tổng quan và Số liệu. Khung cao cố định để không nhảy bố
 * cục; số liệu đầy đủ nằm trong bảng mở rộng cho trình đọc màn hình và người cần con số chính xác.
 */
export function RevenueChart({
  title,
  series,
  asImage,
}: {
  title: string;
  series: RevenueSeries;
  /** Đọc cả biểu đồ như một hình có tên; số chi tiết nằm ở bảng bên dưới. */
  asImage?: boolean;
}) {
  const { buckets, split, grain } = series;
  const channels = split ? CHANNELS : TOTAL_CHANNEL;
  const active = buckets.filter((bucket) => bucket.total > 0);
  const name = `${title} ${grainLabel[grain]}`;
  return (
    <div className={styles.chart}>
      <figure
        role={asImage ? 'img' : undefined}
        className={styles.plot}
        style={{ blockSize: HEIGHT }}
        aria-label={`${name}: ${active.length ? `${active.length} cột có doanh số, tổng ${vnd(String(active.reduce((sum, b) => sum + b.total, 0)))}` : 'chưa có doanh số'}`}
      >
        {active.length ? (
          <Suspense fallback={<p role="status">Đang tải biểu đồ…</p>}>
            <RevenuePlot buckets={buckets} channels={channels} height={HEIGHT} />
          </Suspense>
        ) : (
          <p>Chưa có doanh số trong kỳ này.</p>
        )}
      </figure>
      {active.length > 0 && (
        <Disclosure summary={`Bảng số liệu ${grainLabel[grain]}`}>
          <div
            className={styles.tableWrap}
            role="region"
            aria-label={`${name} (bảng số liệu, cuộn ngang)`}
            tabIndex={0}
          >
            <table className={styles.table}>
              <caption className={styles.srOnly}>{name}</caption>
              <thead>
                <tr>
                  <th scope="col">Thời gian</th>
                  {split &&
                    channels.map((channel) => (
                      <th key={channel.key} scope="col" className={styles.num}>
                        {channel.label}
                      </th>
                    ))}
                  <th scope="col" className={styles.num}>
                    Tổng
                  </th>
                </tr>
              </thead>
              <tbody>
                {active.map((bucket) => (
                  <tr key={bucket.key}>
                    <th scope="row">
                      {bucket.name}
                      {bucket.occasions.length > 0 && <small>{bucket.occasions.join(', ')}</small>}
                    </th>
                    {split &&
                      channels.map((channel) => (
                        <td key={channel.key} className={styles.num}>
                          {vnd(String(bucket[channel.key]))}
                        </td>
                      ))}
                    <td className={styles.num}>{vnd(String(bucket.total))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Disclosure>
      )}
    </div>
  );
}
