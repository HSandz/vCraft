import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button, ErrorState, ListRow, Loading, Notice, StatusPill } from '../../components/ui';
import { date } from '../../lib/format';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { listNews, type News } from '../community/api';
import { ArtisanTodo, OverviewTileRow, type OverviewTile } from './artisan-todo';
import { useWorkspaceBadges } from './badges';
import { Workspace } from './layout';
import { formatOverdue, formatWaitTime } from './wait-time';
import styles from './workspace.module.css';

function BuyerOverviewTilesImpl() {
  const user = useSession().data?.user;
  const { metrics, buyerError, retryBuyer } = useWorkspaceBadges(user);
  const tiles: OverviewTile[] = [
    {
      label: 'Đến lượt bạn',
      count: metrics.buyerTurn.count,
      error: metrics.buyerTurn.error,
      to: '/yeu-cau-bao-gia?den-luot=1',
      icon: 'bell',
      tone: 'accent',
    },
    {
      label: 'Đang sản xuất',
      count: metrics.buyerOrdersInProduction.count,
      error: metrics.buyerOrdersInProduction.error,
      to: '/don-hang?trang-thai=in_production',
      icon: 'package',
    },
    {
      label: 'Trễ hạn',
      count: metrics.buyerOrdersLate.count,
      error: metrics.buyerOrdersLate.error,
      to: '/don-hang?tre-han=1',
      icon: 'flag',
      tone: 'danger',
    },
  ];
  return (
    <>
      <OverviewTileRow tiles={tiles} />
      {buyerError && (
        <Notice
          tone="error"
          action={
            <Button type="button" tone="quiet" onClick={retryBuyer}>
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
  const { counts, metrics, adminHeads, pending, adminError, retryAdmin } = useWorkspaceBadges(user);

  const tiles: OverviewTile[] = [
    {
      label: 'Hồ sơ chờ duyệt',
      count: metrics.adminPendingArtisans.count,
      error: metrics.adminPendingArtisans.error,
      to: '/quan-tri/duyet-nha-vuon?trang-thai=pending',
      icon: 'shieldCheck',
      tone: 'accent',
    },
    {
      label: 'Cần điều phối',
      count: metrics.adminCoordination.count,
      error: metrics.adminCoordination.error,
      to: '/quan-tri/dieu-phoi',
      icon: 'fileText',
      tone: 'accent',
    },
    {
      label: 'Trễ hạn',
      count: metrics.adminLateOrders.count,
      error: metrics.adminLateOrders.error,
      to: '/quan-tri/don-hang?tre-han=1',
      icon: 'package',
      tone: 'danger',
    },
    {
      label: 'Phản ánh mở',
      count: metrics.adminOpenComplaints.count,
      error: metrics.adminOpenComplaints.error,
      to: '/quan-tri/phan-anh',
      icon: 'flag',
      tone: 'danger',
    },
  ];

  // Danh sách hiển thị mục chờ lâu nhất / đơn trễ hạn lâu nhất (theo ngày cần giao sớm nhất) từ dữ liệu đã có.
  const items = [
    ...(counts.adminPendingArtisans > 0 && adminHeads.pendingArtisan
      ? [
          {
            key: `artisan-${adminHeads.pendingArtisan.id}`,
            to: `/quan-tri/duyet-nha-vuon/${adminHeads.pendingArtisan.id}`,
            title: adminHeads.pendingArtisan.name,
            meta: `Hồ sơ chờ duyệt lâu nhất · ${adminHeads.pendingArtisan.ownerName}`,
            status: 'pending' as const,
            statusLabel: 'Chờ duyệt',
            accent: undefined,
            rightTop: formatWaitTime(
              adminHeads.pendingArtisan.updatedAt || adminHeads.pendingArtisan.submittedAt,
            ),
            rightBottom: `Nộp ${date(adminHeads.pendingArtisan.submittedAt)}`,
          },
        ]
      : []),
    ...(counts.adminCoordination > 0 && adminHeads.coordination
      ? [
          {
            key: `coord-${adminHeads.coordination.id}`,
            to: `/quan-tri/dieu-phoi/${adminHeads.coordination.id}`,
            title: adminHeads.coordination.title,
            meta: `Chờ điều phối lâu nhất · ${adminHeads.coordination.code} · ${adminHeads.coordination.liveBids} chào giá`,
            status: 'coordination_requested' as const,
            statusLabel: 'Cần điều phối',
            accent: undefined,
            rightTop: formatWaitTime(
              adminHeads.coordination.coordinationRequestedAt ?? adminHeads.coordination.createdAt,
            ),
            rightBottom: `Cần giao ${date(adminHeads.coordination.neededOn)}`,
          },
        ]
      : []),
    ...(counts.adminLateOrders > 0 && adminHeads.lateOrder
      ? [
          {
            key: `late-${adminHeads.lateOrder.id}`,
            to: `/quan-tri/don-hang/${adminHeads.lateOrder.id}`,
            title: adminHeads.lateOrder.title,
            meta: `Đơn trễ hạn lâu nhất · ${adminHeads.lateOrder.code} · ${adminHeads.lateOrder.partsDelivered}/${adminHeads.lateOrder.partsTotal} phần đã giao`,
            status: 'late' as const,
            statusLabel: 'Trễ hạn',
            accent: 'late' as const,
            rightTop: formatOverdue(adminHeads.lateOrder.neededOn) ?? 'Có phần trễ hạn',
            rightBottom: `Cần giao ${date(adminHeads.lateOrder.neededOn)}`,
          },
        ]
      : []),
    ...(counts.adminOpenComplaints > 0 && adminHeads.openComplaint
      ? [
          {
            key: `complaint-${adminHeads.openComplaint.id}`,
            to: `/quan-tri/don-hang/${adminHeads.openComplaint.orderId}`,
            title: adminHeads.openComplaint.orderTitle || adminHeads.openComplaint.orderCode,
            meta: `Phản ánh mở lâu nhất · ${adminHeads.openComplaint.orderCode} · ${adminHeads.openComplaint.buyerName}`,
            status: 'open' as const,
            statusLabel: 'Đang mở',
            accent: undefined,
            rightTop: formatWaitTime(adminHeads.openComplaint.createdAt),
            rightBottom: `Gửi ${date(adminHeads.openComplaint.createdAt)}`,
          },
        ]
      : []),
  ];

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
