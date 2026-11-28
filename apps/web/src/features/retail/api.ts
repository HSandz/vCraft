import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import type { Media } from '../../lib/types';
import { useSession } from '../auth/api';
import { json } from '../workspace/forms';

export interface CartItem {
  variantId: string;
  batchId: string | null;
  productName: string;
  productSlug: string;
  label: string;
  quantity: number;
  unit: string;
  currentPrice: string | null;
  stockQty: number;
  batchAvailable: number | null;
  available: boolean;
  isSampleBox: boolean;
}
export interface Cart {
  count: number;
  totalVnd: string;
  groups: {
    artisanId: string;
    farmName: string;
    farmSlug: string;
    codEnabled: boolean;
    shippingFeeVnd: string;
    subtotalVnd: string;
    cutoffHint: string;
    items: CartItem[];
  }[];
}
export const cartKey = ['cart'];
export function useCart() {
  const user = useSession().data?.user;
  return useQuery({
    queryKey: [...cartKey, user?.id ?? 'guest'],
    enabled: !user || user.role === 'buyer',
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
  refunded: 'Đã hoàn tiền',
  cancelled: 'Đã hủy',
};
export interface RetailPayment {
  id: string;
  provider: 'vietqr' | 'vnpay' | 'momo';
  amountVnd: string;
  paymentRef: string;
  expiresAt: string;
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
}
export interface RetailDetail extends RetailOrder {
  items: {
    variantId: string;
    titleSnapshot: string;
    unitSnapshot: string;
    quantity: number;
    lineTotalVnd: string;
  }[];
  images: Media[];
  otp?: string;
  payment: RetailPayment | null;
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
