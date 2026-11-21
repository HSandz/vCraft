import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ErrorState, ListRow, Loading, StatusPill } from '../../components/ui';
import { date } from '../../lib/format';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { listNews, type News } from '../community/api';
import { ArtisanTodo, OverviewTileRow, type OverviewTile } from './artisan-todo';
import { useWorkspaceBadges } from './badges';
import { Workspace } from './layout';
import styles from './workspace.module.css';

function BuyerOverviewTilesImpl() {
  const user = useSession().data?.user;
  const { counts, pending } = useWorkspaceBadges(user);
  const tiles: OverviewTile[] = [
    {
      label: 'Đến lượt bạn',
      count: pending.buyer ? null : counts.buyerTurn,
      to: '/yeu-cau-bao-gia?den-luot=1',
      icon: 'bell',
      tone: 'accent',
    },
    {
      label: 'Đang sản xuất',
      count: pending.buyer ? null : counts.buyerOrdersInProduction,
      to: '/don-hang?trang-thai=in_production',
      icon: 'package',
    },
    {
      label: 'Trễ hạn',
      count: pending.buyer ? null : counts.buyerOrdersLate,
      to: '/don-hang?tre-han=1',
      icon: 'flag',
      tone: 'danger',
    },
  ];
  return <OverviewTileRow tiles={tiles} />;
}

export function BuyerOverviewTiles() {
  return <BuyerOverviewTilesImpl />;
}

export function AdminOverview() {
  return (
    <Protected roles={['admin']}>
      <AdminDashboard />
    </Protected>
  );
}

function AdminDashboard() {
  const user = useSession().data?.user;
  const { counts, pending, adminError, retryAdmin } = useWorkspaceBadges(user);

  const tiles: OverviewTile[] = [
    {
      label: 'Hồ sơ chờ duyệt',
      count: pending.admin ? null : counts.adminPendingArtisans,
      to: '/quan-tri/duyet-nha-vuon?trang-thai=pending',
      icon: 'shieldCheck',
      tone: 'accent',
    },
    {
      label: 'Cần điều phối',
      count: pending.admin ? null : counts.adminCoordination,
      to: '/quan-tri/dieu-phoi',
      icon: 'fileText',
      tone: 'accent',
    },
    {
      label: 'Trễ hạn',
      count: pending.admin ? null : counts.adminLateOrders,
      to: '/quan-tri/don-hang?tre-han=1',
      icon: 'package',
      tone: 'danger',
    },
    {
      label: 'Phản ánh mở',
      count: pending.admin ? null : counts.adminOpenComplaints,
      to: '/quan-tri/phan-anh',
      icon: 'flag',
      tone: 'danger',
    },
  ];

  const items = [
    {
      label: 'Duyệt hồ sơ nhà vườn mới',
      count: counts.adminPendingArtisans,
      to: '/quan-tri/duyet-nha-vuon?trang-thai=pending',
      status: 'pending',
      statusLabel: 'Chờ duyệt',
    },
    {
      label: 'Lập phương án điều phối yêu cầu',
      count: counts.adminCoordination,
      to: '/quan-tri/dieu-phoi',
      status: 'coordination_requested',
      statusLabel: 'Cần điều phối',
    },
    {
      label: 'Theo dõi đơn hàng có phần trễ hạn',
      count: counts.adminLateOrders,
      to: '/quan-tri/don-hang?tre-han=1',
      status: 'late',
      statusLabel: 'Trễ hạn',
    },
    {
      label: 'Phản hồi phản ánh của khách mua',
      count: counts.adminOpenComplaints,
      to: '/quan-tri/phan-anh',
      status: 'open',
      statusLabel: 'Đang mở',
    },
  ].filter((item) => item.count > 0);

  return (
    <Workspace title="Tổng quan Ban quản lý">
      <OverviewTileRow tiles={tiles} />
      <section className={styles.panel} aria-labelledby="admin-todo">
        <h2 id="admin-todo">Việc cần xử lý</h2>
        {pending.admin ? (
          <Loading label="Đang tải công việc…" />
        ) : adminError ? (
          <ErrorState error={adminError} retry={retryAdmin} />
        ) : items.length === 0 ? (
          <p className={styles.allDone}>Mọi việc đã xong.</p>
        ) : (
          <ul className={styles.rowList}>
            {items.map((item) => (
              <ListRow
                key={item.to}
                accent={item.status === 'late' ? 'late' : undefined}
                to={item.to}
                title={item.label}
                statuses={
                  item.status === 'late' ? undefined : (
                    <StatusPill status={item.status} label={item.statusLabel} />
                  )
                }
                right={<strong>{item.count.toLocaleString('vi-VN')} mục</strong>}
              />
            ))}
          </ul>
        )}
      </section>
    </Workspace>
  );
}

export function ArtisanOverview() {
  return (
    <Protected roles={['artisan']} active>
      <Workspace title="Tổng quan nhà vườn">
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

  const pinnedItems: News[] = (pinned.data?.items ?? []).filter((item) => item.pinned);
  const seen = new Set(pinnedItems.map((item) => item.id));
  const utilityItems: News[] = (utility.data?.items ?? []).filter((item) => !seen.has(item.id));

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
