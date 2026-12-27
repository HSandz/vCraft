import { useMemo, type CSSProperties } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import catalog from '../catalog/catalog.module.css';
import { Select } from '../../components/controls';
import { Sparkline, type SparklineTone } from '../../components/sparkline';
import { ActionLink, Empty, ErrorState, Field, Loading, MoreLink } from '../../components/ui';
import { date, unitName } from '../../lib/format';
import { getCategories } from '../catalog/api';
import { PageIntro, useFilters } from '../catalog/components';
import { getPriceBoard, type PriceBoardItem, type PriceBoardResponse } from './api';
import { formatIsoWeekLabel } from './price-board-week';
import styles from './price-board.module.css';

export type { PriceBoardItem, PriceBoardResponse };

export const TREND_VIEW: Record<
  PriceBoardItem['trend'],
  { symbol: string; label: string; className: string; sparkTone: SparklineTone }
> = {
  up: { symbol: '▲', label: 'Tăng', className: styles.trendUp, sparkTone: 'leaf' },
  down: { symbol: '▼', label: 'Giảm', className: styles.trendDown, sparkTone: 'son' },
  flat: { symbol: '—', label: 'Ổn định', className: styles.trendFlat, sparkTone: 'night' },
};

const vndRange = (min: string, max: string) =>
  `${BigInt(min).toLocaleString('vi-VN')}–${BigInt(max).toLocaleString('vi-VN')}\u00a0đ`;

const itemHistoryKey = (item: Pick<PriceBoardItem, 'categorySlug' | 'flowerLabel' | 'grade'>) =>
  `${item.categorySlug}|${item.flowerLabel}|${item.grade}`;

const midPrice = (item: Pick<PriceBoardItem, 'minPriceVnd' | 'maxPriceVnd'>) =>
  Math.round((Number(item.minPriceVnd) + Number(item.maxPriceVnd)) / 2);

export function PriceBoardPage() {
  const { params, update } = useFilters();
  const category = params.get('phan-loai') ?? '';
  const week = params.get('tuan') ?? '';
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const query = useQuery({
    queryKey: ['price-board', category, week],
    queryFn: ({ signal }) => getPriceBoard({ category, week }, signal),
  });

  // Lấy tối đa 5 tuần liền trước tuần đang xem để dựng biểu đồ đường lịch sử giá.
  const previousWeeks = useMemo(() => {
    const allWeeks = query.data?.weeks ?? [];
    const current = query.data?.effectiveWeek;
    if (!current || allWeeks.length < 2) return [];
    const idx = allWeeks.indexOf(current);
    const start = idx >= 0 ? idx + 1 : 0;
    return allWeeks.slice(start, start + 5).filter((w) => w !== current);
  }, [query.data]);

  const historyQueries = useQueries({
    queries: previousWeeks.map((w) => ({
      queryKey: ['price-board', category, w],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getPriceBoard({ category, week: w }, signal),
      staleTime: 5 * 60_000,
    })),
  });

  const historyByKey = useMemo(() => {
    const map = new Map<string, number[]>();
    if (!query.data?.items.length) return map;
    // Thứ tự thời gian từ cũ đến mới: các tuần trước (đảo ngược vì API trả DESC) rồi tuần hiện tại.
    const snapshots = [
      ...historyQueries
        .map((q) => q.data)
        .filter((d): d is PriceBoardResponse => Boolean(d))
        .reverse(),
      query.data,
    ];
    for (const snap of snapshots) {
      for (const entry of snap.items) {
        const key = itemHistoryKey(entry);
        const series = map.get(key) ?? [];
        series.push(midPrice(entry));
        map.set(key, series);
      }
    }
    return map;
  }, [query.data, historyQueries]);

  const tableStyle = {
    '--col-2': '"Loại hoa"',
    '--col-3': '"Phân hạng"',
    '--col-4': '"Khoảng giá sỉ"',
    '--col-5': '"Xu hướng"',
    '--col-6': '"Ghi chú"',
  } as CSSProperties;

  const selectedCategoryObj = categories.data?.find((cat) => cat.slug === category);
  const wholesaleCatalogHref = category
    ? `/hoa?kenh=wholesale&phan-loai=${encodeURIComponent(category)}`
    : '/hoa?kenh=wholesale';
  const effectiveWeekLabel = formatIsoWeekLabel(query.data?.effectiveWeek);

  return (
    <div className={styles.page}>
      <title>Bảng giá hoa sỉ Tây Tựu · vBloom</title>
      <div className={`${catalog.catalogBanner} ${styles.priceBanner}`} data-theme="dark">
        <BrandImage
          name="night-market"
          className={catalog.bannerBg}
          priority
          alt="Chợ hoa đêm Tây Tựu"
        />
        <PageIntro title="Bảng giá hoa sỉ tham khảo Tây Tựu">
          Khung giá tại vườn theo tuần do Ban quản lý làng hoa tổng hợp để tham chiếu trước khi gửi
          yêu cầu báo giá.
        </PageIntro>
        <div className={styles.bannerActions}>
          <ActionLink to="/yeu-cau-bao-gia/tao">Gửi yêu cầu báo giá sỉ</ActionLink>
          <ActionLink to={wholesaleCatalogHref} tone="secondary">
            {selectedCategoryObj
              ? `Xem ${selectedCategoryObj.name} bán sỉ`
              : 'Xem hoa bán sỉ tại chợ'}
          </ActionLink>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.toolbarHeading}>
          <h2>Bảng giá sỉ theo tuần</h2>
          {effectiveWeekLabel && <p className={styles.weekSubtitle}>{effectiveWeekLabel}</p>}
        </div>
        <div className={styles.filters}>
          <Field name="price-category" label="Loại hoa">
            <Select
              id="price-category"
              name="phan-loai"
              value={category}
              onChange={(e) => update('phan-loai', e.target.value)}
            >
              <option value="">Tất cả loại hoa</option>
              {categories.data?.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </Select>
          </Field>
          {query.data && query.data.weeks.length > 0 && (
            <Field name="price-week" label="Tuần áp dụng">
              <Select
                id="price-week"
                name="tuan"
                value={week || (query.data.effectiveWeek ?? '')}
                onChange={(e) => update('tuan', e.target.value)}
              >
                {query.data.weeks.map((item) => (
                  <option key={item} value={item}>
                    {formatIsoWeekLabel(item)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </div>

      {query.isPending ? (
        <Loading label="Đang tải bảng giá hoa sỉ…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : !query.data.items.length ? (
        <Empty title="Chưa có dữ liệu bảng giá">
          Ban quản lý sẽ cập nhật khung giá tham khảo cho tuần này sớm nhất.
        </Empty>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="price-board-caption"
          className={styles.tableWrap}
        >
          <table className={styles.table} style={tableStyle}>
            <caption id="price-board-caption">
              Bảng giá sỉ tham khảo · {effectiveWeekLabel || query.data.effectiveWeek}
            </caption>
            <thead>
              <tr>
                <th scope="col">Sản phẩm hoa</th>
                <th scope="col">Loại hoa</th>
                <th scope="col">Phân hạng</th>
                <th scope="col">Khoảng giá sỉ</th>
                <th scope="col">Xu hướng</th>
                <th scope="col">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((item) => {
                const trend = TREND_VIEW[item.trend];
                const series = historyByKey.get(itemHistoryKey(item)) ?? [];
                return (
                  <tr key={item.id}>
                    <th scope="row">{item.flowerLabel}</th>
                    <td>
                      <Link
                        to={`/hoa?kenh=wholesale&phan-loai=${encodeURIComponent(item.categorySlug)}`}
                      >
                        {item.categoryName}
                      </Link>
                    </td>
                    <td>{item.grade}</td>
                    <td>
                      {vndRange(item.minPriceVnd, item.maxPriceVnd)} /{' '}
                      {unitName[item.unit] ?? item.unit}
                    </td>
                    <td>
                      <div className={styles.trendCell}>
                        <span className={trend.className}>
                          <span aria-hidden="true">{trend.symbol}</span> {trend.label}
                        </span>
                        {series.length >= 2 && (
                          <Sparkline
                            values={series}
                            tone={trend.sparkTone}
                            className={styles.trendSpark}
                          />
                        )}
                      </div>
                    </td>
                    <td>{item.note || `Cập nhật ${date(item.updatedAt)}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function HomePriceSnapshot() {
  const query = useQuery({
    queryKey: ['price-board', 'home'],
    queryFn: ({ signal }) => getPriceBoard({}, signal),
    staleTime: 60_000,
  });
  if (query.isPending || query.isError || !query.data.items.length) return null;
  return (
    <aside className={styles.snapshot} aria-labelledby="home-price-heading">
      <div className={styles.row} style={{ justifyContent: 'space-between' }}>
        <div>
          <h3 id="home-price-heading">
            Bảng giá hoa sỉ · {formatIsoWeekLabel(query.data.effectiveWeek)}
          </h3>
          <p className={styles.muted}>Khung giá tham khảo tại vườn Tây Tựu trước khi đặt sỉ.</p>
        </div>
        <MoreLink to="/gia-hoa">Xem toàn bộ bảng giá</MoreLink>
      </div>
      <ul className={styles.snapshotGrid}>
        {query.data.items.slice(0, 4).map((item) => {
          const trend = TREND_VIEW[item.trend];
          return (
            <li key={item.id}>
              <strong>
                {item.flowerLabel} ({item.grade})
              </strong>
              <span>
                {vndRange(item.minPriceVnd, item.maxPriceVnd)} / {unitName[item.unit] ?? item.unit}{' '}
                <span className={trend.className}>
                  <span aria-hidden="true">{trend.symbol}</span> {trend.label}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
