import { apiFetch, json } from '../../lib/api';
import type { Media } from '../../lib/types';
import type { SepayTransfer } from '../payments/api';

export type TourType = 'photo_pass' | 'self_cut' | 'workshop' | 'group_tour';

export const TOUR_TYPE_LABELS: Record<TourType, string> = {
  photo_pass: 'Vé chụp ảnh vườn hoa',
  self_cut: 'Tự tay cắt hoa',
  workshop: 'Workshop bó & cắm hoa',
  group_tour: 'Tham quan theo đoàn',
};

export const TOUR_BOOKING_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận · Có mã QR',
  checked_in: 'Đã soát vé tại vườn',
  completed: 'Đã hoàn tất',
  cancelled: 'Đã hủy',
  no_show: 'Không đến tham quan',
};

/** Nhãn trạng thái vé; đang bị báo thì nói rõ đang chờ xử lý thay cho "đã xác nhận". */
export const tourBookingLabel = (booking: {
  status: string;
  visitEnded?: boolean;
  holdExpired?: boolean;
  reportedAt?: string | null;
  reportResolution?: string | null;
}) =>
  booking.reportedAt && !booking.reportResolution
    ? 'Chờ Ban quản lý xử lý'
    : booking.holdExpired
      ? 'Hết hạn giữ chỗ'
      : booking.status === 'confirmed' && booking.visitEnded
        ? 'Đã hết giờ vào vườn'
        : (TOUR_BOOKING_STATUS_LABELS[booking.status] ?? booking.status);

export interface TourExperienceSummary {
  id: string;
  slug: string;
  title: string;
  type: TourType;
  durationMinutes?: number;
  pricePerGuestVnd: string;
}

export interface TourSlot {
  id: string;
  experienceId: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  maxGuests: number;
  bookedGuests: number;
  spotsLeft: number;
  priceOverrideVnd: string | null;
  effectivePriceVnd?: string;
  status: 'open' | 'closed';
  version: number;
}

export type TourReportResolution = 'refund' | 'release';

/** Khung giờ ở trang của vườn, kèm thao tác được phép do API tính. */
export interface ManagedTourSlot extends TourSlot {
  canStop: boolean;
  canReopen: boolean;
  canCancel: boolean;
  activeBookings: number;
  paidBookings: number;
  refundTotalVnd: string;
}

export interface AdminTourReport {
  id: string;
  code: string;
  status: string;
  guests: number;
  totalVnd: string;
  reportedAt: string;
  reportReason: string;
  reportResolution: TourReportResolution | null;
  reportResolvedAt: string | null;
  reportNote: string | null;
  canResolve: boolean;
  experienceTitle: string;
  farmName: string;
  buyerName: string;
  visitDate: string;
  startTime: string;
  endTime: string;
}

export interface TourExperienceDetail extends TourExperienceSummary {
  artisanId: string;
  farmId: string;
  farmSlug: string;
  farmName: string;
  farmAddress: string;
  description: string;
  durationMinutes: number;
  groupDiscountMinGuests: number | null;
  groupDiscountBps: number;
  freeCancelHours: number;
  status: 'active' | 'paused';
  version: number;
  photos: Media[];
  slots: TourSlot[];
  rating: number | null;
  reviewCount: number;
  reviews: {
    id: string;
    buyerName: string;
    rating: number;
    comment: string | null;
    vendorReply: string | null;
    visitDate: string;
  }[];
}

export interface TourSlotSummary {
  id: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  maxGuests: number;
  bookedGuests: number;
  spotsLeft: number;
  effectivePriceVnd: string;
}

export interface PublicTourExperience {
  id: string;
  slug: string;
  title: string;
  type: TourType;
  description: string;
  durationMinutes: number;
  pricePerGuestVnd: string;
  groupDiscountMinGuests: number | null;
  groupDiscountBps: number;
  freeCancelHours: number;
  farmName: string;
  farmSlug: string;
  farmAddress: string;
  upcomingSlots: number;
  rating: number | null;
  reviewCount: number;
  photos: Media[];
  nextSlot: TourSlotSummary | null;
  slots: TourSlotSummary[];
}

export const listTourExperiences = (signal?: AbortSignal) =>
  apiFetch<{ items: PublicTourExperience[] }>('/api/tour-experiences', { signal });

export const getTourExperience = (id: string, signal?: AbortSignal) =>
  apiFetch<TourExperienceDetail>(`/api/tour-experiences/${encodeURIComponent(id)}`, { signal });

export interface TourBookingSummary {
  refreshAfterMs?: number | null;
  visitEnded?: boolean;
  holdExpired?: boolean;
  paymentExpiresAt?: string;
  id: string;
  code: string;
  experienceId: string;
  slotId: string;
  artisanId: string;
  guests: number;
  unitPriceVnd: string;
  discountVnd: string;
  totalVnd: string;
  status: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  experienceTitle: string;
  experienceType: TourType;
  farmName: string;
  farmSlug: string;
  photo?: Media | null;
  createdAt: string;
  reportedAt?: string | null;
  reportResolution?: TourReportResolution | null;
}

export interface TourBookingDetail extends TourBookingSummary {
  durationMinutes: number;
  freeCancelHours: number;
  farmAddress: string;
  buyerName: string;
  paymentExpiresAt: string;
  checkedInAt: string | null;
  completedAt: string | null;
  cancelReason: string | null;
  version: number;
  gatePassUrl: string;
  canReport: boolean;
  /** Hạn cuối để báo vườn không đón. */
  reportDeadline: string;
  reportReason: string | null;
  reportNote: string | null;
  gateCode: string | null;
  qrImage: string | null;
  reviewId: string | null;
  canCancel: boolean;
  payment: {
    id: string;
    provider: 'sepay' | 'vietqr' | 'vnpay' | 'momo';
    amountVnd: string;
    paymentRef: string;
    expiresAt: string;
    transfer?: SepayTransfer;
    qrImage?: string;
    checkoutUrl?: string;
    sandbox?: boolean;
  } | null;
}

export interface FarmTourManageData {
  experiences: (TourExperienceSummary & {
    description: string;
    durationMinutes: number;
    groupDiscountMinGuests: number | null;
    groupDiscountBps: number;
    freeCancelHours: number;
    status: 'active' | 'paused';
    version: number;
    photos: Media[];
    slots: ManagedTourSlot[];
  })[];
  bookings: {
    id: string;
    refreshAfterMs?: number | null;
    slotId?: string;
    visitEnded?: boolean;
    holdExpired?: boolean;
    paymentExpiresAt?: string;
    code: string;
    status: string;
    guests: number;
    totalVnd: string;
    experienceTitle: string;
    buyerName: string;
    visitDate: string;
    startTime: string;
    endTime: string;
    checkedInAt: string | null;
    reportedAt: string | null;
    reportReason: string | null;
    reportResolution: TourReportResolution | null;
    reportNote: string | null;
    version: number;
  }[];
}

/** Nhà vườn soát vé: `ticket` là chuỗi `mã vé.mã vào vườn` dưới QR của khách. */
export const checkInBooking = (ticket: string) => {
  const [code, proof] = ticket.trim().toUpperCase().split('.');
  return apiFetch(
    `/api/tour-bookings/${encodeURIComponent(code!)}/check-in`,
    json('POST', { proof }),
  );
};
/** Tạo trải nghiệm mới của nhà vườn (ảnh tải riêng bằng `uploadEvidence`). */
export const createTourExperience = (body: Record<string, unknown>) =>
  apiFetch<{ id: string }>('/api/my/tour-experiences', json('POST', body));
/** Thêm khung giờ đón khách cho một trải nghiệm. */
export const addTourSlot = (experienceId: string, body: Record<string, unknown>) =>
  apiFetch(`/api/my/tour-experiences/${experienceId}/slots`, json('POST', body));

/** Đặt chỗ một khung giờ; thanh toán qua `paymentMethod`. Trả mã vé để mở trang vé. */
export const bookTourSlot = (
  slotId: string,
  body: { guests: number; paymentMethod: string; expectedTotalVnd: string },
) =>
  apiFetch<{ booking: { code: string } }>(`/api/tour-slots/${slotId}/bookings`, json('POST', body));
