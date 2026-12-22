import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import {
  ActionLink,
  Button,
  Empty,
  ErrorState,
  ListRow,
  Notice,
  Photo,
  SkeletonCard,
  StatusPill,
  VisitBadge,
} from '../../components/ui';
import { date, vnd } from '../../lib/format';
import { occasionCountdownText, upcomingFlowerOccasions } from '../../lib/lunar';
import { notify } from '../../lib/notify';
import {
  farmRoleLabel,
  FINANCE_ROLES,
  MODERATOR_ROLES,
  ORDER_ADMIN_ROLES,
  useSession,
} from '../auth/api';
import { getAdminAnalytics } from '../analytics/api';
import { Protected } from '../auth/pages';
import { listNews, type News } from '../community/api';
import { ArtisanTodo, OverviewTileRow } from './artisan-todo';
import { BqlRoleHeader } from './bql-role-header';
import { BqlVillageMap } from './bql-village-map';
import { setVisitPaused } from './api';
import { Workspace } from './layout';
import { RoleBanner } from './role-banner';
import {
  buildAdminWorkGroups,
  useAdminWorkOverview,
  useArtisanWorkOverview,
  type OverviewTile,
} from './work-items';
import styles from './workspace.module.css';

export function BuyerOverviewTiles({
  tiles,
  error,
  retry,
}: {
  tiles: OverviewTile[];
  error: unknown;
  retry: () => void;
}) {
  return (
    <>
      <OverviewTileRow tiles={tiles} />
      {Boolean(error) && (
        <Notice
          tone="error"
          action={
            <Button type="button" tone="quiet" onClick={retry}>
              Thử lại
            </Button>
          }
        >
          Không tải được một số số liệu tổng quan.
        </Notice>
      )}
    </>
  );
}

export function AdminOverview() {
  return (
    <Protected roles={[...new Set([...MODERATOR_ROLES, ...ORDER_ADMIN_ROLES])]}>
      <AdminDashboard />
    </Protected>
  );
}

function AdminDashboard() {
  const user = useSession().data?.user;
  const query = useAdminWorkOverview(user);
  const groups = query.data ? buildAdminWorkGroups(query.data) : [];
  const finance = user?.role === 'super_admin' || FINANCE_ROLES.some((role) => role === user?.role);

  return (
    <Workspace title="Tổng quan">
      <BqlRoleHeader />
      {finance && <AdminFigures />}
      <section className={styles.panel} aria-labelledby="admin-todo">
        <h2 id="admin-todo">Việc cần xử lý</h2>
        {query.isPending ? (
          <SkeletonCard lines={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : !groups.length ? (
          <Empty compact illustration="chrysanthemum-8" title="Mọi việc đã xong.">
            Hiện không có mục nào đang chờ bạn xử lý.
          </Empty>
        ) : (
          <div className={styles.workGroups}>
            {groups.map((group) => (
              <section key={group.key} aria-labelledby={`work-${group.key}`}>
                <div className={styles.panelHead}>
                  <h3 id={`work-${group.key}`}>{group.label}</h3>
                  <Link to={group.all}>Xem tất cả ({group.total.toLocaleString('vi-VN')})</Link>
                </div>
                <ul className={styles.rowList}>
                  {group.items.map((item) => (
                    <ListRow
                      key={item.key}
                      accent={item.late ? 'late' : undefined}
                      to={item.to}
                      title={item.title}
                      meta={item.meta}
                      right={
                        <span>
                          <strong>{item.rightTop}</strong>
                          <br />
                          {item.rightBottom}
                        </span>
                      }
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>
      <BqlVillageMap />
    </Workspace>
  );
}

/** Số liệu 30 ngày cho vai trò được xem tài chính; chi tiết ở tab Số liệu. */
function AdminFigures() {
  const userId = useSession().data?.user?.id;
  const query = useQuery({
    queryKey: ['overview', userId, 'admin-figures'],
    queryFn: ({ signal }) => getAdminAnalytics('30d', signal),
    staleTime: 60_000,
  });
  const data = query.data;
  return (
    <section className={styles.panel} aria-labelledby="admin-figures">
      <div className={styles.panelHead}>
        <h2 id="admin-figures">30 ngày qua</h2>
        <Link to="/quan-tri/thong-ke">Xem số liệu</Link>
      </div>
      {query.isPending ? (
        <SkeletonCard lines={1} />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <FactList
          min="9rem"
          items={[
            ...(data!.finance
              ? [{ label: 'Doanh số', value: vnd(data!.finance.channels.total.gmvVnd) }]
              : []),
            {
              label: 'Đơn',
              value: (data!.overview.wholesaleOrders + data!.overview.retailOrders).toLocaleString(
                'vi-VN',
              ),
            },
            { label: 'Vé tham quan', value: data!.overview.tourBookings.toLocaleString('vi-VN') },
          ]}
        />
      )}
    </section>
  );
}

export function ArtisanOverview() {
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
      const nextPaused = !farm?.visitSettings?.paused;
      notify.success(
        nextPaused ? 'Đã tạm ngưng đón khách tại vườn.' : 'Đã mở lại đón khách tại vườn.',
      );
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (error) => {
      notify.failure(error, () => toggleVisit.mutate());
    },
  });

  return (
    <Protected farm={{}}>
      <Workspace title="Tổng quan nhà vườn">
        <RoleBanner
          role="artisan"
          kicker={
            farm?.name
              ? `${farm.name} · Tây Tựu`
              : `${user?.farm ? (user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff) : 'Nhà vườn'} · Tây Tựu`
          }
        />

        {user?.farm && !user.farm.isOwner && (
          <nav className={styles.jumps} aria-label="Thao tác trong ngày">
            <Link to="/quan-ly/tham-quan">Soát vé tại vườn</Link>
            <Link to="/quan-ly/lo">Ghi nhật ký lô</Link>
            <Link to="/quan-ly/don-ban-le">Chuẩn bị đơn lẻ</Link>
          </nav>
        )}
        <div className={styles.farmOverview}>
          <ArtisanTodo />
          {farm && (
            <section className={`${styles.panel} ${styles.farmCard}`} aria-label="Vườn của tôi">
              <div className={styles.farmCardThumb}>
                {farm.coverPhoto ? (
                  <Photo media={farm.coverPhoto} alt={farm.name} />
                ) : (
                  <BrandImage name="village-greenhouse" alt="" sizes="14rem" />
                )}
              </div>
              <div className={styles.farmCardBody}>
                <div className={styles.farmCardHead}>
                  <h2>{farm.name}</h2>
                  <VisitBadge visit={farm.visitStatus} />
                </div>
                <FactList
                  className={styles.farmCardFacts}
                  min="9rem"
                  items={[
                    { label: 'Lượt đặt tham quan hôm nay', value: work?.todayToursCount ?? 0 },
                    {
                      label: 'Hiển thị công khai',
                      value: (
                        <StatusPill
                          status={farm.publicReady ? 'active' : 'pending'}
                          label={farm.publicReady ? 'Đã hiển thị' : 'Chưa đủ mục công khai'}
                        />
                      ),
                    },
                  ]}
                />
                <div className={styles.farmCardActions}>
                  {user?.farm?.isOwner && (
                    <Link to="/quan-ly/ho-so" className={styles.secondaryAction}>
                      Cập nhật hồ sơ vườn
                    </Link>
                  )}
                  <Link to="/quan-ly/tham-quan" className={styles.secondaryAction}>
                    Lịch đón khách
                  </Link>
                  {farm.publicReady && (
                    <Link to={`/nha-vuon/${farm.slug}`} className={styles.secondaryAction}>
                      Xem trang công khai
                    </Link>
                  )}
                  {farm.canToggleVisit && farm.visitSettings?.enabled && (
                    <Button
                      type="button"
                      tone="quiet"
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
              </div>
            </section>
          )}
        </div>
        {work?.activeBatches && work.activeBatches.length > 0 && (
          <section className={styles.panel} aria-labelledby="active-batches-heading">
            <div className={styles.panelHead}>
              <h2 id="active-batches-heading">Lô hoa đang theo dõi</h2>
              <Link to="/quan-ly/lo">Mở bảng giai đoạn</Link>
            </div>
            <ul className={styles.activeBatchGrid}>
              {work.activeBatches.map((batch) => (
                <li key={batch.id} className={styles.activeBatchCard}>
                  {/* Cùng đích với liên kết tên lô bên cạnh nên ẩn khỏi bàn phím và trình đọc màn hình. */}
                  <Link
                    to={`/quan-ly/lo/${batch.id}`}
                    className={styles.activeBatchPhoto}
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    {batch.latestPhoto ? (
                      <img
                        src={batch.latestPhoto.thumb || batch.latestPhoto.medium}
                        alt=""
                        loading="lazy"
                      />
                    ) : (
                      <span className={styles.activeBatchPlaceholder}>
                        <Icon name="flowerBed" />
                      </span>
                    )}
                  </Link>
                  <div className={styles.activeBatchInfo}>
                    <Link to={`/quan-ly/lo/${batch.id}`} className={styles.activeBatchTitle}>
                      {batch.name}
                    </Link>
                    <p className={styles.meta}>
                      <span className={styles.codeChip}>{batch.code}</span>
                      {!batch.name.toLowerCase().includes(batch.productName.toLowerCase()) &&
                        ` ${batch.productName}`}
                    </p>
                    <div className={styles.activeBatchMetaRow}>
                      <StatusPill
                        status={batch.status}
                        tone={batch.status === 'published' ? 'info' : 'neutral'}
                        label={
                          batch.latestStage ??
                          (batch.status === 'published' ? 'Đang canh tác' : 'Nháp')
                        }
                      />
                      <span className={styles.meta}>{batch.milestoneCount} mốc</span>
                      <ActionLink
                        to={`/quan-ly/lo/${batch.id}#ghi-moc`}
                        tone="quiet"
                        className={styles.activeBatchAction}
                      >
                        Ghi mốc
                      </ActionLink>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className={styles.artisanBottomGrid}>
          <ArtisanNews />
          <ArtisanLunarCalendar />
        </div>
      </Workspace>
    </Protected>
  );
}

function ArtisanLunarCalendar() {
  const occasions = upcomingFlowerOccasions(new Date(), 4);
  return (
    <section className={styles.panel} aria-labelledby="artisan-lunar">
      <div className={styles.panelHead}>
        <h2 id="artisan-lunar">Lịch hoa &amp; dịp sắp tới</h2>
        <Link to="/quan-ly/thong-ke">Xem thống kê</Link>
      </div>
      <ul className={styles.lunarList}>
        {occasions.map((occ) => (
          <li key={`${occ.isoDate}-${occ.shortLabel}`} className={styles.lunarItem}>
            <div>
              <strong>{occ.name}</strong>
              <span className={styles.meta}>
                {date(occ.isoDate)}
                {occ.isLunar ? ` · ${occ.dateLabel}` : ''}
              </span>
            </div>
            <span className={styles.lunarCountdown}>{occasionCountdownText(occ)}</span>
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

  if (pinned.isPending || utility.isPending) {
    return (
      <section className={styles.panel}>
        <h2>Thông báo làng hoa</h2>
        <SkeletonCard lines={3} />
      </section>
    );
  }
  if (pinned.isError && utility.isError) {
    return (
      <section className={styles.panel}>
        <h2>Thông báo làng hoa</h2>
        <ErrorState
          error={pinned.error}
          retry={() => {
            void pinned.refetch();
            void utility.refetch();
          }}
        />
      </section>
    );
  }

  // Nếu một tin vừa ghim vừa thuộc lịch cúp điện, nước thì ưu tiên hiển thị bên cột Lịch cúp điện, nước.
  const utilityItems: News[] = utility.data?.items ?? [];
  const utilityIds = new Set(utilityItems.map((item) => item.id));
  const pinnedItems: News[] = (pinned.data?.items ?? []).filter(
    (item) => item.pinned && item.category !== 'lich-cup-dien-nuoc' && !utilityIds.has(item.id),
  );

  /** Mỗi nhóm chỉ hiện vài tin mới nhất; phần còn lại nằm ở trang tin tức. */
  const renderCompactList = (title: string, items: News[], limit: number, all: string) => {
    if (!items.length) return null;
    return (
      <div className={styles.newsGroup}>
        <h3>{title}</h3>
        <ul className={styles.compactNews}>
          {items.slice(0, limit).map((news) => (
            <li key={news.id}>
              <div className={styles.newsChips}>
                <span className={styles.newsDate}>{date(news.publishedAt)}</span>
                {news.scope === 'internal' && <span className={styles.newsDate}>Nội bộ</span>}
              </div>
              <Link to={`/tin-tuc/${news.slug}`}>{news.title}</Link>
            </li>
          ))}
        </ul>
        {items.length > limit && (
          <Link to={all} className={styles.newsMore}>
            Xem tất cả ({items.length})
          </Link>
        )}
      </div>
    );
  };

  return (
    <section className={styles.panel} aria-labelledby="artisan-news">
      <div className={styles.panelHead}>
        <h2 id="artisan-news">Tin ghim &amp; lịch điện, nước</h2>
        <Link to="/tin-tuc">Xem tất cả tin</Link>
      </div>
      {!pinnedItems.length && !utilityItems.length ? (
        <Empty
          compact
          illustration="chrysanthemum-8"
          title="Chưa có tin ghim hay lịch cúp điện, nước"
          action={{ label: 'Xem tin cộng đồng', to: '/tin-tuc' }}
        />
      ) : (
        <div className={styles.newsGrid}>
          {renderCompactList('Tin ghim', pinnedItems, 4, '/tin-tuc')}
          {renderCompactList(
            'Lịch cúp điện, nước',
            utilityItems,
            3,
            '/tin-tuc?chuyen-muc=lich-cup-dien-nuoc',
          )}
        </div>
      )}
    </section>
  );
}
