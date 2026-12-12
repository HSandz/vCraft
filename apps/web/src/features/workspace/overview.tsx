import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import { BrandImage } from '../../components/brand-image';
import { Icon } from '../../components/icons';
import {
  Button,
  ErrorState,
  ListRow,
  Loading,
  Notice,
  StatusPill,
  VisitBadge,
} from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { date } from '../../lib/format';
import { occasionCountdownText, upcomingFlowerOccasions } from '../../lib/lunar';
import { MODERATOR_ROLES, ORDER_ADMIN_ROLES, roleHome, roleLabel, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { listNews, type News } from '../community/api';
import { ArtisanTodo, OverviewTileRow } from './artisan-todo';
import { BqlRoleHeader } from './bql-role-header';
import { BqlVillageMap } from './bql-village-map';
import { json } from './forms';
import { Workspace } from './layout';
import { RoleBanner } from './role-banner';
import { useAdminWorkOverview, useArtisanWorkOverview, type OverviewTile } from './work-items';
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
  const user = useSession().data?.user;
  return (
    <Protected roles={[...new Set([...MODERATOR_ROLES, ...ORDER_ADMIN_ROLES])]}>
      {user && roleHome(user) !== '/quan-tri' ? (
        <Navigate to={roleHome(user)} replace />
      ) : (
        <AdminDashboard />
      )}
    </Protected>
  );
}

function AdminDashboard() {
  const user = useSession().data?.user;
  const { tiles, items, pending, allFailed, error, retry } = useAdminWorkOverview(user);

  return (
    <Workspace title="Tổng quan Ban quản lý">
      <BqlRoleHeader />
      <OverviewTileRow tiles={tiles} />
      <section className={styles.panel} aria-labelledby="admin-todo">
        <h2 id="admin-todo">Việc cần xử lý</h2>
        {pending ? (
          <Loading label="Đang tải công việc…" />
        ) : allFailed && error ? (
          <ErrorState error={error} retry={retry} />
        ) : (
          <>
            {error && (
              <Notice
                tone="error"
                action={
                  <Button type="button" tone="quiet" onClick={retry}>
                    Thử lại
                  </Button>
                }
              >
                Không tải được một số dữ liệu việc cần xử lý.
              </Notice>
            )}
            {items.length === 0 ? (
              !error && <p className={styles.allDone}>Mọi việc đã xong.</p>
            ) : (
              <ul className={styles.rowList}>
                {items
                  .slice()
                  .sort((a, b) => Number(b.accent === 'late') - Number(a.accent === 'late'))
                  .map((item) => (
                    <ListRow
                      key={item.key}
                      accent={item.accent}
                      to={item.to}
                      title={item.title}
                      meta={item.meta}
                      statuses={
                        item.status === 'late' ? undefined : (
                          <StatusPill status={item.status} label={item.statusLabel} />
                        )
                      }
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
            )}
          </>
        )}
      </section>
      <BqlVillageMap />
    </Workspace>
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
      return apiFetch(
        '/api/artisans/me/visit',
        json('PUT', {
          ...farm.visitSettings,
          paused: !farm.visitSettings.paused,
        }),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['artisan-work'] });
    },
  });

  return (
    <Protected roles={['artisan', 'artisan_staff']} active>
      <Workspace title="Tổng quan nhà vườn">
        <RoleBanner
          role="artisan"
          kicker={
            farm?.name
              ? `${farm.name} · Tây Tựu`
              : `${user ? roleLabel[user.role] : 'Nhà vườn'} · Tây Tựu`
          }
          userName={user?.fullName}
          subtitle="Theo dõi lô hoa, chào giá sỉ và lịch đón khách tại vườn trong ngày."
          badge={farm ? <VisitBadge visit={farm.visitStatus} /> : undefined}
        />

        {user?.role === 'artisan_staff' && (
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
                  <img
                    src={farm.coverPhoto.medium || farm.coverPhoto.thumb}
                    alt={farm.name}
                    loading="lazy"
                  />
                ) : (
                  <>
                    <BrandImage name="village-greenhouse" alt="" sizes="14rem" />
                    <small>Ảnh minh họa AI</small>
                  </>
                )}
              </div>
              <div className={styles.farmCardBody}>
                <div className={styles.farmCardHead}>
                  <h2>{farm.name}</h2>
                  <VisitBadge visit={farm.visitStatus} />
                </div>
                <p className={styles.farmCardMeta}>
                  Lượt đặt tham quan hôm nay: <strong>{work?.todayToursCount ?? 0}</strong> lượt
                  {farm.publicReady ? ' · Đã hiển thị công khai' : ' · Chưa đủ mục công khai'}
                </p>
                <div className={styles.farmCardActions}>
                  {user?.role === 'artisan' && (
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
                      disabled={toggleVisit.isPending}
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
                {toggleVisit.isError && (
                  <p role="alert" className={styles.inlineError}>
                    Không đổi được trạng thái đón khách. Vui lòng thử lại trong phần Hồ sơ.
                  </p>
                )}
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
                      {batch.code} · {batch.productName}
                    </p>
                    <div className={styles.activeBatchMetaRow}>
                      <StatusPill
                        status={batch.status}
                        label={
                          batch.latestStage ??
                          (batch.status === 'published' ? 'Đang canh tác' : 'Nháp')
                        }
                      />
                      <span className={styles.meta}>{batch.milestoneCount} mốc</span>
                      <Link
                        to={`/quan-ly/lo/${batch.id}#ghi-moc`}
                        className={styles.activeBatchCta}
                      >
                        Ghi mốc
                      </Link>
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
        <Loading label="Đang tải tin tức…" />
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

  const renderCompactList = (title: string, items: News[]) => {
    if (!items.length) return null;
    return (
      <div className={styles.newsGroup}>
        <h3>{title}</h3>
        <ul className={styles.compactNews}>
          {items.map((news) => (
            <li key={news.id}>
              <Link to={`/tin-tuc/${news.slug}`}>{news.title}</Link>
              <span className={styles.meta}>
                {date(news.publishedAt)}
                {news.scope === 'internal' ? ' · Nội bộ' : ''}
              </span>
            </li>
          ))}
        </ul>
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
        <p className={styles.allDone}>Hiện chưa có tin ghim hay lịch cúp điện, nước.</p>
      ) : (
        <div className={styles.newsGrid}>
          {renderCompactList('Tin ghim', pinnedItems)}
          {renderCompactList('Lịch cúp điện, nước', utilityItems)}
        </div>
      )}
    </section>
  );
}
