import { ApiError } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { twoFactorPath } from '../auth/api';
import { providers, type AdminRefund } from './api';
import { vnd } from './commercial';

export type FactorGateState = 'loading' | 'error' | 'setup' | 'verify' | 'ready';

/** Trạng thái yêu cầu xác thực hai bước khớp với `GET /api/auth/2fa` và `TwoFactorService.requireStepUp`. */
export function resolveFactorGate(
  status: { enabled: boolean; verified: boolean } | undefined,
  isError: boolean,
): FactorGateState {
  if (isError) return 'error';
  if (!status) return 'loading';
  if (!status.enabled) return 'setup';
  if (!status.verified) return 'verify';
  return 'ready';
}

/** Khớp đúng query key của `useFactorStatus()` (`['workspace', userId, '/api/auth/2fa']`). */
export function isFactorStatusQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[0] === 'workspace' && queryKey[2] === twoFactorPath;
}

/** Kiểm tra lỗi từ chối vì phiên xác thực hai bước (10 phút) đã hết hạn hoặc chưa xác thực. */
export function isTwoFactorRequiredError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 403 &&
    error.details.code === 'TWO_FACTOR_REQUIRED'
  );
}

/** Thu hồi cờ `verified` trong cache khi máy chủ trả `403 TWO_FACTOR_REQUIRED`, tránh kẹt ở `ready`. */
export function revokeCachedFactorStatus<T extends { enabled: boolean; verified: boolean }>(
  status: T | undefined,
): T | undefined {
  if (!status) return status;
  return status.verified ? { ...status, verified: false } : status;
}

export type RefundMethodOption = 'bank_transfer' | 'gateway';

const GATEWAY_PROVIDERS = new Set<string>(['vnpay', 'momo']);

export interface RefundPlan {
  methods: RefundMethodOption[];
  gatewayLabels: string[];
  /** Chỉ thật sự cần khách khai tài khoản khi không có đường hoàn qua cổng và chưa có tài khoản. */
  needsBankAccount: boolean;
  /** Có thể mở hộp ghi nhận đã hoàn ngay lúc này (đủ kênh hoàn và đã xác thực phiên 2FA). */
  canCompleteNow: boolean;
  /** Đã có kênh hoàn hợp lệ nhưng còn thiếu thiết lập hoặc xác thực phiên 2FA. */
  needsFactor: boolean;
  /** Kiểm tra `GET /api/auth/2fa` bị lỗi; hiện trạng thái lỗi và nút thử lại thay vì ẩn nút. */
  needsFactorRetry: boolean;
  /** Tóm tắt kênh hoàn hiển thị ngay tại dòng. */
  channelSummary: string;
  /** Giải thích điều kiện hiện tại và bước tiếp theo ngay tại dòng. */
  conditionNote: string;
}

export const refundAccountLine = (account: {
  bankCode: string;
  accountNumber: string;
  accountHolder: string;
}) => `${account.bankCode} ${account.accountNumber}, ${account.accountHolder}`;

/**
 * Xác định kênh hoàn hợp lệ và điều kiện ghi nhận cho một khoản chờ hoàn, bám sát
 * `RefundsService.complete` ở backend:
 * - Chuyển khoản ngân hàng cần khách đã khai tài khoản nhận hoàn.
 * - Hoàn qua cổng khả dụng khi giao dịch gốc qua VNPay hoặc MoMo (không cần khách khai tài khoản).
 * - Ghi nhận đã hoàn luôn yêu cầu phiên đã xác thực 2FA.
 */
export function evaluateRefund(
  item: Pick<AdminRefund, 'account' | 'originProviders' | 'payout'>,
  factor: FactorGateState,
): RefundPlan {
  const gatewayLabels = item.originProviders
    .filter((provider) => GATEWAY_PROVIDERS.has(provider))
    .map((provider) => providers[provider] ?? provider);
  const hasGateway = gatewayLabels.length > 0;
  const hasAccount = Boolean(item.account);
  const methods: RefundMethodOption[] = [
    ...(hasAccount ? (['bank_transfer'] as const) : []),
    ...(hasGateway ? (['gateway'] as const) : []),
  ];
  const needsBankAccount = !hasAccount && !hasGateway;
  const gatewayText = gatewayLabels.join(', ');

  if (item.payout) {
    return {
      methods: [],
      gatewayLabels,
      needsBankAccount: false,
      canCompleteNow: false,
      needsFactor: false,
      needsFactorRetry: false,
      channelSummary: item.payout.accountNumber
        ? refundAccountLine({
            bankCode: item.payout.bankCode!,
            accountNumber: item.payout.accountNumber,
            accountHolder: item.payout.accountHolder!,
          })
        : hasGateway
          ? `Hoàn qua cổng ${gatewayText}`
          : 'Hoàn qua cổng thanh toán',
      conditionNote: '',
    };
  }

  const channelSummary = hasAccount
    ? hasGateway
      ? `${refundAccountLine(item.account!)} · hoặc qua cổng ${gatewayText}`
      : refundAccountLine(item.account!)
    : hasGateway
      ? `Hoàn qua cổng ${gatewayText} (không bắt buộc tài khoản ngân hàng)`
      : 'Cần chuyển khoản · Khách chưa khai tài khoản';

  if (needsBankAccount) {
    return {
      methods,
      gatewayLabels,
      needsBankAccount: true,
      canCompleteNow: false,
      needsFactor: false,
      needsFactorRetry: false,
      channelSummary,
      conditionNote:
        'Chưa thể ghi nhận vì kênh gốc không hoàn qua cổng. Hãy nhắc khách khai tài khoản nhận hoàn.',
    };
  }

  const channelPhrase =
    hasAccount && hasGateway
      ? 'chuyển khoản hoặc hoàn qua cổng'
      : hasGateway
        ? `hoàn qua cổng ${gatewayText}`
        : 'chuyển khoản ngân hàng';

  if (factor === 'setup') {
    return {
      methods,
      gatewayLabels,
      needsBankAccount: false,
      canCompleteNow: false,
      needsFactor: true,
      needsFactorRetry: false,
      channelSummary,
      conditionNote: `Có thể ${channelPhrase}; cần thiết lập 2FA trước khi ghi nhận đã hoàn.`,
    };
  }
  if (factor === 'verify') {
    return {
      methods,
      gatewayLabels,
      needsBankAccount: false,
      canCompleteNow: false,
      needsFactor: true,
      needsFactorRetry: false,
      channelSummary,
      conditionNote: `Có thể ${channelPhrase}; cần xác thực phiên 2FA trước khi ghi nhận đã hoàn.`,
    };
  }
  if (factor === 'loading') {
    return {
      methods,
      gatewayLabels,
      needsBankAccount: false,
      canCompleteNow: false,
      needsFactor: false,
      needsFactorRetry: false,
      channelSummary,
      conditionNote: 'Đang kiểm tra trạng thái xác thực hai bước…',
    };
  }
  if (factor === 'error') {
    return {
      methods,
      gatewayLabels,
      needsBankAccount: false,
      canCompleteNow: false,
      needsFactor: false,
      needsFactorRetry: true,
      channelSummary,
      conditionNote: 'Không kiểm tra được trạng thái 2FA. Hãy kiểm tra lại để tiếp tục.',
    };
  }

  return {
    methods,
    gatewayLabels,
    needsBankAccount: false,
    canCompleteNow: true,
    needsFactor: false,
    needsFactorRetry: false,
    channelSummary,
    conditionNote: `Sẵn sàng ghi nhận (${channelPhrase}).`,
  };
}

/** Câu xác nhận cuối cho ghi nhận hoàn tiền: luôn gắn đủ người nhận, số tiền và kênh hoàn đã chọn. */
export function refundConfirmMessage(
  item: Pick<AdminRefund, 'amountVnd' | 'customer' | 'account' | 'originProviders'>,
  method: RefundMethodOption,
): string {
  const amount = vnd(item.amountVnd);
  if (method === 'gateway') {
    const gateways = item.originProviders
      .filter((provider) => GATEWAY_PROVIDERS.has(provider))
      .map((provider) => providers[provider] ?? provider)
      .join(', ');
    const channel = gateways ? `cổng thanh toán ${gateways}` : 'cổng thanh toán';
    return `Chỉ ghi sau khi ${amount} đã hoàn cho ${item.customer.name} qua ${channel}. Khách được báo ngay và bản ghi không sửa hay xóa được.`;
  }
  const dest = item.account ? ` (${refundAccountLine(item.account)})` : '';
  return `Chỉ ghi sau khi ${amount} đã chuyển khoản cho ${item.customer.name}${dest}. Khách được báo ngay và bản ghi không sửa hay xóa được.`;
}

/** Tách "HH:mm dd/mm/yyyy" thành cụm ngày liền khối và dòng giờ riêng để không vỡ năm ở khổ giữa. */
export function splitDateTime(value: string | null | undefined): {
  day: string;
  time: string | null;
} {
  const formatted = dateTime(value);
  const match = /^(\d{2}:\d{2})\s+(\d{2}\/\d{2}\/\d{4})$/.exec(formatted);
  if (!match) return { day: formatted, time: null };
  return { day: match[2]!, time: match[1]! };
}

const MAX_INLINE_REF = 20;

/**
 * Rút gọn hiển thị cho mã tham chiếu quá dài (> 20 ký tự) nhưng vẫn bảo toàn phần tiền tố và 6 ký tự
 * nhận diện cuối; người dùng có thể mở xem đủ hoặc sao chép toàn bộ mã bất cứ lúc nào.
 */
export function formatPaymentRef(code: string): { short: string; truncated: boolean } {
  if (code.length <= MAX_INLINE_REF) return { short: code, truncated: false };
  const head = code.slice(0, 11).replace(/-+$/, '');
  const tail = code.slice(-6);
  return { short: `${head}…${tail}`, truncated: true };
}

/**
 * Nhãn yêu cầu 2FA khớp đúng bước xử lý rút tiền (OPS-06):
 * khoản `requested` chờ duyệt; khoản `approved` chờ ghi nhận đã chuyển tiền.
 */
export function payoutFactorCopy(
  status: string,
  gate: 'setup' | 'verify',
): { button: string; action: string } {
  if (status === 'approved') {
    return {
      button:
        gate === 'setup'
          ? 'Thiết lập 2FA để ghi nhận chuyển tiền'
          : 'Xác thực 2FA để ghi nhận chuyển tiền',
      action: 'ghi nhận đã chuyển tiền',
    };
  }
  return {
    button: gate === 'setup' ? 'Thiết lập 2FA để duyệt' : 'Xác thực 2FA để duyệt',
    action: 'duyệt yêu cầu rút tiền',
  };
}

/** Trích kỳ tháng/năm từ số chứng từ khi có mẫu hợp lệ (vd: VAT-202612-001 -> 12/2026); không tự bịa ngày. */
export function invoicePeriodHint(invoiceNumber: string): string | null {
  const fullDate = /(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/.exec(invoiceNumber);
  if (fullDate) return `${fullDate[3]}/${fullDate[2]}/${fullDate[1]}`;
  const ym = /(20\d{2})[-/]?(0[1-9]|1[0-2])(?![0-9])/.exec(invoiceNumber);
  if (ym) return `Tháng ${ym[2]}/${ym[1]}`;
  return null;
}

/** Lọc danh sách hóa đơn GTGT theo số chứng từ, mã đơn hoặc số tiền (OPS-06). */
export function filterAdminInvoices<
  T extends {
    invoiceNumber: string;
    amountVnd: string;
    orderId?: string | null;
    orderCode?: string | null;
  },
>(invoices: readonly T[], rawQuery: string): T[] {
  const q = rawQuery.trim().toLocaleLowerCase('vi');
  if (!q) return [...invoices];
  const digitsOnly = q.replace(/[^\d]/g, '');
  return invoices.filter((item) => {
    if (item.invoiceNumber.toLocaleLowerCase('vi').includes(q)) return true;
    if (item.orderCode?.toLocaleLowerCase('vi').includes(q)) return true;
    if (item.orderId?.toLocaleLowerCase('vi').includes(q)) return true;
    if (digitsOnly && item.amountVnd.includes(digitsOnly)) return true;
    return false;
  });
}
