import { apiFetch, json } from '../../lib/api';
import type { Media } from '../../lib/types';

export const providers = {
  sepay: 'Chuyển khoản SePay (xác nhận tự động)',
  vietqr: 'VietQR',
  vnpay: 'VNPay',
  momo: 'MoMo',
  manual_bank: 'Chuyển khoản kèm biên lai',
} as const;
export const milestones: Record<string, string> = {
  deposit: 'Đặt cọc',
  balance: 'Thanh toán phần còn lại',
  full: 'Thanh toán toàn bộ',
  top_up: 'Thanh toán bổ sung',
  refund: 'Hoàn tiền',
};
export const documents: Record<string, string> = {
  pro_forma: 'Hóa đơn chiếu lệ',
  payment_receipt: 'Biên nhận thanh toán',
  vat_request: 'Bản xuất hóa đơn GTGT',
};
export const ledgerEntries: Record<string, string> = {
  hold: 'Nhận ký quỹ',
  freeze: 'Đóng băng ký quỹ',
  unfreeze: 'Gỡ đóng băng',
  release_farm: 'Chuyển thu nhập vào ví',
  commission: 'Phí nền tảng',
  refund_buyer: 'Ghi nhận hoàn tiền',
  adjustment: 'Điều chuyển ký quỹ',
  /** Bút toán `adjustment` của đơn lẻ COD. */
  cod_cash: 'Trừ tiền mặt vườn đã thu',
};
export const payoutStates: Record<string, string> = {
  requested: 'Chờ duyệt',
  approved: 'Đã duyệt',
  paid: 'Đã chuyển tiền',
  rejected: 'Đã từ chối',
};
export const payoutTone: Record<string, string> = {
  requested: 'pending',
  approved: 'confirmed',
  paid: 'completed',
  rejected: 'rejected',
};
export const transactionStates: Record<string, string> = {
  initiated: 'Chờ đối soát',
  settled: 'Đã đối soát',
  refund_pending: 'Chờ hoàn qua ngân hàng',
  refunded: 'Đã hoàn',
};
/** Yêu cầu chuyển khoản tay hiện theo biên lai, vì chưa nộp thì chưa có gì để đối soát. */
export const transactionLabel = (item: Transaction) =>
  item.status === 'initiated' && item.provider === 'manual_bank'
    ? item.receipt === 'waiting'
      ? 'Biên lai chờ đối soát'
      : item.receipt === 'rejected'
        ? 'Biên lai bị từ chối'
        : 'Chưa gửi biên lai'
    : (transactionStates[item.status] ?? item.status);
export const transactionTone = (status: string) =>
  status === 'settled' || status === 'refunded' ? 'completed' : 'pending';
export const refundChannels = {
  wholesale: 'Đơn sỉ',
  retail: 'Đơn lẻ',
  tour: 'Tham quan',
} as const;
export const refundMethods = {
  bank_transfer: 'Chuyển khoản ngân hàng',
  gateway: 'Hoàn qua cổng thanh toán',
} as const;

export interface RefundAccount {
  bankCode: string;
  accountNumber: string;
  accountHolder: string;
}
export interface MyRefund {
  id: string;
  amountVnd: string;
  channel: keyof typeof refundChannels;
  code: string;
  orderId: string | null;
  retailOrderId: string | null;
  createdAt: string;
  status: 'pending' | 'paid';
  paidAt: string | null;
  bankReference: string | null;
}
export interface MyRefunds {
  total: number;
  pendingTotal: number;
  hasAccount: boolean;
  items: MyRefund[];
}
export interface AdminRefund {
  id: string;
  amountVnd: string;
  channel: keyof typeof refundChannels;
  code: string;
  originProviders: (keyof typeof providers)[];
  createdAt: string;
  customer: { name: string; email: string; phone: string };
  account: RefundAccount | null;
  payout:
    | (Partial<RefundAccount> & { paidAt: string; bankReference: string; note: string | null })
    | null;
}

/** Hướng dẫn chuyển khoản SePay do API trả về khi tạo yêu cầu thanh toán `sepay`. */
export interface SepayTransfer {
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amountVnd: string;
  /** Nội dung chuyển khoản; chính là mã thanh toán để SePay nhận diện. */
  content: string;
  qrUrl: string;
}
export interface PaymentStatus {
  id: string;
  status: 'pending' | 'paid' | 'expired';
  /** Có khoản tiền về nhưng sai số tiền nên đang chờ tài chính đối soát. */
  reviewPending: boolean;
  receiptPending: boolean;
  paymentBlocked: boolean;
  paymentClosed: boolean;
  expiresAt: string | null;
}
export interface PaymentMethods {
  sepay: boolean;
  sandbox: boolean;
}

export interface Transaction {
  id: string;
  amountVnd: string;
  provider: keyof typeof providers;
  type: string;
  status: string;
  paymentRef: string;
  intentId: string | null;
  expiresAt: string | null;
  createdAt: string;
  /** Biên lai của yêu cầu chuyển khoản tay; chỉ có ở phần thanh toán của khách. */
  receipt?: 'waiting' | 'rejected';
  receiptRejectReason?: string | null;
}
export interface Invoice {
  id: string;
  invoiceNumber: string;
  type: string;
  amountVnd: string;
}
export interface AdminInvoice extends Invoice {
  orderId: string;
  orderCode: string;
  createdAt: string;
}
export interface Payout {
  id: string;
  amountVnd: string;
  status: string;
  createdAt: string;
  bankRefCode: string | null;
  rejectReason: string | null;
  bankSnapshot?: { bankCode: string; bankAccountNumber: string; bankAccountHolder: string };
}
/** Nơi một dòng tiền phát sinh; mọi mã đều trống với dòng rút tiền. */
export interface MoneySource {
  orderId: string | null;
  retailOrderId: string | null;
  tourBookingId?: string | null;
}
export interface WalletData {
  wallet: { pendingEscrowVnd: string; availableBalanceVnd: string; totalWithdrawnVnd: string };
  bank: { code: string; accountLast4: string; holder: string } | null;
  payouts: Payout[];
  /** Biến động số dư khả dụng, mới nhất trước; số tiền có dấu. */
  movements: (MoneySource & {
    id: string;
    kind: 'release' | 'cod_cash' | 'withdraw' | 'withdraw_rejected';
    amountVnd: string;
    balanceVnd: string;
    createdAt: string;
    code: string | null;
  })[];
  ledger: (MoneySource & {
    id: string;
    entryType: string;
    amountVnd: string;
    createdAt: string;
  })[];
}
/** Hàng chờ tài chính; mỗi số `…Total` là tổng thật, danh sách chỉ lấy tối đa 100 việc cũ nhất. */
export interface FinanceData {
  /** 100 giao dịch mới nhất; Sổ giao dịch đọc riêng `/api/admin/finance/transactions` có phân trang. */
  payments: Transaction[];
  manual: (Transaction & { proof: Media | null })[];
  manualTotal: number;
  payouts: (Payout & { farmName: string })[];
  payoutsPendingTotal: number;
  refundsPendingTotal: number;
  invoices: AdminInvoice[];
}

/** Phương thức trực tuyến đang bật (`GET /api/payments/methods`). */
export const fetchPaymentMethods = (signal?: AbortSignal) =>
  apiFetch<PaymentMethods>('/api/payments/methods', { signal });

/** Trạng thái một yêu cầu thanh toán để hỏi lại định kỳ (`GET /api/payments/:id/status`, không đổi dữ liệu). */
export const fetchPaymentStatus = (paymentId: string, signal?: AbortSignal) =>
  apiFetch<PaymentStatus>(`/api/payments/${paymentId}/status`, { signal });

/** Tạo yêu cầu thanh toán cho một mốc của đơn sỉ; kiểu kết quả do trang gọi khai báo (mã QR, liên kết cổng...). */
export const createOrderPayment = <T>(orderId: string, provider: string) =>
  apiFetch<T>(`/api/orders/${orderId}/payments`, json('POST', { provider }));

/** Mô phỏng tiền về cho một yêu cầu thanh toán (chỉ chạy khi máy chủ bật chế độ thử nghiệm). */
export const simulatePayment = (paymentId: string) =>
  apiFetch<{ id: string; duplicate: boolean; refundPending?: boolean }>(
    `/api/payments/${paymentId}/simulate`,
    json('POST'),
  );

/** Tạo lại yêu cầu thanh toán mới khi yêu cầu cũ đã hết hạn (có khóa idempotency). */
export const recreatePayment = <T>(paymentId: string) =>
  apiFetch<T>(`/api/payments/${paymentId}/recreate`, {
    ...json('POST'),
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  });

/** Khách yêu cầu bản xuất hóa đơn GTGT sau khi đơn hoàn tất. */
export const requestVatInvoice = (orderId: string) =>
  apiFetch<unknown>(`/api/orders/${orderId}/invoices/vat-request`, json('POST'));

/** Nhà vườn tạo yêu cầu rút tiền từ số dư khả dụng. */
export const requestPayout = (amountVnd: string) =>
  apiFetch<unknown>('/api/my/wallet/payouts', json('POST', { amountVnd }));

export const saveRefundAccount = (body: unknown) =>
  apiFetch<unknown>('/api/my/refund-account', json('PUT', body));
