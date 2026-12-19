import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { FixedClock } from '../../common/clock.js';
import type { HistoryService } from '../../common/history.js';
import type { AppConfig } from '../../config.js';
import type { TwoFactorService } from '../auth/two-factor.service.js';
import type { MediaService } from '../media/media.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { RequestLocker } from '../quotations/request-locker.js';
import type { RetailSettlementService } from '../retail/retail-settlement.service.js';
import type { TourismSettlementService } from '../tourism/tourism-settlement.service.js';
import type { EscrowService } from './escrow.service.js';
import type { InvoicesService } from './invoices.service.js';
import { PaymentCheckoutSession } from './payments.entities.js';
import { PaymentsService } from './payments.service.js';

describe('PaymentsService outbound MoMo checkout outside DB transactions', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  /** Một lần ghi phiên thanh toán: bảng đích và giá trị chèn (kiểm tra qua query builder, không qua SQL thô). */
  interface Insert {
    target: unknown;
    values: Record<string, unknown>;
    ignored: boolean;
  }

  function createService(inserts: Insert[], inTransaction: () => boolean) {
    const database = {
      createQueryBuilder: () => {
        const insert: Insert = { target: null, values: {}, ignored: false };
        const builder = {
          insert: () => builder,
          into: (target: unknown) => ((insert.target = target), builder),
          values: (values: Record<string, unknown>) => ((insert.values = values), builder),
          orIgnore: () => ((insert.ignored = true), builder),
          execute: async () => {
            expect(inTransaction()).toBe(false);
            inserts.push(insert);
            return {};
          },
        };
        return builder;
      },
    } as unknown as DataSource;

    const media = { register: vi.fn() } as unknown as MediaService;
    const config: AppConfig = {
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3000,
      databaseUrl: 'postgres://127.0.0.1:5432/vcraft',
      publicBaseUrl: 'https://vbloom.shop',
      uploadsDir: '/tmp/vbloom-uploads',
      trustProxyHops: 0,
      paymentSandbox: false,
    };

    return new PaymentsService(
      database,
      config,
      new FixedClock(new Date('2026-11-28T03:00:00Z')),
      {} as RequestLocker,
      media,
      {} as NotificationsService,
      {} as HistoryService,
      {} as EscrowService,
      {} as RetailSettlementService,
      {} as TourismSettlementService,
      {} as InvoicesService,
      {} as TwoFactorService,
    );
  }

  it('prepareLocalCheckout không gọi fetch và completeRemoteCheckout chạy ngoài transaction', async () => {
    process.env.MOMO_CHECKOUT_URL = 'https://test-payment.momo.vn/v2/gateway/api/create';
    process.env.MOMO_PARTNER_CODE = 'MOMO';
    process.env.MOMO_ACCESS_KEY = 'access';
    process.env.MOMO_SECRET_KEY = 'secret';

    let txActive = true;
    const queries: Insert[] = [];
    const fetchSpy = vi.fn(async () => {
      expect(txActive).toBe(false);
      return new Response(
        JSON.stringify({ resultCode: 0, payUrl: 'https://payment.momo.vn/pay/abc123' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const service = createService(queries, () => txActive);
    const now = new Date('2026-11-28T03:00:00Z');
    const local = await service.prepareLocalCheckout(
      'momo',
      'VBLOOM-TEST-01',
      '500000',
      '/don-mua',
      now,
      new Date(now.getTime() + 60_000),
      '127.0.0.1',
    );
    expect(local).toEqual({ sandbox: false, pendingRemoteCheckout: true });
    expect(fetchSpy).not.toHaveBeenCalled();

    txActive = false;
    const remote = await service.completeRemoteCheckout(
      'pt-uuid-1',
      'momo',
      'VBLOOM-TEST-01',
      '500000',
      '/don-mua',
    );
    expect(remote).toEqual({
      sandbox: false,
      checkoutUrl: 'https://payment.momo.vn/pay/abc123',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({
      target: PaymentCheckoutSession,
      ignored: true,
      values: {
        paymentTransactionId: 'pt-uuid-1',
        status: 'ready',
        checkoutJson: { sandbox: false, checkoutUrl: 'https://payment.momo.vn/pay/abc123' },
      },
    });
  });

  it('khi MoMo lỗi, ghi nhận failed vào payment_checkout_sessions mà không sửa payment_transactions', async () => {
    process.env.MOMO_CHECKOUT_URL = 'https://test-payment.momo.vn/v2/gateway/api/create';
    process.env.MOMO_PARTNER_CODE = 'MOMO';
    process.env.MOMO_ACCESS_KEY = 'access';
    process.env.MOMO_SECRET_KEY = 'secret';

    const queries: Insert[] = [];
    globalThis.fetch = vi.fn(
      async () => new Response('down', { status: 502 }),
    ) as unknown as typeof fetch;

    const service = createService(queries, () => false);
    await expect(
      service.completeRemoteCheckout('pt-uuid-2', 'momo', 'VBLOOM-TEST-02', '500000', '/don-mua'),
    ).rejects.toMatchObject({ status: 503 });

    // Chỉ ghi một dòng phiên thanh toán `failed`; không có thao tác nào lên `payment_transactions`.
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({
      target: PaymentCheckoutSession,
      values: { paymentTransactionId: 'pt-uuid-2', status: 'failed' },
    });
  });
});
