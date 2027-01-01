import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query';
import type { IconName } from '../../components/icons';
import { apiFetch } from '../../lib/api';
import { paymentRefresh } from '../../lib/deadline';
import { detailFromList } from '../../lib/list-navigation';
import { date, vnDay } from '../../lib/format';
import type { Page } from '../../lib/types';
import type { User } from '../auth/api';
import { useNotifications, type NotificationPage } from '../notifications/api';
import { buildBuyerDashboardTiles, type BuyerDashboardData } from './buyer-work';
import { formatOverdue, formatWaitTime } from './wait-time';

import type { Media, Visit } from '../../lib/types';

export interface FarmOperation {
  id: string;
  kind: 'retail' | 'shipment' | 'wholesale' | 'tour';
  orderId?: string;
  code: string;
  title: string;
  action:
    | 'deposit'
    | 'balance'
    | 'revoked'
    | 'external'
    | 'ready'
    | 'dispatch'
    | 'handoff'
    | 'check_in'
    | 'prepare'
    | 'missing'
    | 'harvest'
    | 'scheduled'
    | 'replacement_expired'
    | 'coordinate';
  state: 'action' | 'waiting' | 'moving' | 'issue';
  dueAt: string;
  dueKind?: 'replacement' | 'commitment' | 'scheduled';
  late: boolean;
}

export interface ArtisanWork {
  operations?: FarmOperation[];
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
      status: 'pending' | 'in_production' | 'packed' | 'in_transit';
      unitTotals?: { unit: string; quantity: number }[];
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

export type AdminWorkGroupKey =
  | 'pendingArtisans'
  | 'changeRequests'
  | 'coordination'
  | 'lateOrders'
  | 'disputes'
  | 'settlements'
  | 'retailDisputes'
  | 'retailSettlements'
  | 'tourReports'
  | 'complaints'
  | 'receipts'
  | 'refunds'
  | 'payouts';

export interface AdminWorkItem {
  id: string;
  title: string;
  subtitle: string | null;
  at: string;
  dueOn: string | null;
}

/** `GET /api/admin/work`: chỉ có các nhóm việc vai trò hiện tại được xử lý. */
export type AdminWork = Partial<
  Record<AdminWorkGroupKey, { total: number; items: AdminWorkItem[] }>
>;

interface AdminWorkGroupDefinition {
  key: AdminWorkGroupKey;
  label: string;
  /** Trang nhận huy hiệu của nhóm. */
  route: string;
  all: string;
  to: (id: string) => string;
}

const listItem = (route: string) => (id: string) => `${route}/${id}`;

/** Thứ tự hiển thị: đơn trễ hạn và việc khách đang chờ đứng trước. */
const ADMIN_WORK_GROUPS: AdminWorkGroupDefinition[] = [
  {
    key: 'lateOrders',
    label: 'Đơn trễ hạn',
    route: '/quan-tri/don-hang',
    all: '/quan-tri/don-hang?tre-han=1',
    to: listItem('/quan-tri/don-hang'),
  },
  {
    key: 'complaints',
    label: 'Phản ánh của khách',
    route: '/quan-tri/phan-anh-khach',
    all: '/quan-tri/phan-anh-khach',
    // `id` của nhóm này là mã đơn chứa phản ánh.
    to: listItem('/quan-tri/don-hang'),
  },
  {
    key: 'disputes',
    label: 'Khiếu nại đơn sỉ',
    route: '/quan-tri/phan-anh',
    all: '/quan-tri/phan-anh',
    to: listItem('/quan-tri/phan-anh'),
  },
  {
    key: 'retailDisputes',
    label: 'Khiếu nại bán lẻ',
    route: '/khieu-nai/ban-le',
    all: '/khieu-nai/ban-le',
    to: listItem('/khieu-nai/ban-le'),
  },
  {
    key: 'tourReports',
    label: 'Vé tham quan bị báo',
    route: '/quan-tri/ve-tham-quan',
    all: '/quan-tri/ve-tham-quan',
    to: () => '/quan-tri/ve-tham-quan',
  },
  {
    key: 'coordination',
    label: 'Cần điều phối',
    route: '/quan-tri/dieu-phoi',
    all: '/quan-tri/dieu-phoi',
    to: listItem('/quan-tri/dieu-phoi'),
  },
  {
    key: 'pendingArtisans',
    label: 'Hồ sơ chờ duyệt',
    route: '/quan-tri/duyet-nha-vuon',
    all: '/quan-tri/duyet-nha-vuon?trang-thai=pending',
    to: (id) => detailFromList('/quan-tri/duyet-nha-vuon', id, '?trang-thai=pending'),
  },
  {
    key: 'changeRequests',
    label: 'Đề nghị sửa hồ sơ vườn',
    route: '/quan-tri/duyet-nha-vuon',
    all: '/quan-tri/duyet-nha-vuon?muc=de-nghi',
    to: (id) => `/quan-tri/duyet-nha-vuon?muc=de-nghi&de-nghi=${encodeURIComponent(id)}`,
  },
  {
    key: 'receipts',
    label: 'Biên lai chờ đối soát',
    route: '/quan-tri/tai-chinh',
    all: '/quan-tri/tai-chinh?muc=bien-lai',
    to: (id) => `/quan-tri/tai-chinh?muc=bien-lai&bien-lai=${encodeURIComponent(id)}`,
  },
  {
    key: 'refunds',
    label: 'Khoản chờ hoàn cho khách',
    route: '/quan-tri/tai-chinh',
    all: '/quan-tri/tai-chinh?muc=hoan-tien',
    to: () => '/quan-tri/tai-chinh?muc=hoan-tien',
  },
  {
    key: 'payouts',
    label: 'Yêu cầu rút tiền',
    route: '/quan-tri/tai-chinh',
    all: '/quan-tri/tai-chinh?muc=rut-tien',
    to: () => '/quan-tri/tai-chinh?muc=rut-tien',
  },
  {
    key: 'settlements',
    label: 'Quyết toán khiếu nại đơn sỉ',
    route: '/quan-tri/phan-anh',
    all: '/quan-tri/phan-anh',
    to: listItem('/quan-tri/phan-anh'),
  },
  {
    key: 'retailSettlements',
    label: 'Quyết toán khiếu nại bán lẻ',
    route: '/khieu-nai/ban-le',
    all: '/khieu-nai/ban-le',
    to: listItem('/khieu-nai/ban-le'),
  },
];

export interface AdminWorkRow {
  key: string;
  to: string;
  title: string;
  meta?: string;
  late: boolean;
  /** Hạn theo ngày Việt Nam (YYYY-MM-DD), nếu mục có hạn. */
  dueDay?: string;
  rightTop: string;
  rightBottom: string;
}

export interface AdminWorkGroupView {
  key: AdminWorkGroupKey;
  label: string;
  total: number;
  all: string;
  items: AdminWorkRow[];
}

/** Các nhóm việc đang có, mỗi nhóm tối đa 5 mục; nhóm có việc trễ hạn đứng trước. */
export function buildAdminWorkGroups(work: AdminWork, now = new Date()): AdminWorkGroupView[] {
  const groups = ADMIN_WORK_GROUPS.flatMap(({ key, label, all, to }) => {
    const group = work[key];
    if (!group || group.total <= 0) return [];
    const items: AdminWorkRow[] = group.items.slice(0, 5).map((item) => {
      // `dueOn` có thể là ngày (YYYY-MM-DD) hoặc thời điểm: quy về ngày theo giờ Việt Nam.
      const dueDay = item.dueOn && (item.dueOn.length > 10 ? vnDay(item.dueOn) : item.dueOn);
      const overdue = formatOverdue(dueDay, now);
      return {
        key: `${key}-${item.id}`,
        to: to(item.id),
        title: item.title,
        meta: item.subtitle ?? undefined,
        late: key === 'lateOrders' || Boolean(overdue),
        dueDay: dueDay || undefined,
        rightTop: overdue ?? formatWaitTime(item.at, now),
        rightBottom: dueDay ? `Hạn ${date(dueDay)}` : `Từ ${date(item.at)}`,
      };
    });
    items.sort((a, b) => Number(b.late) - Number(a.late));
    return [{ key, label, total: group.total, all, items }];
  });
  const hasLate = (group: AdminWorkGroupView) => Number(group.items.some((item) => item.late));
  return groups.sort((a, b) => hasLate(b) - hasLate(a));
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

export function adminWorkQueryOptions(userId?: string, enabled = true) {
  return queryOptions({
    queryKey: ['overview', userId, '/api/admin/work'] as const,
    queryFn: ({ signal }) => apiFetch<AdminWork>('/api/admin/work', { signal }),
    enabled: Boolean(userId) && enabled,
    staleTime: OVERVIEW_STALE_TIME,
  });
}

/** Vai trò Ban quản lý: xem được tổng quan và `/api/admin/work`. */
export const isBoardRole = (role: User['role'] | undefined): boolean =>
  role !== undefined && role !== 'member' && role !== 'shipper';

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
    adminWork?: Pick<QuerySlice<AdminWork>, 'isError' | 'data'>;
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
    for (const [kind, to] of [
      ['retail', '/quan-ly/don-ban-le'],
      ['shipment', '/giao-hang'],
      ['tour', '/quan-ly/tham-quan'],
    ] as const) {
      const count =
        work?.operations?.filter((job) => job.kind === kind && job.state !== 'waiting').length ?? 0;
      putBadge(to, failed, count, 'accent', `${count} mục cần xử lý`);
    }
    putBadge('/quan-ly/yeu-cau-nhan-duoc', failed, bids, 'accent', `${bids} mục cần xử lý`);
    putBadge('/quan-ly/phan-viec', failed, parts, 'accent', `${parts} mục cần xử lý`);
    putBadge('/quan-ly/lo', failed, drafts, 'accent', `${drafts} mục cần xử lý`);
  }
  const work = isBoardRole(role) && !sources.adminWork?.isError ? sources.adminWork?.data : null;
  if (work) {
    const totals = new Map<string, number>();
    for (const { key, route } of ADMIN_WORK_GROUPS)
      totals.set(route, (totals.get(route) ?? 0) + (work[key]?.total ?? 0));
    for (const [route, count] of totals) {
      const late = route === '/quan-tri/don-hang';
      putBadge(
        route,
        false,
        count,
        late ? 'danger' : 'accent',
        late ? `${count} đơn trễ hạn` : `${count} mục cần xử lý`,
      );
    }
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
      count:
        !isError && data
          ? data.allocations.total +
            (data.operations?.filter((job) => job.state !== 'waiting' && job.kind !== 'tour')
              .length ?? 0)
          : null,
      error: isError,
      to: '/quan-ly?viec=giao#artisan-todo',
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
  const adminWork = useQuery(adminWorkQueryOptions(userId, isBoardRole(role)));

  return {
    byRoute: buildNavBadges(
      role,
      {
        notif,
        buyerTurn,
        buyerLate,
        artisanWork,
        adminWork,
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
  const dashboard = useQuery<BuyerDashboardData>({
    queryKey: ['workspace', userId, '/api/my/buyer-dashboard'],
    enabled: isMember && view === 'dashboard',
    refetchInterval: ({ state: { data } }) =>
      data
        ? paymentRefresh(
            data.serverNow,
            [...data.deposits, ...(data.payments ?? [])].map((p) => p.dueAt),
            !!data.receipts?.length,
          )
        : false,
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
      error: dashboard.error ?? turn.error ?? late.error,
      retry: () => void Promise.all([dashboard.refetch(), turn.refetch(), late.refetch()]),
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

/** Việc cần xử lý của Ban quản lý, dùng chung query cache với huy hiệu điều hướng. */
export function useAdminWorkOverview(user?: User | null) {
  return useQuery(adminWorkQueryOptions(user?.id, isBoardRole(user?.role)));
}
