import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import { Icon } from '../../components/icons';
import {
  ActionLink,
  Button,
  ErrorState,
  LinkRow,
  MoreLink,
  Photo,
  Segmented,
  Skeleton,
  SkeletonCard,
  StatusPill,
  VisitBadge,
} from '../../components/ui';
import { date, vnd } from '../../lib/format';
import { upcomingFlowerOccasions } from '../../lib/lunar';
import { notify } from '../../lib/notify';
import { getFarmAnalytics, type Period } from '../analytics/api';
import { RevenueChart } from '../analytics/charts/revenue-chart';
import { revenueSeries } from '../analytics/charts/revenue-data';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { listNews, type News } from '../community/api';
import { fetchMyBatchesBoard, type BatchBoardResponse } from '../traceability/manage-api';
import { adminDateLine } from './admin-date-line';
import figure from './admin-overview.module.css';
import { setVisitPaused } from './api';
import { ArtisanTodo } from './artisan-todo';
import {
  buildLotBarSegments,
  flowerSeasonLabel,
  pickQuickJournalLot,
  pickTodayPriority,
} from './farm-overview-model';
import styles from './farm-overview.module.css';
import { Workspace } from './layout';
import { useArtisanWorkOverview, type ArtisanWork, type OverviewTile } from './work-items';

const PERIODS: { value: Period; label: string; days: number }[] = [
  { value: '7d', label: '7 ngày', days: 7 },
  { value: '30d', label: '30 ngày', days: 30 },
  { value: '90d', label: '90 ngày', days: 90 },
];

export function ArtisanOverview() {
  return (
    <Protected farm={{}}>
      <FarmDashboard />
    </Protected>
  );
}

function FarmDashboard() {
  const user = useSession().data?.user;
  const owner = Boolean(user?.farm?.isOwner);
  const { query, tiles } = useArtisanWorkOverview(user);
  const work = query.data;
  const boardQuery = useQuery({
    queryKey: ['workspace', 'my-batches-board', ''],
    queryFn: ({ signal }) => fetchMyBatchesBoard({}, signal),
    enabled: Boolean(user?.farm && user.farm.status === 'active'),
    staleTime: 30_000,
  });
  const [period, setPeriod] = useState<Period>('30d');

  return (
    <Workspace
      title="Tổng quan nhà vườn"
      subtitle={adminDateLine()}
      actions={
        !owner && (
          <nav className={figure.headActions} aria-label="Thao tác trong ngày">
            <ActionLink to="/quan-ly/tham-quan" tone="secondary">
              Soát vé tại vườn
            </ActionLink>
            <ActionLink to="/quan-ly/lo" tone="secondary">
              Ghi nhật ký lô
            </ActionLink>
          </nav>
        )
      }
    >
      <GardenLedgerHero
        farmName={work?.farm?.name ?? user?.farm?.name ?? 'Nhà vườn Tây Tựu'}
        work={work}
        workLoading={query.isPending}
        board={boardQuery.data}
        boardLoading={boardQuery.isPending}
        boardError={boardQuery.isError}
        onRetryBoard={() => void boardQuery.refetch()}
      />

      <section
        className={`${figure.figures} ${owner ? styles.ownerFigures : ''}`}
        aria-label="Số liệu của vườn"
      >
        <Tiles tiles={tiles} className={owner ? styles.rail : styles.row} />
        {owner && (
          <div className={styles.turnover}>
            <div className={figure.periodControl}>
              <Segmented
                label="Kỳ xem số liệu"
                value={period}
                options={PERIODS}
                onChange={(value) => setPeriod(value as Period)}
              />
              <Link to={`/quan-ly/thong-ke?ky=${period}`} aria-label="Chi tiết thống kê">
                Chi tiết <Icon name="arrowRight" />
              </Link>
            </div>
            <Revenue period={period} />
          </div>
        )}
      </section>

      <div className={figure.columns}>
        <div className={styles.column}>
          <ArtisanTodo />
          {work?.activeBatches && work.activeBatches.length > 0 && (
            <ActiveBatches batches={work.activeBatches} />
          )}
          <ArtisanLunarCalendar />
        </div>
        <div className={styles.column}>
          <FarmCard />
          <ArtisanNews />
        </div>
      </div>
    </Workspace>
  );
}

/**
 * Thẻ Sổ vườn đầu trang (#mau-5 / m-4): nhận diện vườn & vụ hoa thật, việc ưu tiên nhất trong ngày,
 * phân bổ lô toàn vườn (tách riêng lô thu hồi) và lối tắt ghi nhật ký.
 */
function GardenLedgerHero({
  farmName,
  work,
  workLoading,
  board,
  boardLoading,
  boardError,
  onRetryBoard,
}: {
  farmName: string;
  work: ArtisanWork | undefined;
  workLoading: boolean;
  board: BatchBoardResponse | undefined;
  boardLoading: boolean;
  boardError: boolean;
  onRetryBoard: () => void;
}) {
  const priority = pickTodayPriority(work);
  const segments = buildLotBarSegments(board);
  const quickLot = pickQuickJournalLot(work, board);
  const season = flowerSeasonLabel(work?.today);
  const coverPhoto = work?.farm?.coverPhoto;

  return (
    <section className={styles.ledger} aria-label="Sổ vườn hôm nay">
      <div className={styles.fieldHero}>
        <div className={styles.fieldPhoto} aria-hidden="true">
          {coverPhoto ? (
            <Photo media={coverPhoto} alt="" />
          ) : (
            <BrandImage name="village-greenhouse" alt="" sizes="960px" />
          )}
        </div>
        <div className={styles.fieldScrim} aria-hidden="true" />
        <div className={styles.fieldContent}>
          <p className={styles.fieldEyebrow}>SỔ VƯỜN / {season}</p>
          <h2 className={styles.fieldName}>{farmName}</h2>
        </div>
      </div>

      <div className={styles.priorityBand} data-urgent={priority.urgent || undefined}>
        {workLoading ? (
          <div className={styles.priorityLoading} aria-busy="true">
            <Skeleton width="30%" height={12} />
            <Skeleton width="62%" height={24} />
            <Skeleton width="44%" height={14} />
          </div>
        ) : (
          <>
            <div className={styles.priorityCopy}>
              <p className={styles.priorityEyebrow}>{priority.eyebrow}</p>
              <h3 className={styles.priorityTitle}>
                {priority.title}
                {priority.subject && <span>{priority.subject}</span>}
              </h3>
              <p className={styles.priorityMeta}>{priority.meta}</p>
            </div>
            <ActionLink to={priority.to} className={styles.priorityCta}>
              {priority.ctaLabel} <Icon name="arrowRight" />
            </ActionLink>
          </>
        )}
      </div>

      <div className={styles.lotsBand} aria-label="Phân bổ lô toàn vườn">
        <div className={styles.lotsHead}>
          <h3>Lô trong vườn</h3>
          <Link to="/quan-ly/lo?trang-thai=available" className={styles.lotsScope}>
            Lô còn bán
          </Link>
          <Link to="/quan-ly/lo?xem=bang" className={styles.lotsScope}>
            {boardLoading
              ? 'Đang đếm toàn vườn…'
              : board
                ? `Toàn vườn · ${board.total.toLocaleString('vi-VN')} lô`
                : 'Mở bảng giai đoạn'}
          </Link>
        </div>

        {boardLoading ? (
          <div className={styles.lotsLoading} aria-busy="true">
            <Skeleton width="100%" height={10} />
            <Skeleton width="72%" height={16} />
          </div>
        ) : boardError ? (
          <div className={styles.lotsError} role="alert">
            <span>Không tải được số liệu lô toàn vườn.</span>
            <Button type="button" tone="quiet" onClick={onRetryBoard}>
              Thử lại
            </Button>
          </div>
        ) : segments.length > 0 ? (
          <>
            <div
              className={styles.stageTrack}
              role="img"
              aria-label={segments.map((s) => `${s.label} ${s.count}`).join(', ')}
            >
              {segments.map((segment) => (
                <span
                  key={segment.key}
                  className={styles.stageSeg}
                  data-stage={segment.key}
                  style={{ flexGrow: segment.count }}
                />
              ))}
            </div>
            <ul className={styles.stageLegend}>
              {segments.map((segment) => (
                <li
                  key={segment.key}
                  data-stage={segment.key}
                  data-revoked={segment.revoked || undefined}
                >
                  <Link to={segment.to}>
                    <i aria-hidden="true" className={styles.stageSeg} data-stage={segment.key} />
                    <span>{segment.label}</span>
                    <strong>{segment.count.toLocaleString('vi-VN')}</strong>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className={styles.lotsEmpty}>
            Chưa có lô hoa nào. <Link to="/quan-ly/lo?tao=1">Tạo lô hoa đầu tiên</Link>
          </p>
        )}

        {quickLot && (
          <div className={styles.quickLot}>
            <Link to={`/quan-ly/lo/${quickLot.id}`} className={styles.quickLotMain}>
              <span className={styles.quickLotThumb} aria-hidden="true">
                {quickLot.photo ? (
                  <img src={quickLot.photo.thumb || quickLot.photo.medium} alt="" loading="lazy" />
                ) : (
                  <Icon name="flowerBed" />
                )}
              </span>
              <span className={styles.quickLotText}>
                <strong>{quickLot.name}</strong>
                <small>{quickLot.meta}</small>
              </span>
            </Link>
            <Link
              to={quickLot.to}
              className={styles.quickLotAction}
              aria-label={`Ghi nhật ký lô ${quickLot.name}`}
            >
              <span className={styles.quickLotActionText}>Ghi nhật ký</span>
              <Icon name="edit" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

/** Bốn việc đang chờ: mỗi số là một liên kết; cột phải của doanh số, hoặc một hàng với nhân viên. */
function Tiles({ tiles, className }: { tiles: OverviewTile[]; className: string | undefined }) {
  return (
    <ul className={className} aria-label="Tóm tắt công việc">
      {tiles.map((tile) => (
        <li key={tile.label}>
          <Link to={tile.to!}>
            <span>{tile.label}</span>
            <strong data-tone={(tile.count ?? 0) > 0 ? tile.tone : undefined}>
              {tile.error ? (
                <>
                  <span aria-hidden="true">–</span>
                  <span className={styles.srOnly}>Không tải được</span>
                </>
              ) : (
                (tile.count?.toLocaleString('vi-VN') ?? '—')
              )}
            </strong>
            <Icon name="arrowRight" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Doanh số đã tất toán của vườn. API nhà vườn chưa có kỳ trước nên không hiện so sánh. */
function Revenue({ period }: { period: Period }) {
  const figures = useQuery({
    queryKey: ['farm-analytics', period],
    queryFn: ({ signal }) => getFarmAnalytics(period, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const data = figures.data;
  const days = PERIODS.find((item) => item.value === (data?.period ?? period))!.days;
  return (
    <div className={figure.revenueMain} aria-busy={figures.isFetching}>
      {figures.isPending ? (
        <SkeletonCard lines={6} />
      ) : figures.isError ? (
        <ErrorState error={figures.error} retry={() => void figures.refetch()} />
      ) : (
        data && (
          <>
            <div className={figure.revenueHead}>
              <div>
                <p className={figure.label}>Doanh số {days} ngày qua</p>
                <p className={figure.big}>
                  {BigInt(data.channels.total.gmvVnd).toLocaleString('vi-VN')} <small>đ</small>
                </p>
                <p className={figure.change}>Thực nhận {vnd(data.channels.total.netEarningsVnd)}</p>
              </div>
              <div className={styles.balance}>
                <p className={figure.label}>Số dư khả dụng</p>
                <p>{vnd(data.wallet.availableBalanceVnd)}</p>
                <MoreLink to="/quan-ly/vi-tien">Mở ví</MoreLink>
              </div>
            </div>
            <RevenueChart
              title="Doanh số"
              series={revenueSeries({
                period: data.period,
                from: data.from,
                to: data.to,
                finance: { dailySeries: data.dailySeries },
              })}
            />
          </>
        )
      )}
    </div>
  );
}

function FarmCard() {
  const user = useSession().data?.user;
  const queryClient = useQueryClient();
  const { query } = useArtisanWorkOverview(user);
  const work = query.data;
  const farm = work?.farm;
  const toggleVisit = useMutation({
    mutationFn: () => {
      if (!farm?.visitSettings) return Promise.resolve(null);
      return setVisitPaused(farm.visitSettings, !farm.visitSettings.paused);
    },
    onSuccess: () => {
      notify.success(
        farm?.visitSettings?.paused
          ? 'Đã mở lại đón khách tại vườn.'
          : 'Đã tạm ngưng đón khách tại vườn.',
      );
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (error) => notify.failure(error, () => toggleVisit.mutate()),
  });
  if (!farm) return null;
  return (
    <section className={`${figure.card} ${styles.farm}`} aria-label="Vườn của tôi">
      <div className={styles.farmHead}>
        <h2>Trạng thái vườn</h2>
        <VisitBadge visit={farm.visitStatus} />
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Lượt đặt tham quan hôm nay</dt>
          <dd>{work?.todayToursCount ?? 0}</dd>
        </div>
        <div>
          <dt>Hiển thị công khai</dt>
          <dd>
            <StatusPill
              status={farm.publicReady ? 'active' : 'pending'}
              label={farm.publicReady ? 'Đã hiển thị' : 'Chưa đủ mục công khai'}
            />
          </dd>
        </div>
      </dl>
      <div className={styles.actions}>
        {user?.farm?.isOwner && (
          <LinkRow to="/quan-ly/ho-so" icon="edit" title="Cập nhật hồ sơ vườn" />
        )}
        <LinkRow to="/quan-ly/tham-quan" icon="ticket" title="Lịch đón khách" />
        {farm.publicReady && (
          <LinkRow to={`/nha-vuon/${farm.slug}`} icon="eye" title="Xem trang công khai" />
        )}
        {farm.canToggleVisit && farm.visitSettings?.enabled && (
          <Button
            type="button"
            tone="secondary"
            busy={toggleVisit.isPending}
            onClick={() => toggleVisit.mutate()}
          >
            {toggleVisit.isPending
              ? 'Đang cập nhật…'
              : farm.visitSettings.paused
                ? 'Mở lại đón khách'
                : 'Tạm ngưng đón khách'}
          </Button>
        )}
      </div>
    </section>
  );
}

type Batches = NonNullable<
  NonNullable<ReturnType<typeof useArtisanWorkOverview>['query']['data']>['activeBatches']
>;

function ActiveBatches({ batches }: { batches: Batches }) {
  return (
    <section className={figure.card} aria-labelledby="active-batches-heading">
      <div className={figure.cardHead}>
        <h2 id="active-batches-heading">Lô hoa đang theo dõi</h2>
        <Link to="/quan-ly/lo?xem=bang">Mở bảng giai đoạn</Link>
      </div>
      <ul className={styles.batches}>
        {batches.map((batch) => (
          <li key={batch.id}>
            <span className={styles.thumb} aria-hidden="true">
              {batch.latestPhoto ? (
                <img
                  src={batch.latestPhoto.thumb || batch.latestPhoto.medium}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <Icon name="flowerBed" />
              )}
            </span>
            <div>
              <Link to={`/quan-ly/lo/${batch.id}`}>{batch.name}</Link>
              <small>
                {batch.code}, {batch.milestoneCount} mốc
              </small>
            </div>
            <StatusPill
              status={batch.status}
              tone={batch.status === 'published' ? 'info' : 'neutral'}
              label={batch.latestStage ?? (batch.status === 'published' ? 'Đang canh tác' : 'Nháp')}
            />
            <ActionLink to={`/quan-ly/lo/${batch.id}#ghi-moc`} tone="quiet">
              Ghi mốc
            </ActionLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ArtisanLunarCalendar() {
  const occasions = upcomingFlowerOccasions(new Date(), 3);
  return (
    <section className={figure.card} aria-labelledby="artisan-lunar">
      <h2 id="artisan-lunar" className={figure.cardTitle}>
        Lịch hoa &amp; dịp sắp tới
      </h2>
      <ul className={styles.list}>
        {occasions.map((occ) => (
          <li key={`${occ.isoDate}-${occ.shortLabel}`}>
            <span>
              <strong>{occ.name}</strong>
            </span>
            <small>
              {date(occ.isoDate)}, {occ.daysUntil ? `còn ${occ.daysUntil} ngày` : 'hôm nay'}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ArtisanNews() {
  const userId = useSession().data?.user?.id;
  const pinned = useQuery({
    queryKey: ['overview', userId, 'pinned'],
    queryFn: ({ signal }) => listNews({ pageSize: 50 }, signal),
    staleTime: 60_000,
  });
  const utility = useQuery({
    queryKey: ['overview', userId, 'utility'],
    queryFn: ({ signal }) => listNews({ category: 'lich-cup-dien-nuoc', pageSize: 5 }, signal),
    staleTime: 60_000,
  });
  // Nếu một tin vừa ghim vừa thuộc lịch cúp điện, nước thì chỉ hiện ở nhóm lịch.
  const utilityItems: News[] = utility.data?.items ?? [];
  const utilityIds = new Set(utilityItems.map((item) => item.id));
  const pinnedItems: News[] = (pinned.data?.items ?? []).filter(
    (item) => item.pinned && item.category !== 'lich-cup-dien-nuoc' && !utilityIds.has(item.id),
  );
  const group = (title: string, items: News[], limit: number) =>
    items.length > 0 && (
      <div>
        <h3 className={figure.groupHead}>{title}</h3>
        <ul className={styles.list}>
          {items.slice(0, limit).map((news) => (
            <li key={news.id}>
              <span>
                <Link to={`/tin-tuc/${news.slug}`}>{news.title}</Link>
                <small>
                  {date(news.publishedAt)}
                  {news.scope === 'internal' && ', nội bộ'}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <section className={figure.card} aria-labelledby="artisan-news">
      <div className={figure.cardHead}>
        <h2 id="artisan-news">Tin ghim &amp; lịch điện, nước</h2>
        <Link to="/tin-tuc">Xem tất cả tin</Link>
      </div>
      {pinned.isPending || utility.isPending ? (
        <div className={figure.cardBody}>
          <SkeletonCard lines={3} />
        </div>
      ) : pinned.isError && utility.isError ? (
        <ErrorState
          error={pinned.error}
          retry={() => {
            void pinned.refetch();
            void utility.refetch();
          }}
        />
      ) : !pinnedItems.length && !utilityItems.length ? (
        <p className={figure.quiet}>Chưa có tin ghim hay lịch cúp điện, nước.</p>
      ) : (
        <>
          {group('Tin ghim', pinnedItems, 2)}
          {group('Lịch cúp điện, nước', utilityItems, 2)}
        </>
      )}
    </section>
  );
}
