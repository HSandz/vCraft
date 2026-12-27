import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api';
import { handleFinanceCommandError, revokeFactorSession } from './factor-gate';
import {
  evaluateRefund,
  filterAdminInvoices,
  formatPaymentRef,
  invoicePeriodHint,
  isFactorStatusQueryKey,
  isTwoFactorRequiredError,
  payoutFactorCopy,
  refundConfirmMessage,
  resolveFactorGate,
  revokeCachedFactorStatus,
  splitDateTime,
} from './finance-rules';

describe('resolveFactorGate', () => {
  it('phân biệt đủ 5 trạng thái loading, error, setup, verify và ready', () => {
    expect(resolveFactorGate(undefined, false)).toBe('loading');
    expect(resolveFactorGate(undefined, true)).toBe('error');
    expect(resolveFactorGate({ enabled: true, verified: true }, true)).toBe('error');
    expect(resolveFactorGate({ enabled: false, verified: false }, false)).toBe('setup');
    expect(resolveFactorGate({ enabled: true, verified: false }, false)).toBe('verify');
    expect(resolveFactorGate({ enabled: true, verified: true }, false)).toBe('ready');
  });
});

describe('phục hồi phiên 2FA khi gặp 403 TWO_FACTOR_REQUIRED', () => {
  it('chỉ nhận diện đúng lỗi 403 TWO_FACTOR_REQUIRED', () => {
    expect(
      isTwoFactorRequiredError(
        new ApiError(403, { code: 'TWO_FACTOR_REQUIRED', message: 'Cần xác thực 2FA.' }),
      ),
    ).toBe(true);
    expect(
      isTwoFactorRequiredError(
        new ApiError(403, { code: 'FORBIDDEN', message: 'Không có quyền.' }),
      ),
    ).toBe(false);
    expect(
      isTwoFactorRequiredError(
        new ApiError(409, { code: 'CONFLICT', message: 'Đã đổi trạng thái.' }),
      ),
    ).toBe(false);
    expect(isTwoFactorRequiredError(new Error('Network error'))).toBe(false);
  });

  it('khớp đúng query key của GET /api/auth/2fa và thu hồi verified khỏi cache', () => {
    expect(isFactorStatusQueryKey(['workspace', 'u-1', '/api/auth/2fa'])).toBe(true);
    expect(isFactorStatusQueryKey(['workspace', 'u-1', '/api/admin/finance'])).toBe(false);
    expect(isFactorStatusQueryKey(['overview', 'u-1', '/api/auth/2fa'])).toBe(false);

    expect(revokeCachedFactorStatus(undefined)).toBeUndefined();
    expect(revokeCachedFactorStatus({ enabled: true, required: true, verified: true })).toEqual({
      enabled: true,
      required: true,
      verified: false,
    });
    expect(revokeCachedFactorStatus({ enabled: false, required: true, verified: false })).toEqual({
      enabled: false,
      required: true,
      verified: false,
    });
  });

  it('revokeFactorSession thu hồi verified ngay trong QueryClient và đánh dấu invalidate đúng query 2FA', () => {
    const client = new QueryClient();
    const factorKey = ['workspace', 'u-1', '/api/auth/2fa'];
    const financeKey = ['workspace', 'u-1', '/api/admin/finance'];
    client.setQueryData(factorKey, { enabled: true, required: true, verified: true });
    client.setQueryData(financeKey, { manualTotal: 1 });

    revokeFactorSession(client);

    expect(client.getQueryData(factorKey)).toEqual({
      enabled: true,
      required: true,
      verified: false,
    });
    expect(client.getQueryState(factorKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(financeKey)?.isInvalidated).toBe(false);
    client.clear();
  });

  it('handleFinanceCommandError trả true, thu hồi 2FA và gọi callback khi gặp 403 TWO_FACTOR_REQUIRED; giữ nguyên với lỗi khác', () => {
    const client = new QueryClient();
    const factorKey = ['workspace', 'u-1', '/api/auth/2fa'];
    client.setQueryData(factorKey, { enabled: true, required: true, verified: true });
    const onExpired = vi.fn();

    const ignored = handleFinanceCommandError(
      new ApiError(409, { code: 'CONFLICT', message: 'Đã đổi trạng thái.' }),
      client,
      onExpired,
    );
    expect(ignored).toBe(false);
    expect(onExpired).not.toHaveBeenCalled();
    expect(client.getQueryData(factorKey)).toEqual({
      enabled: true,
      required: true,
      verified: true,
    });
    expect(client.getQueryState(factorKey)?.isInvalidated).toBe(false);

    const handled = handleFinanceCommandError(
      new ApiError(403, { code: 'TWO_FACTOR_REQUIRED', message: 'Cần xác thực 2FA.' }),
      client,
      onExpired,
    );
    expect(handled).toBe(true);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(factorKey)).toEqual({
      enabled: true,
      required: true,
      verified: false,
    });
    expect(client.getQueryState(factorKey)?.isInvalidated).toBe(true);
    client.clear();
  });
});

describe('evaluateRefund & refundConfirmMessage', () => {
  const sampleAccount = {
    bankCode: 'VCB',
    accountNumber: '0000010035',
    accountHolder: 'TRAN KHANH VY',
  };
  const customer = { name: 'Trần Khánh Vy', email: 'vy@demo.example', phone: '0900000839' };

  it('khoản trả qua VNPay chưa khai tài khoản vẫn hoàn được qua cổng và không nhắc khai tài khoản', () => {
    const withReady = evaluateRefund(
      { account: null, originProviders: ['vnpay'], payout: null },
      'ready',
    );
    expect(withReady.methods).toEqual(['gateway']);
    expect(withReady.needsBankAccount).toBe(false);
    expect(withReady.canCompleteNow).toBe(true);
    expect(withReady.needsFactor).toBe(false);
    expect(withReady.channelSummary).toContain('VNPay');

    const without2fa = evaluateRefund(
      { account: null, originProviders: ['vnpay'], payout: null },
      'setup',
    );
    expect(without2fa.needsBankAccount).toBe(false);
    expect(without2fa.canCompleteNow).toBe(false);
    expect(without2fa.needsFactor).toBe(true);
    expect(without2fa.conditionNote).toContain('2FA');
  });

  it('khoản trả qua SePay hoặc VietQR chưa khai tài khoản yêu cầu nhắc khách khai tài khoản', () => {
    const sepayNoAcc = evaluateRefund(
      { account: null, originProviders: ['sepay'], payout: null },
      'ready',
    );
    expect(sepayNoAcc.methods).toEqual([]);
    expect(sepayNoAcc.needsBankAccount).toBe(true);
    expect(sepayNoAcc.canCompleteNow).toBe(false);
    expect(sepayNoAcc.needsFactor).toBe(false);

    const vietqrWithAcc = evaluateRefund(
      { account: sampleAccount, originProviders: ['vietqr'], payout: null },
      'verify',
    );
    expect(vietqrWithAcc.methods).toEqual(['bank_transfer']);
    expect(vietqrWithAcc.needsBankAccount).toBe(false);
    expect(vietqrWithAcc.canCompleteNow).toBe(false);
    expect(vietqrWithAcc.needsFactor).toBe(true);
    expect(vietqrWithAcc.conditionNote).toContain('xác thực phiên 2FA');
  });

  it('khoản có cả cổng thanh toán lẫn tài khoản cho phép cả hai cách hoàn khi đã xác thực 2FA', () => {
    const both = evaluateRefund(
      { account: sampleAccount, originProviders: ['momo'], payout: null },
      'ready',
    );
    expect(both.methods).toEqual(['bank_transfer', 'gateway']);
    expect(both.canCompleteNow).toBe(true);
    expect(both.channelSummary).toContain('VCB 0000010035');
    expect(both.channelSummary).toContain('MoMo');
  });

  it('khi GET /api/auth/2fa lỗi vẫn giữ nút thử lại cho khoản đủ kênh và giữ nút nhắc cho khoản thiếu tài khoản', () => {
    const eligibleOnError = evaluateRefund(
      { account: sampleAccount, originProviders: ['sepay'], payout: null },
      'error',
    );
    expect(eligibleOnError.canCompleteNow).toBe(false);
    expect(eligibleOnError.needsFactor).toBe(false);
    expect(eligibleOnError.needsFactorRetry).toBe(true);
    expect(eligibleOnError.conditionNote).toContain('Không kiểm tra được trạng thái 2FA');

    const missingAccountOnError = evaluateRefund(
      { account: null, originProviders: ['sepay'], payout: null },
      'error',
    );
    expect(missingAccountOnError.needsBankAccount).toBe(true);
    expect(missingAccountOnError.needsFactorRetry).toBe(false);
  });

  it('câu xác nhận cuối gắn đủ người nhận, số tiền và kênh hoàn', () => {
    const gwMsg = refundConfirmMessage(
      { amountVnd: '399000', customer, account: null, originProviders: ['vnpay'] },
      'gateway',
    );
    expect(gwMsg).toContain('399.000');
    expect(gwMsg).toContain('Trần Khánh Vy');
    expect(gwMsg).toContain('VNPay');

    const bankMsg = refundConfirmMessage(
      { amountVnd: '209000', customer, account: sampleAccount, originProviders: ['sepay'] },
      'bank_transfer',
    );
    expect(bankMsg).toContain('209.000');
    expect(bankMsg).toContain('Trần Khánh Vy');
    expect(bankMsg).toContain('VCB 0000010035');
  });
});

describe('splitDateTime & formatPaymentRef', () => {
  it('tách riêng cụm ngày và dòng giờ theo giờ Việt Nam', () => {
    expect(splitDateTime('2026-12-26T05:31:00.000Z')).toEqual({
      day: '26/12/2026',
      time: '12:31',
    });
    expect(splitDateTime(null)).toEqual({ day: 'Chưa cập nhật', time: null });
  });

  it('giữ nguyên mã ngắn và rút gọn bảo toàn phần nhận diện với mã dài', () => {
    expect(formatPaymentRef('VBLAJ10A4FCR5')).toEqual({
      short: 'VBLAJ10A4FCR5',
      truncated: false,
    });
    expect(formatPaymentRef('REFUND-TTV-2612-3F26')).toEqual({
      short: 'REFUND-TTV-2612-3F26',
      truncated: false,
    });
    const long = formatPaymentRef('VBLOOM-BL-4FFE6376FB988B41C4');
    expect(long.truncated).toBe(true);
    expect(long.short).toBe('VBLOOM-BL-4…8B41C4');
  });
});

describe('payoutFactorCopy & invoices (OPS-06)', () => {
  it('hiển thị đúng tên bước 2FA cho khoản chờ duyệt và khoản đã duyệt chờ chuyển tiền', () => {
    expect(payoutFactorCopy('requested', 'setup').button).toBe('Thiết lập 2FA để duyệt');
    expect(payoutFactorCopy('requested', 'verify').button).toBe('Xác thực 2FA để duyệt');
    expect(payoutFactorCopy('approved', 'setup').button).toBe(
      'Thiết lập 2FA để ghi nhận chuyển tiền',
    );
    expect(payoutFactorCopy('approved', 'verify').button).toBe(
      'Xác thực 2FA để ghi nhận chuyển tiền',
    );
  });

  it('trích kỳ chứng từ hợp lệ và lọc hóa đơn theo mã chứng từ, mã đơn hoặc số tiền', () => {
    expect(invoicePeriodHint('VAT-20261224-001')).toBe('24/12/2026');
    expect(invoicePeriodHint('HD-2026-12-004')).toBe('Tháng 12/2026');
    expect(invoicePeriodHint('INV-ABC')).toBeNull();

    const rows = [
      { id: '1', invoiceNumber: 'VAT-202612-001', amountVnd: '1250000', orderId: 'ord-abc' },
      { id: '2', invoiceNumber: 'VAT-202612-002', amountVnd: '900000', orderId: 'ord-xyz' },
    ];
    expect(filterAdminInvoices(rows, '002')).toHaveLength(1);
    expect(filterAdminInvoices(rows, 'ord-abc')).toHaveLength(1);
    expect(filterAdminInvoices(rows, '1.250.000')).toHaveLength(1);
    expect(filterAdminInvoices(rows, '')).toHaveLength(2);
  });
});
