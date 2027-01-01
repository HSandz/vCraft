import { useQuery } from '@tanstack/react-query';
import { apiFetch, json } from '../../lib/api';
import type { Media } from '../../lib/types';
import { useSession } from '../auth/api';
import type { SepayTransfer } from '../payments/api';

export interface CartItem {
  variantId: string;
  batchId: string | null;
  batchCode: string | null;
  productName: string;
  productSlug: string;
  label: string;
  quantity: number;
  unit: string;
  bundleSize: number | null;
  currentPrice: string | null;
  stockQty: number;
  batchAvailable: number | null;
  batchStatus: string | null;
  maxQuantity: number;
  availabilityReason: string | null;
  expectedHarvestOn: string | null;
  saleEndsOn: string | null;
  available: boolean;
  isSampleBox: boolean;
  image: Media | null;
}
export interface Cart {
  revision: string;
  count: number;
  payableCount?: number;
  needsReview: boolean;
  deliveryOn: string;
  cutoffHint: string;
  afterCutoff: boolean;
  totalVnd: string;
  groups: {
    artisanId: string;
    farmName: string;
    farmSlug: string;
    farmAvatar?: Media | null;
    codEnabled: boolean;
    canTransact: boolean;
    unavailableReason: string | null;
    shippingFeeVnd: string;
    subtotalVnd: string;
    cutoffHint: string;
    items: CartItem[];
  }[];
}
export const RETAIL_CHECKOUT_STEPS = [
  { key: 'cart', label: 'Giỏ hàng' },
  { key: 'checkout', label: 'Giao nhận' },
  { key: 'payment', label: 'Thanh toán' },
  { key: 'done', label: 'Hoàn tất' },
] as const;
export const cartKey = ['cart'];
/** Mọi lần ghi giỏ dùng chung khóa để trang thanh toán biết giỏ còn đang lưu. */
export const cartSaveKey = ['cart-save'];
export const paymentMethods = {
  sepay: {
    label: 'Chuyển khoản QR (SePay)',
    note: 'Quét mã QR hoặc chuyển khoản theo nội dung; hệ thống tự xác nhận trong vài giây.',
  },
  vietqr: { label: 'VietQR', note: 'Quét mã bằng ứng dụng ngân hàng để chuyển khoản.' },
  vnpay: { label: 'VNPay', note: 'Trả qua cổng VNPay bằng thẻ hoặc tài khoản ngân hàng.' },
  momo: { label: 'MoMo', note: 'Trả bằng ví MoMo.' },
  cod: { label: 'Thanh toán khi nhận (COD)', note: 'Trả tiền cho người giao khi nhận hoa.' },
};
export type PaymentMethod = keyof typeof paymentMethods;
export const COD_LIMIT_VND = 2_000_000n;
export const deliverySlots = ['04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'];
export function useCart() {
  const user = useSession().data?.user;
  return useQuery({
    queryKey: [...cartKey, user?.id ?? 'guest'],
    enabled: !user || user.role === 'member',
    queryFn: ({ signal }) => apiFetch<Cart>('/api/cart', { signal }),
  });
}
export const saveCartItem = (item: {
  variantId: string;
  quantity: number;
  batchId?: string;
  add?: boolean;
}) => apiFetch<Cart>('/api/cart/items', json('PUT', item));

export const retailStates: Record<string, string> = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận',
  preparing: 'Đang chuẩn bị',
  in_transit: 'Đang giao',
  delivered: 'Chờ kiểm nhận',
  completed: 'Hoàn tất',
  disputed: 'Đang xử lý khiếu nại',
  refunded: 'Hoàn toàn bộ',
  cancelled: 'Đã hủy',
};
export interface RetailPayment {
  id: string;
  provider: 'sepay' | 'vietqr' | 'vnpay' | 'momo';
  amountVnd: string;
  paymentRef: string;
  expiresAt: string;
  transfer?: SepayTransfer;
  qrImage?: string;
  checkoutUrl?: string;
  sandbox?: boolean;
}
export interface RetailOrder {
  id: string;
  code: string;
  status: string;
  version: number;
  totalVnd: string;
  isSampleOrder: boolean;
  farmName: string;
  timeSlot: string;
  /** Mốc muộn nhất đã hẹn giao và việc đơn chưa giao đã trễ quá mốc đó 24 giờ; backend tính. */
  expectedDeliveryEnd: string;
  overdue: boolean;
  batchRevoked: boolean;
  reportedMissingAt: string | null;
  missingAcknowledgedAt: string | null;
  titles?: string[];
  thumbnail?: string | null;
}
export interface RetailDetail extends RetailOrder {
  subtotalVnd: string;
  shippingFeeVnd: string;
  items: {
    variantId: string;
    id: string;
    isSample: boolean;
    batchCode: string | null;
    batchStatus: string | null;
    batchId: string | null;
    expectedHarvestOn: string | null;
    waitForHarvest: boolean;
    unitPriceVnd: string;
    reorderOffer: {
      label: string;
      price: string;
      stockQty: number;
      unit: string;
      bundleSize: number | null;
    } | null;
    titleSnapshot: string;
    unitSnapshot: string;
    bundleSizeSnapshot: number | null;
    quantity: number;
    lineTotalVnd: string;
  }[];
  images: Media[];
  otp?: string;
  otpLocked: boolean;
  paymentMethod: PaymentMethod;
  canCancel: boolean;
  canReportFailure: boolean;
  canReportMissing: boolean;
  waitForHarvest: boolean;
  commissionBps: number;
  canConfirm: boolean;
  cancelReason: string | null;
  deliveryFailedReason: string | null;
  /** Bút toán hoàn sau hủy hoặc khiếu nại. Chỉ paidAt xác nhận đã chi. */
  refund: { amountVnd: string; createdAt: string; paidAt: string | null } | null;
  codFeeVnd: string | null;
  payment: RetailPayment | null;
  paymentBlocked: boolean;
  reviewId: string | null;
  disputeId: string | null;
  inspectionEndsAt: string | null;
  recipientName: string | null;
  deliveryAddressSnapshot: {
    recipientName: string;
    recipientPhone: string;
    address: string;
    ward: string;
    district: string;
    province?: string;
    lat?: number | null;
    lng?: number | null;
  };
}
export interface SamplePrefill {
  farmSlug: string;
  farmName: string;
  productSlug: string;
  productId: string;
  categoryId: string;
  variantId: string;
  title: string;
  unit: string;
}

/** Khách mua lập hồ sơ khiếu nại cho một đơn bán lẻ. */
export const createRetailDispute = <T>(orderId: string, body: Record<string, unknown>) =>
  apiFetch<T>(`/api/retail-orders/${orderId}/disputes`, json('POST', body));
/** Gửi khiếu nại đã đủ minh chứng. */
export const submitRetailDispute = (id: string, version: number) =>
  apiFetch(`/api/retail-disputes/${id}/submit`, json('POST', { version }));
/** Nhà vườn chấp nhận hoàn tiền hoặc gửi đối chứng. */
export const respondRetailDispute = (id: string, body: Record<string, unknown>) =>
  apiFetch(`/api/retail-disputes/${id}/respond`, json('POST', body));
/** Ban quản lý ghi quyết định hòa giải. */
export const decideRetailDispute = (id: string, body: Record<string, unknown>) =>
  apiFetch(`/api/retail-disputes/${id}/verdict`, json('POST', body));

/** Nhà vườn ghi nhận bàn giao đơn bán lẻ bằng tên người nhận và mã 4 số của khách. */
export const readRetailOrder = (orderId: string) =>
  apiFetch<RetailDetail>('/api/retail-orders/' + orderId);
export const deliverRetailOrder = (orderId: string, body: Record<string, unknown>) =>
  apiFetch(`/api/retail-orders/${orderId}/deliver`, json('POST', body));

export interface CheckoutOrderItem {
  title: string;
  quantity: number;
  unit: string;
  lineTotalVnd: string;
}
export interface CheckoutOrderSummary {
  id: string;
  code: string;
  artisanId?: string;
  farmName?: string;
  status: string;
  totalVnd: string;
  items?: CheckoutOrderItem[];
}
export interface CheckoutResult {
  orders: CheckoutOrderSummary[];
  payment: RetailPayment | null;
  skippedFarms?: string[];
}

/** Chốt giỏ hàng thành đơn lẻ theo từng nhà vườn và tạo yêu cầu thanh toán (thân gửi nguyên từ biểu mẫu). */
export const checkoutCart = (body: Record<string, unknown>) =>
  apiFetch<CheckoutResult>('/api/cart/checkout', json('POST', body));
