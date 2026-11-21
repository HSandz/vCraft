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

/** Tổng hợp huy hiệu số lượng từ các endpoint sẵn có, không polling nền. */
export function useWorkspaceBadges(user?: User | null): {
  counts: WorkspaceBadges;
  byRoute: Record<string, number>;
  pending: { buyer: boolean; admin: boolean };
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
      apiFetch<Page<unknown>>('/api/admin/artisans?status=pending&pageSize=1', { signal }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });
  const adminCoord = useQuery({
    queryKey: ['overview', userId, '/api/admin/quotation-requests?coordination=1&pageSize=1'],
    queryFn: ({ signal }) =>
      apiFetch<Page<unknown>>('/api/admin/quotation-requests?coordination=1&pageSize=1', {
        signal,
      }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });
  const adminLate = useQuery({
    queryKey: ['overview', userId, '/api/orders?late=1&pageSize=1'],
    queryFn: ({ signal }) => apiFetch<Page<unknown>>('/api/orders?late=1&pageSize=1', { signal }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });
  const adminComplaints = useQuery({
    queryKey: ['overview', userId, '/api/admin/complaints?status=open&pageSize=1'],
    queryFn: ({ signal }) =>
      apiFetch<Page<unknown>>('/api/admin/complaints?status=open&pageSize=1', { signal }),
    enabled: role === 'admin',
    staleTime: 20_000,
  });

  const unread = notif.data?.unread ?? 0;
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

  const byRoute: Record<string, number> = {
    '/thong-bao': unread,
  };
  if (role === 'buyer') {
    byRoute['/yeu-cau-bao-gia'] = counts.buyerTurn;
    byRoute['/don-hang'] = counts.buyerOrdersLate;
  } else if (role === 'artisan') {
    byRoute['/quan-ly/yeu-cau-nhan-duoc'] = counts.artisanBids;
    byRoute['/quan-ly/phan-viec'] = counts.artisanAllocations + counts.artisanReallocations;
    byRoute['/quan-ly/lo'] = counts.artisanDraftBatches;
  } else if (role === 'admin') {
    byRoute['/quan-tri/duyet-nha-vuon'] = counts.adminPendingArtisans;
    byRoute['/quan-tri/dieu-phoi'] = counts.adminCoordination;
    byRoute['/quan-tri/don-hang'] = counts.adminLateOrders;
    byRoute['/quan-tri/phan-anh'] = counts.adminOpenComplaints;
  }

  const pending = {
    buyer: buyerTurn.isPending || buyerProd.isPending || buyerLate.isPending,
    admin:
      adminArtisans.isPending ||
      adminCoord.isPending ||
      adminLate.isPending ||
      adminComplaints.isPending,
  };
  const adminError =
    adminArtisans.error ?? adminCoord.error ?? adminLate.error ?? adminComplaints.error ?? null;
  const retryAdmin = () => {
    void adminArtisans.refetch();
    void adminCoord.refetch();
    void adminLate.refetch();
    void adminComplaints.refetch();
  };

  return { counts, byRoute, pending, adminError, retryAdmin };
}
