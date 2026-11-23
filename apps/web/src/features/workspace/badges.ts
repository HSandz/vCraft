import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import type { User } from '../auth/api';
import { useNotifications } from '../notifications/api';

interface ArtisanWorkSummary {
  awaitingBid: { total: number };
  allocations: { total: number };
  draftBatches: { total: number };
  reallocations: { total: number };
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

export interface WorkspaceBadges {
  unread: number;
  buyerTurn: number;
  buyerOrdersInProduction: number;
  buyerOrdersLate: number;
  artisanBids: number;
  artisanAllocations: number;
  artisanReallocations: number;
  artisanDraftBatches: number;
  adminPendingArtisans: number;
  adminCoordination: number;
  adminLateOrders: number;
  adminOpenComplaints: number;
}

function metricOf<T>(
  query: { isPending: boolean; isError: boolean; data: T | undefined },
  pick: (data: T) => number | undefined,
): BadgeMetric {
  if (query.isPending) return { count: null, pending: true, error: false };
  if (query.isError) return { count: null, pending: false, error: true };
  return { count: pick(query.data as T) ?? 0, pending: false, error: false };
}

/** Tổng hợp huy hiệu số lượng và trạng thái từng thẻ từ các endpoint sẵn có, không polling nền. */
export function useWorkspaceBadges(user?: User | null): {
  counts: WorkspaceBadges;
  metrics: {
    buyerTurn: BadgeMetric;
    buyerOrdersInProduction: BadgeMetric;
    buyerOrdersLate: BadgeMetric;
    adminPendingArtisans: BadgeMetric;
    adminCoordination: BadgeMetric;
    adminLateOrders: BadgeMetric;
    adminOpenComplaints: BadgeMetric;
  };
  adminHeads: {
    pendingArtisan: PendingArtisanHead | null;
    coordination: CoordinationHead | null;
    lateOrder: LateOrderHead | null;
    openComplaint: OpenComplaintHead | null;
  };
  byRoute: Record<string, NavBadgeInfo>;
  pending: { buyer: boolean; admin: boolean };
  buyerError: Error | null;
  retryBuyer: () => void;
  adminError: Error | null;
  retryAdmin: () => void;
} {
  const userId = user?.id;
  const role = user?.role;
  const activeArtisan = role === 'artisan' && user?.status === 'active';

  const notif = useNotifications(userId);

  const buyerTurn = useQuery({
    queryKey: ['overview', userId, 'buyer-turn'],
    queryFn: ({ signal }) =>
      apiFetch<Page<unknown>>('/api/quotation-requests?turn=1&pageSize=1', { signal }),
    enabled: role === 'buyer',
    staleTime: 20_000,
  });
  const buyerProd = useQuery({
    queryKey: ['overview', userId, 'buyer-prod'],
    queryFn: ({ signal }) =>
      apiFetch<Page<unknown>>('/api/orders?status=in_production&pageSize=1', { signal }),
    enabled: role === 'buyer',
    staleTime: 20_000,
  });
  const buyerLate = useQuery({
    queryKey: ['overview', userId, 'buyer-late'],
    queryFn: ({ signal }) => apiFetch<Page<unknown>>('/api/orders?late=1&pageSize=1', { signal }),
    enabled: role === 'buyer',
    staleTime: 20_000,
  });

  const artisanWork = useQuery({
    queryKey: ['overview', userId, 'work'],
    queryFn: ({ signal }) => apiFetch<ArtisanWorkSummary>('/api/my/work', { signal }),
    enabled: activeArtisan,
    staleTime: 20_000,
  });

  const adminArtisans = useQuery({
    queryKey: ['overview', userId, '/api/admin/artisans?status=pending&pageSize=1'],
    queryFn: ({ signal }) =>
      apiFetch<Page<PendingArtisanHead>>('/api/admin/artisans?status=pending&pageSize=1', {
        signal,
      }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });
  const adminCoord = useQuery({
    queryKey: ['overview', userId, '/api/admin/quotation-requests?coordination=1&pageSize=1'],
    queryFn: ({ signal }) =>
      apiFetch<Page<CoordinationHead>>('/api/admin/quotation-requests?coordination=1&pageSize=1', {
        signal,
      }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });
  const adminLate = useQuery({
    queryKey: ['overview', userId, '/api/orders?late=1&pageSize=1'],
    queryFn: ({ signal }) =>
      apiFetch<Page<LateOrderHead>>('/api/orders?late=1&pageSize=1', { signal }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });
  const adminComplaints = useQuery({
    queryKey: ['overview', userId, '/api/admin/complaints?status=open&pageSize=1'],
    queryFn: ({ signal }) =>
      apiFetch<Page<OpenComplaintHead>>('/api/admin/complaints?status=open&pageSize=1', {
        signal,
      }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });

  const unread = notif.isError ? 0 : (notif.data?.unread ?? 0);
  const counts: WorkspaceBadges = {
    unread,
    buyerTurn: buyerTurn.data?.total ?? 0,
    buyerOrdersInProduction: buyerProd.data?.total ?? 0,
    buyerOrdersLate: buyerLate.data?.total ?? 0,
    artisanBids: artisanWork.data?.awaitingBid.total ?? 0,
    artisanAllocations: artisanWork.data?.allocations.total ?? 0,
    artisanReallocations: artisanWork.data?.reallocations.total ?? 0,
    artisanDraftBatches: artisanWork.data?.draftBatches.total ?? 0,
    adminPendingArtisans: adminArtisans.data?.total ?? 0,
    adminCoordination: adminCoord.data?.total ?? 0,
    adminLateOrders: adminLate.data?.total ?? 0,
    adminOpenComplaints: adminComplaints.data?.total ?? 0,
  };

  const metrics = {
    buyerTurn: metricOf(buyerTurn, (d) => d.total),
    buyerOrdersInProduction: metricOf(buyerProd, (d) => d.total),
    buyerOrdersLate: metricOf(buyerLate, (d) => d.total),
    adminPendingArtisans: metricOf(adminArtisans, (d) => d.total),
    adminCoordination: metricOf(adminCoord, (d) => d.total),
    adminLateOrders: metricOf(adminLate, (d) => d.total),
    adminOpenComplaints: metricOf(adminComplaints, (d) => d.total),
  };

  const adminHeads = {
    pendingArtisan: adminArtisans.data?.items[0] ?? null,
    coordination: adminCoord.data?.items[0] ?? null,
    lateOrder: adminLate.data?.items[0] ?? null,
    openComplaint: adminComplaints.data?.items[0] ?? null,
  };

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

  putBadge('/thong-bao', notif.isError, unread, 'accent', `${unread} thông báo chưa đọc`);

  if (role === 'buyer') {
    putBadge(
      '/yeu-cau-bao-gia',
      buyerTurn.isError,
      counts.buyerTurn,
      'accent',
      `${counts.buyerTurn} mục cần xử lý`,
    );
    putBadge(
      '/don-hang',
      buyerLate.isError,
      counts.buyerOrdersLate,
      'danger',
      `${counts.buyerOrdersLate} đơn trễ hạn`,
    );
  } else if (role === 'artisan') {
    const workFailed = artisanWork.isError;
    const partCount = counts.artisanAllocations + counts.artisanReallocations;
    putBadge(
      '/quan-ly/yeu-cau-nhan-duoc',
      workFailed,
      counts.artisanBids,
      'accent',
      `${counts.artisanBids} mục cần xử lý`,
    );
    putBadge('/quan-ly/phan-viec', workFailed, partCount, 'accent', `${partCount} mục cần xử lý`);
    putBadge(
      '/quan-ly/lo',
      workFailed,
      counts.artisanDraftBatches,
      'accent',
      `${counts.artisanDraftBatches} mục cần xử lý`,
    );
  } else if (role === 'admin') {
    putBadge(
      '/quan-tri/duyet-nha-vuon',
      adminArtisans.isError,
      counts.adminPendingArtisans,
      'accent',
      `${counts.adminPendingArtisans} mục cần xử lý`,
    );
    putBadge(
      '/quan-tri/dieu-phoi',
      adminCoord.isError,
      counts.adminCoordination,
      'accent',
      `${counts.adminCoordination} mục cần xử lý`,
    );
    putBadge(
      '/quan-tri/don-hang',
      adminLate.isError,
      counts.adminLateOrders,
      'danger',
      `${counts.adminLateOrders} đơn trễ hạn`,
    );
    putBadge(
      '/quan-tri/phan-anh',
      adminComplaints.isError,
      counts.adminOpenComplaints,
      'accent',
      `${counts.adminOpenComplaints} mục cần xử lý`,
    );
  }

  const pending = {
    buyer: buyerTurn.isPending || buyerProd.isPending || buyerLate.isPending,
    admin:
      adminArtisans.isPending ||
      adminCoord.isPending ||
      adminLate.isPending ||
      adminComplaints.isPending,
  };
  const buyerError = buyerTurn.error ?? buyerProd.error ?? buyerLate.error ?? null;
  const retryBuyer = () => {
    void buyerTurn.refetch();
    void buyerProd.refetch();
    void buyerLate.refetch();
  };
  const adminError =
    adminArtisans.error ?? adminCoord.error ?? adminLate.error ?? adminComplaints.error ?? null;
  const retryAdmin = () => {
    void adminArtisans.refetch();
    void adminCoord.refetch();
    void adminLate.refetch();
    void adminComplaints.refetch();
  };

  return {
    counts,
    metrics,
    adminHeads,
    byRoute,
    pending,
    buyerError,
    retryBuyer,
    adminError,
    retryAdmin,
  };
}
