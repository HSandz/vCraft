import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { Button, ErrorState, ListRow, Loading, Notice, StatusPill } from '../../components/ui';
import { date } from '../../lib/format';
import { MODERATOR_ROLES, ORDER_ADMIN_ROLES, roleHome, roleLabel, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { listNews, type News } from '../community/api';
import { ArtisanTodo, OverviewTileRow } from './artisan-todo';
import { Workspace } from './layout';
import { useAdminWorkOverview, type OverviewTile } from './work-items';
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
                {items.map((item) => (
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
    </Workspace>
  );
}

export function ArtisanOverview() {
  const user = useSession().data?.user;
  const banner = hasBrandImage('ws-artisan') ? 'ws-artisan' : 'dawn-mist';
  return (
    <Protected roles={['artisan', 'artisan_staff']} active>
      <Workspace title="Tổng quan nhà vườn">
        <div className={styles.artisanBanner} data-theme="dark">
          <BrandImage
            name={banner}
            alt=""
            sizes="(max-width: 767px) 100vw, 960px"
            className={styles.artisanBannerPhoto}
          />
          <div className={styles.artisanBannerBody}>
            <p className={styles.artisanBannerKicker}>
              {user ? roleLabel[user.role] : 'Nhà vườn'} · Tây Tựu
            </p>
            <p className={styles.artisanBannerGreeting}>
              {user ? `Chào ${user.fullName}, chúc một ngày mùa bội thu.` : 'Vườn của tôi'}
            </p>
          </div>
        </div>
        <ArtisanTodo />
        <ArtisanNews />
      </Workspace>
    </Protected>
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
