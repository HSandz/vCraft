import { apiFetch } from '../../lib/api';

export type Period = '7d' | '30d' | '90d' | '12m';

export interface ChannelBreakdown {
  gmvVnd: string;
  netEarningsVnd: string;
  commissionVnd: string;
}

export interface FarmAnalyticsResponse {
  period: Period;
  from: string;
  to: string;
  previous?: { from: string; to: string; gmvVnd: string };
  farm: { id: string; name: string; slug: string };
  channels: {
    wholesale: ChannelBreakdown;
    retail: ChannelBreakdown;
    tourism: ChannelBreakdown;
    total: ChannelBreakdown & { reconciled: boolean };
  };
  wallet: {
    pendingEscrowVnd: string;
    availableBalanceVnd: string;
    totalWithdrawnVnd: string;
    paidInPeriodVnd: string;
    lifetimeReleasedVnd: string;
    walletMatchesLedger: boolean;
  };
  operations: {
    bidsSubmitted: number;
    bidsChosen: number;
    winRateBps: number;
    medianResponseMinutes: number | null;
    deliveriesCount: number;
    onTimeDeliveriesCount: number;
    onTimeRateBps: number;
    ratingAverage: number;
    ratingCount: number;
    completedOrdersCount: number;
  };
  dailySeries: (ChannelBreakdown & { day: string })[];
  topProducts: {
    productId: string;
    productName: string;
    unit: string;
    unitsSold: number;
    revenueVnd: string;
  }[];
  lowStockBatches: {
    id: string;
    code: string;
    batchName: string;
    productName: string;
    actual: boolean;
    capacityQty: number;
    availableQty: number;
    unit: string;
  }[];
}

export interface AdminAnalyticsResponse {
  period: Period;
  from: string;
  to: string;
  financeRestricted: boolean;
  /** Kỳ liền trước cùng số ngày hoặc 12 tháng lịch, để so sánh; máy chủ bản cũ chưa trả trường này. */
  previous?: {
    from: string;
    to: string;
    gmvVnd: string | null;
    wholesaleOrders: number;
    retailOrders: number;
    tourBookings: number;
  };
  overview: {
    activeFarms: number;
    activeBuyers: number;
    wholesaleOrders: number;
    retailOrders: number;
    tourBookings: number;
    disputesOpened: number;
    disputesResolved: number;
    disputeResolveRateBps: number;
  };
  operations: {
    rfqFunnel: {
      sent: number;
      converted: number;
      unfulfilled: number;
      conversionRateBps: number;
      unfulfilledRateBps: number;
    };
    slaAlerts: {
      lateAllocations: number;
      openDisputesOver24h: number;
    };
    kycFunnel: {
      pending: number;
      active: number;
      rejected: number;
      suspended: number;
    };
  };
  categories: {
    categoryName: string;
    visibleProducts: number;
    retailGmvVnd: string;
  }[];
  finance: {
    channels: {
      wholesale: ChannelBreakdown;
      retail: ChannelBreakdown;
      tourism: ChannelBreakdown;
      total: ChannelBreakdown & { reconciled: boolean };
    };
    escrow: {
      pendingEscrowVnd: string;
      availableBalanceVnd: string;
      totalWithdrawnVnd: string;
      mismatchVnd: string;
    };
    dailySeries: (ChannelBreakdown & { day: string })[];
    /** Doanh số từng ngày theo kênh, đủ mọi ngày trong kỳ; máy chủ bản cũ chưa trả trường này. */
    dailyByChannel?: {
      day: string;
      wholesaleVnd: string;
      retailVnd: string;
      tourismVnd: string;
    }[];
    farmLeaderboard: {
      artisanId: string;
      farmName: string;
      slug: string;
      gmvVnd: string;
      netEarningsVnd: string;
      commissionVnd: string;
      ratingAverage: number;
      tourBookingsCount: number;
    }[];
  } | null;
}

/** Số liệu của nhà vườn đang đăng nhập (`GET /api/my/analytics`). */
export const getFarmAnalytics = (period: Period, signal?: AbortSignal) =>
  apiFetch<FarmAnalyticsResponse>(`/api/my/analytics?period=${period}`, { signal });

/** Số liệu toàn làng cho Ban quản lý; phần tài chính bị ẩn khi `financeRestricted`. */
export const getAdminAnalytics = (period: Period, signal?: AbortSignal) =>
  apiFetch<AdminAnalyticsResponse>(`/api/admin/analytics?period=${period}`, { signal });
