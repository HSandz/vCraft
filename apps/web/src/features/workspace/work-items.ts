import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query';
import type { IconName } from '../../components/icons';
import { apiFetch } from '../../lib/api';
import { date } from '../../lib/format';
import type { Page } from '../../lib/types';
import type { User } from '../auth/api';
import { useNotifications, type NotificationPage } from '../notifications/api';
import { buildBuyerDashboardTiles, type BuyerDashboardData } from './buyer-work';
import { formatOverdue, formatWaitTime } from './wait-time';

import type { Media, Visit } from '../../lib/types';

export interface ArtisanWork {
  today?: string;
  farm?: {
    id: string;
    slug: string;
    name: string;
    publicReady: boolean;
    avatar: Media | null;
    coverPhoto: Media | null;
    visitStatus: Visit;
    canToggleVisit: boolean;
    visitSettings: {
      enabled: boolean;
      schedule: ({ open: string; close: string } | null)[];
      activities: string[];
      fee: string | null;
      notes: string | null;
      paused: boolean;
      pausedReason: string | null;
      reopenOn: string | null;
    } | null;
  };
  activeBatches?: {
    id: string;
    code: string;
    name: string;
    productName: string;
    status: 'draft' | 'published';
    startDate: string;
    expectedHarvestOn: string | null;
    milestoneCount: number;
    latestStage: string | null;
    latestMilestoneOn: string | null;
    latestPhoto: Media | null;
  }[];
  todayToursCount?: number;
  awaitingBid: {
    total: number;
    items: {
      id: string;
      code: string;
      title: string;
      quantity: number | null;
      unit: string | null;
      neededOn: string | null;
      bidDeadline: string | null;
    }[];
  };
  allocations: {
    total: number;
    items: {
      id: string;
      orderId: string;
      code: string;
      title: string;
      status: 'pending' | 'in_production';
      quantity: number;
      unit: string | null;
      committedOn: string;
      late: boolean;
    }[];
  };
  draftBatches: {
    total: number;
    items: { id: string; code: string; name: string; productName: string; startDate: string }[];
  };
  /** Đề nghị nhận thêm số lượng đang chờ nhà vườn xác nhận (QT-PB-18). */
  reallocations: {
    total: number;
    items: {
      id: string;
      requestCode: string;
      requestTitle: string;
      quantity: number;
      unit: string | null;
      unitPrice: number;
      committedOn: string;
    }[];
  };
}

export interface PendingArtisanHead {
  id: string;
  name: string;
  ownerName: string;
  submittedAt: string;
  updatedAt: string;
  outsideArea: boolean;
}

export interface CoordinationHead {
  id: string;
  code: string;
  title: string;
  neededOn: string | null;
  coordinationRequestedAt: string | null;
  liveBids: number;
  createdAt: string;
}

export interface LateOrderHead {
  id: string;
  code: string;
  title: string;
  neededOn: string;
  partsDelivered: number;
  partsTotal: number;
  createdAt: string;
}

export interface OpenComplaintHead {
  id: string;
  orderId: string;
  orderCode: string;
  orderTitle: string;
  buyerName: string;
  createdAt: string;
}

export interface BadgeMetric {
  count: number | null;
  pending: boolean;
  error: boolean;
}

export interface NavBadgeInfo {
  count: number;
  tone: 'accent' | 'danger';
  label: string;
}

export interface OverviewTile {
  label: string;
  count: number | null;
  error?: boolean;
  /** Không có thì thẻ chỉ là số liệu, không dẫn đi đâu. Bắt đầu bằng `#` là mốc trong trang. */
  to?: string;
  /** Giá trị đã định dạng (ví dụ tiền), thay cho `count`. */
  value?: string;
  hint?: string;
  icon: IconName;
  tone?: 'danger' | 'accent';
  sparkline?: readonly number[];
  delta?: { text: string; tone?: 'up' | 'down' | 'flat' };
}

export interface AdminQueueItem {
  key: string;
  to: string;
  title: string;
  meta: string;
  status: 'pending' | 'coordination_requested' | 'late' | 'open';
  statusLabel: string;
  accent?: 'late';
  rightTop: string;
  rightBottom: string;
}

export interface QuerySlice<T> {
  isPending: boolean;
  isError: boolean;
  data: T | undefined;
  error: Error | null;
  refetch?: () => unknown;
}

const OVERVIEW_STALE_TIME = 20_000;

export const WORKSPACE_QUERY_PREFIXES = ['workspace', 'overview', 'notifications'] as const;

export function isWorkspaceQueryKey(queryKey: readonly unknown[]): boolean {
  return (WORKSPACE_QUERY_PREFIXES as readonly string[]).includes(String(queryKey[0]));
}

export function invalidateWorkspaceQueries(client: QueryClient): Promise<void> {
  return client.invalidateQueries({ predicate: ({ queryKey }) => isWorkspaceQueryKey(queryKey) });
}

export function buyerTurnQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, 'buyer-turn'] as const,
    queryFn: ({ signal }) =>
      apiFetch<Page<unknown>>('/api/quotation-requests?turn=1&pageSize=1', { signal }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function buyerInProductionQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, 'buyer-prod'] as const,
    queryFn: ({ signal }) =>
      apiFetch<Page<unknown>>('/api/orders?status=in_production&pageSize=1', { signal }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function buyerLateOrdersQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, 'buyer-late'] as const,
    queryFn: ({ signal }) => apiFetch<Page<unknown>>('/api/orders?late=1&pageSize=1', { signal }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function artisanWorkQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, 'work'] as const,
    queryFn: ({ signal }) => apiFetch<ArtisanWork>('/api/my/work', { signal }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function adminPendingArtisansQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, '/api/admin/artisans?status=pending&pageSize=1'] as const,
    queryFn: ({ signal }) =>
      apiFetch<Page<PendingArtisanHead>>('/api/admin/artisans?status=pending&pageSize=1', {
        signal,
      }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function adminCoordinationQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: [
      'overview',
      userId,
      '/api/admin/quotation-requests?coordination=1&pageSize=1',
    ] as const,
    queryFn: ({ signal }) =>
      apiFetch<Page<CoordinationHead>>('/api/admin/quotation-requests?coordination=1&pageSize=1', {
        signal,
      }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function adminLateOrdersQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, '/api/orders?late=1&pageSize=1'] as const,
    queryFn: ({ signal }) =>
      apiFetch<Page<LateOrderHead>>('/api/orders?late=1&pageSize=1', { signal }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function adminOpenComplaintsQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, '/api/admin/complaints?status=open&pageSize=1'] as const,
    queryFn: ({ signal }) =>
      apiFetch<Page<OpenComplaintHead>>('/api/admin/complaints?status=open&pageSize=1', {
        signal,
      }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

export function metricOf<T>(
  query: Pick<QuerySlice<T>, 'isPending' | 'isError' | 'data'>,
  pick: (data: T) => number | undefined,
): BadgeMetric {
  if (query.isPending) return { count: null, pending: true, error: false };
  if (query.isError) return { count: null, pending: false, error: true };
  return { count: pick(query.data as T) ?? 0, pending: false, error: false };
}

function retryFailed(queries: readonly QuerySlice<unknown>[]) {
  const failed = queries.filter((q) => q.isError);
  for (const q of failed.length > 0 ? failed : queries) {
    void q.refetch?.();
  }
}

export function buildNavBadges(
  role: User['role'] | undefined,
  sources: {
    notif: Pick<QuerySlice<NotificationPage>, 'isError' | 'data'>;
    buyerTurn?: Pick<QuerySlice<Page<unknown>>, 'isError' | 'data'>;
    buyerLate?: Pick<QuerySlice<Page<unknown>>, 'isError' | 'data'>;
    artisanWork?: Pick<QuerySlice<ArtisanWork>, 'isError' | 'data'>;
    adminArtisans?: Pick<QuerySlice<Page<PendingArtisanHead>>, 'isError' | 'data'>;
    adminCoord?: Pick<QuerySlice<Page<CoordinationHead>>, 'isError' | 'data'>;
    adminLate?: Pick<QuerySlice<Page<LateOrderHead>>, 'isError' | 'data'>;
    adminComplaints?: Pick<QuerySlice<Page<OpenComplaintHead>>, 'isError' | 'data'>;
  },
  /** Thành viên có nhà vườn đang hoạt động thêm huy hiệu Kênh nhà vườn. */
  hasActiveFarm = false,
): Record<string, NavBadgeInfo> {
  const byRoute: Record<string, NavBadgeInfo> = {};
  const putBadge = (
    route: string,
    failed: boolean,
    count: number,
    tone: 'accent' | 'danger',
    label: string,
  ) => {
    if (!failed && count > 0) byRoute[route] = { count, tone, label };
  };

  const unread = sources.notif.isError ? 0 : (sources.notif.data?.unread ?? 0);
  putBadge('/thong-bao', sources.notif.isError, unread, 'accent', `${unread} thông báo chưa đọc`);

  if (role === 'member') {
    const turnCount = sources.buyerTurn?.data?.total ?? 0;
    const lateCount = sources.buyerLate?.data?.total ?? 0;
    putBadge(
      '/yeu-cau-bao-gia',
      Boolean(sources.buyerTurn?.isError),
      turnCount,
      'accent',
      `${turnCount} mục cần xử lý`,
    );
    putBadge(
      '/don-hang',
      Boolean(sources.buyerLate?.isError),
      lateCount,
      'danger',
      `${lateCount} đơn trễ hạn`,
    );
  }
  if (role === 'member' && hasActiveFarm) {
    const failed = Boolean(sources.artisanWork?.isError);
    const work = sources.artisanWork?.data;
    const bids = work?.awaitingBid.total ?? 0;
    const parts = (work?.allocations.total ?? 0) + (work?.reallocations.total ?? 0);
    const drafts = work?.draftBatches.total ?? 0;
    putBadge('/quan-ly/yeu-cau-nhan-duoc', failed, bids, 'accent', `${bids} mục cần xử lý`);
    putBadge('/quan-ly/phan-viec', failed, parts, 'accent', `${parts} mục cần xử lý`);
    putBadge('/quan-ly/lo', failed, drafts, 'accent', `${drafts} mục cần xử lý`);
  }
  if (role === 'admin' || role === 'super_admin') {
    const pendingArtisans = sources.adminArtisans?.data?.total ?? 0;
    const coord = sources.adminCoord?.data?.total ?? 0;
    const late = sources.adminLate?.data?.total ?? 0;
    const complaints = sources.adminComplaints?.data?.total ?? 0;
    putBadge(
      '/quan-tri/duyet-nha-vuon',
      Boolean(sources.adminArtisans?.isError),
      pendingArtisans,
      'accent',
      `${pendingArtisans} mục cần xử lý`,
    );
    putBadge(
      '/quan-tri/dieu-phoi',
      Boolean(sources.adminCoord?.isError),
      coord,
      'accent',
      `${coord} mục cần xử lý`,
    );
    putBadge(
      '/quan-tri/don-hang',
      Boolean(sources.adminLate?.isError),
      late,
      'danger',
      `${late} đơn trễ hạn`,
    );
    putBadge(
      '/quan-tri/phan-anh',
      Boolean(sources.adminComplaints?.isError),
      complaints,
      'accent',
      `${complaints} mục cần xử lý`,
    );
  }

  return byRoute;
}

export function buildBuyerOverview(sources: {
  turn: QuerySlice<Page<unknown>>;
  inProduction: QuerySlice<Page<unknown>>;
  late: QuerySlice<Page<unknown>>;
}): { tiles: OverviewTile[]; error: Error | null } {
  const turn = metricOf(sources.turn, (d) => d.total);
  const prod = metricOf(sources.inProduction, (d) => d.total);
  const late = metricOf(sources.late, (d) => d.total);
  return {
    tiles: [
      {
        label: 'Đến lượt bạn',
        count: turn.count,
        error: turn.error,
        to: '/yeu-cau-bao-gia?den-luot=1',
        icon: 'fileText',
        tone: 'accent',
      },
      {
        label: 'Đang sản xuất',
        count: prod.count,
        error: prod.error,
        to: '/don-hang?trang-thai=in_production',
        icon: 'package',
      },
      {
        label: 'Trễ hạn',
        count: late.count,
        error: late.error,
        to: '/don-hang?tre-han=1',
        icon: 'clock',
        tone: 'danger',
      },
    ],
    error: sources.turn.error ?? sources.inProduction.error ?? sources.late.error ?? null,
  };
}

export function buildArtisanOverviewTiles(
  query: Pick<QuerySlice<ArtisanWork>, 'isError' | 'data'>,
): OverviewTile[] {
  const data = query.data;
  const isError = query.isError;
  return [
    {
      label: 'Chờ chào giá',
      count: !isError && data ? data.awaitingBid.total : null,
      error: isError,
      to: '/quan-ly/yeu-cau-nhan-duoc',
      icon: 'fileText',
      tone: 'accent',
    },
    {
      label: 'Cần giao',
      count: !isError && data ? data.allocations.total : null,
      error: isError,
      to: '/quan-ly/phan-viec',
      icon: 'truck',
    },
    {
      label: 'Đề nghị chờ',
      count: !isError && data ? data.reallocations.total : null,
      error: isError,
      to: '/quan-ly/phan-viec#de-nghi',
      icon: 'split',
      tone: 'accent',
    },
    {
      label: 'Lô nháp',
      count: !isError && data ? data.draftBatches.total : null,
      error: isError,
      to: '/quan-ly/lo?trang-thai=draft',
      icon: 'qrCode',
    },
  ];
}

export function buildAdminOverview(
  sources: {
    artisans: QuerySlice<Page<PendingArtisanHead>>;
    coordination: QuerySlice<Page<CoordinationHead>>;
    lateOrders: QuerySlice<Page<LateOrderHead>>;
    complaints: QuerySlice<Page<OpenComplaintHead>>;
  },
  now = new Date(),
): {
  tiles: OverviewTile[];
  items: AdminQueueItem[];
  pending: boolean;
  allFailed: boolean;
  error: Error | null;
} {
  const pendingArtisans = metricOf(sources.artisans, (d) => d.total);
  const coord = metricOf(sources.coordination, (d) => d.total);
  const late = metricOf(sources.lateOrders, (d) => d.total);
  const complaints = metricOf(sources.complaints, (d) => d.total);

  const tiles: OverviewTile[] = [
    {
      label: 'Hồ sơ chờ duyệt',
      count: pendingArtisans.count,
      error: pendingArtisans.error,
      to: '/quan-tri/duyet-nha-vuon?trang-thai=pending',
      icon: 'shieldCheck',
      tone: 'accent',
    },
    {
      label: 'Cần điều phối',
      count: coord.count,
      error: coord.error,
      to: '/quan-tri/dieu-phoi',
      icon: 'split',
      tone: 'accent',
    },
    {
      label: 'Trễ hạn',
      count: late.count,
      error: late.error,
      to: '/quan-tri/don-hang?tre-han=1',
      icon: 'clock',
      tone: 'danger',
    },
    {
      label: 'Phản ánh mở',
      count: complaints.count,
      error: complaints.error,
      to: '/quan-tri/phan-anh',
      icon: 'flag',
      tone: 'danger',
    },
  ];

  const items: AdminQueueItem[] = [];
  const artisanHead = !sources.artisans.isError ? sources.artisans.data?.items[0] : null;
  if ((pendingArtisans.count ?? 0) > 0 && artisanHead) {
    items.push({
      key: `artisan-${artisanHead.id}`,
      to: `/quan-tri/duyet-nha-vuon/${artisanHead.id}`,
      title: artisanHead.name,
      meta: `Hồ sơ chờ duyệt lâu nhất · ${artisanHead.ownerName}`,
      status: 'pending',
      statusLabel: 'Chờ duyệt',
      rightTop: formatWaitTime(artisanHead.updatedAt || artisanHead.submittedAt, now),
      rightBottom: `Nộp ${date(artisanHead.submittedAt)}`,
    });
  }

  const coordHead = !sources.coordination.isError ? sources.coordination.data?.items[0] : null;
  if ((coord.count ?? 0) > 0 && coordHead) {
    items.push({
      key: `coord-${coordHead.id}`,
      to: `/quan-tri/dieu-phoi/${coordHead.id}`,
      title: coordHead.title,
      meta: `Chờ điều phối lâu nhất · ${coordHead.code} · ${coordHead.liveBids} chào giá`,
      status: 'coordination_requested',
      statusLabel: 'Cần điều phối',
      rightTop: formatWaitTime(coordHead.coordinationRequestedAt ?? coordHead.createdAt, now),
      rightBottom: `Cần giao ${date(coordHead.neededOn)}`,
    });
  }

  const lateHead = !sources.lateOrders.isError ? sources.lateOrders.data?.items[0] : null;
  if ((late.count ?? 0) > 0 && lateHead) {
    items.push({
      key: `late-${lateHead.id}`,
      to: `/quan-tri/don-hang/${lateHead.id}`,
      title: lateHead.title,
      meta: `Đơn trễ hạn lâu nhất · ${lateHead.code} · ${lateHead.partsDelivered}/${lateHead.partsTotal} phần đã giao`,
      status: 'late',
      statusLabel: 'Trễ hạn',
      accent: 'late',
      rightTop: formatOverdue(lateHead.neededOn, now) ?? 'Có phần trễ hạn',
      rightBottom: `Cần giao ${date(lateHead.neededOn)}`,
    });
  }

  const complaintHead = !sources.complaints.isError ? sources.complaints.data?.items[0] : null;
  if ((complaints.count ?? 0) > 0 && complaintHead) {
    items.push({
      key: `complaint-${complaintHead.id}`,
      to: `/quan-tri/don-hang/${complaintHead.orderId}`,
      title: complaintHead.orderTitle || complaintHead.orderCode,
      meta: `Phản ánh mở lâu nhất · ${complaintHead.orderCode} · ${complaintHead.buyerName}`,
      status: 'open',
      statusLabel: 'Đang mở',
      rightTop: formatWaitTime(complaintHead.createdAt, now),
      rightBottom: `Gửi ${date(complaintHead.createdAt)}`,
    });
  }

  const pending =
    sources.artisans.isPending ||
    sources.coordination.isPending ||
    sources.lateOrders.isPending ||
    sources.complaints.isPending;
  const allFailed =
    sources.artisans.isError &&
    sources.coordination.isError &&
    sources.lateOrders.isError &&
    sources.complaints.isError;
  const error =
    sources.artisans.error ??
    sources.coordination.error ??
    sources.lateOrders.error ??
    sources.complaints.error ??
    null;

  return { tiles, items, pending, allFailed, error };
}

/**
 * Huy hiệu điều hướng dùng chung query cache theo vai trò và tài khoản (`userId`).
 * Chỉ kích hoạt đúng các endpoint phục vụ huy hiệu của vai trò hiện tại (ví dụ thành viên không gọi
 * `status=in_production` khi mở các trang không hiển thị thẻ tổng quan).
 */
export function useWorkspaceNavBadges(user?: User | null): {
  byRoute: Record<string, NavBadgeInfo>;
} {
  const userId = user?.id;
  const role = user?.role;
  const activeArtisan = role === 'member' && user?.farm?.status === 'active';

  const notif = useNotifications(userId);
  const buyerTurn = useQuery(buyerTurnQueryOptions(userId, role === 'member'));
  const buyerLate = useQuery(buyerLateOrdersQueryOptions(userId, role === 'member'));
  const artisanWork = useQuery(artisanWorkQueryOptions(userId, activeArtisan));
  const adminArtisans = useQuery(
    adminPendingArtisansQueryOptions(userId, role === 'admin' || role === 'super_admin'),
  );
  const adminCoord = useQuery(
    adminCoordinationQueryOptions(userId, role === 'admin' || role === 'super_admin'),
  );
  const adminLate = useQuery(
    adminLateOrdersQueryOptions(userId, role === 'admin' || role === 'super_admin'),
  );
  const adminComplaints = useQuery(
    adminOpenComplaintsQueryOptions(userId, role === 'admin' || role === 'super_admin'),
  );

  return {
    byRoute: buildNavBadges(
      role,
      {
        notif,
        buyerTurn,
        buyerLate,
        artisanWork,
        adminArtisans,
        adminCoord,
        adminLate,
        adminComplaints,
      },
      activeArtisan,
    ),
  };
}

/** Dải thẻ tổng quan của khách mua, dùng chung query cache với huy hiệu điều hướng. */
export function useBuyerWorkOverview(
  user?: User | null,
  view: 'requests' | 'dashboard' = 'requests',
) {
  const userId = user?.id;
  const isMember = user?.role === 'member';
  const requestsView = isMember && view === 'requests';
  const dashboard = useQuery({
    queryKey: ['workspace', userId, '/api/my/buyer-dashboard'],
    enabled: isMember && view === 'dashboard',
    queryFn: ({ signal }) => apiFetch<BuyerDashboardData>('/api/my/buyer-dashboard', { signal }),
  });
  // Dùng chung cache với huy hiệu thanh bên để số trên dashboard và thanh bên luôn khớp nhau.
  const turn = useQuery(buyerTurnQueryOptions(userId, isMember));
  const inProduction = useQuery(buyerInProductionQueryOptions(userId, requestsView));
  const late = useQuery(buyerLateOrdersQueryOptions(userId, isMember));
  if (view === 'dashboard') {
    const turnTotal = turn.isError ? 0 : (turn.data?.total ?? 0);
    const lateTotal = late.isError ? 0 : (late.data?.total ?? 0);
    return {
      dashboard,
      turnTotal,
      lateTotal,
      tiles: dashboard.data
        ? buildBuyerDashboardTiles(dashboard.data, { turnTotal, lateTotal })
        : [],
      error: dashboard.error,
      retry: () => void dashboard.refetch(),
    };
  }
  const summary = buildBuyerOverview({ turn, inProduction, late });
  return {
    ...summary,
    dashboard,
    turnTotal: 0,
    lateTotal: 0,
    retry: () => retryFailed([turn, inProduction, late]),
  };
}

/** Dữ liệu "Việc cần làm" và 4 thẻ tóm tắt của nhà vườn, dùng chung một query `/api/my/work`. */
export function useArtisanWorkOverview(user?: User | null) {
  const userId = user?.id;
  const enabled = user?.role === 'member' && user.farm?.status === 'active';
  const query = useQuery(artisanWorkQueryOptions(userId, enabled));
  return {
    query,
    tiles: buildArtisanOverviewTiles(query),
  };
}

/** Thẻ tóm tắt và hàng chờ lâu nhất của BQL, dùng chung query cache với huy hiệu điều hướng. */
export function useAdminWorkOverview(user?: User | null) {
  const userId = user?.id;
  const enabled = user?.role === 'admin' || user?.role === 'super_admin';
  const artisans = useQuery(adminPendingArtisansQueryOptions(userId, enabled));
  const coordination = useQuery(adminCoordinationQueryOptions(userId, enabled));
  const lateOrders = useQuery(adminLateOrdersQueryOptions(userId, enabled));
  const complaints = useQuery(adminOpenComplaintsQueryOptions(userId, enabled));
  const summary = buildAdminOverview({ artisans, coordination, lateOrders, complaints });
  return {
    ...summary,
    retry: () => retryFailed([artisans, coordination, lateOrders, complaints]),
  };
}
