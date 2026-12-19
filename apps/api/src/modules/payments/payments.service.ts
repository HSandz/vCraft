import { TourismSettlementService } from '../tourism/tourism-settlement.service.js';
import { RetailSettlementService } from '../retail/retail-settlement.service.js';
import { allocationSubtotal } from './money.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { orderTransitions } from '../orders/commercial-states.js';
import { randomBytes } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import QRCode from 'qrcode';
import { In, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, notFound, unauthorized, unprocessable } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { registerAfterCommit, writeManager } from '../operations/idempotency.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { EscrowService } from './escrow.service.js';
import {
  gatewaySignature,
  momoCheckout,
  momoEvent,
  verifyGatewayEvent,
  vietQrPayload,
  vnPayCheckout,
  vnPayEvent,
  type GatewayEvent,
  type GatewayProvider,
  type PaymentProvider,
} from './gateways.js';
import { InvoicesService } from './invoices.service.js';
import {
  extractSepayCode,
  generateSepayCode,
  parseSepayPayload,
  sepayAuthorized,
  sepayTransferInfo,
  type SepayTransferInfo,
} from './sepay.js';
import { wholesaleMilestones } from './money.js';

export type Milestone = 'deposit' | 'balance' | 'full' | 'top_up';
export const BANK_PROOF = 'payment-bank-proof';
export const ACTIVE_ALLOCATIONS = [
  'pending',
  'in_production',
  'packed',
  'in_transit',
  'delivered',
  'confirmed',
  'disputed',
] as const;

interface Transaction {
  id: string;
  orderId: string;
  intentId: string | null;
  retailCheckoutGroupId: string | null;
  tourBookingId: string | null;
  provider: PaymentProvider;
  type: Milestone | 'refund';
  status: 'initiated' | 'settled' | 'refund_pending';
  amountVnd: string;
  paymentRef: string;
  externalEventId: string | null;
  expiresAt: Date | null;
  createdAt: Date;
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly locker: RequestLocker,
    private readonly media: MediaService,
    private readonly notifications: NotificationsService,
    private readonly history: HistoryService,
    readonly escrow: EscrowService,
    private readonly retail: RetailSettlementService,
    private readonly tourism: TourismSettlementService,
    readonly invoices: InvoicesService,
    private readonly factor: TwoFactorService,
  ) {
    this.media.register({
      type: BANK_PROOF,
      visibility: 'private',
      maxImages: 1,
      replace: true,
      assertManage: (user, id) => this.assertProof(this.database.manager, user, id, true),
      lock: (manager, user, id) => this.assertProof(manager, user, id, true, true),
      assertView: (user, id) => this.assertProof(this.database.manager, user, id, false),
    });
  }

  async withOrder<T>(
    id: string,
    fn: (manager: EntityManager, order: Order, request: QuotationRequest) => Promise<T>,
  ) {
    const order = await (writeManager() ?? this.database.manager).findOneBy(Order, { id });
    if (!order) throw notFound('Không tìm thấy đơn hàng.');
    return this.locker.run(order.requestId, async (manager, request) =>
      fn(manager, await manager.findOneByOrFail(Order, { id }), request),
    );
  }

  async activeAllocations(manager: EntityManager, orderId: string) {
    return manager.findBy(Allocation, { orderId, status: In([...ACTIVE_ALLOCATIONS]) });
  }

  async orderStatus(
    manager: EntityManager,
    order: Order,
    status: NonNullable<Order['status']>,
    actorId?: string | null,
    reason?: string,
  ) {
    if (order.status === status) return;
    if (order.status && !orderTransitions[order.status]?.includes(status))
      throw conflict('Không thể chuyển trạng thái đơn.');
    await this.history.record(manager, {
      entityType: 'order',
      entityId: order.id,
      from: order.status,
      to: status,
      actorId,
      reason,
    });
    order.status = status;
    await manager.update(Order, order.id, { status });
  }

  private async assertProof(
    manager: EntityManager,
    user: AuthUser | undefined,
    id: string,
    write: boolean,
    lock = false,
  ) {
    if (!user) throw forbidden();
    const proof = await this.transaction(manager, id);
    if (proof.provider !== 'manual_bank' || proof.status !== 'initiated')
      throw notFound('Không tìm thấy yêu cầu chuyển khoản.');
    const order = await manager.findOneByOrFail(Order, { id: proof.orderId });
    const request = await manager.findOneOrFail(QuotationRequest, {
      where: { id: order.requestId },
      ...(lock ? { lock: { mode: 'pessimistic_write' } } : {}),
    });
    if (!write && hasRole(user.role, FINANCE_ROLES)) return;
    if (user.id !== request.buyerId) throw forbidden();
    if (
      write &&
      ((await this.settledIntent(manager, id)) || proof.expiresAt! <= this.clock.now())
    ) {
      throw conflict('Yêu cầu chuyển khoản đã xác nhận hoặc hết hạn.');
    }
  }

  async outstanding(manager: EntityManager, order: Order) {
    const allocations = await this.activeAllocations(manager, order.id);
    let remaining = 0n;
    for (const a of allocations) {
      if (a.status !== 'confirmed')
        remaining += allocationSubtotal(a) - (await this.escrow.balance(manager, a.id));
    }
    return remaining;
  }

  private async due(
    manager: EntityManager,
    order: Order,
  ): Promise<{ amount: bigint; type: Milestone }> {
    if (order.status === 'awaiting_deposit') {
      const total = BigInt(order.totalValue);
      const { deposit } = wholesaleMilestones(total, order.depositBps);
      return {
        amount: deposit,
        type: order.depositBps === 10000 ? 'full' : 'deposit',
      };
    }
    const [paidBalance] = await manager.query(
      `SELECT id FROM payment_transactions WHERE "orderId" = $1 AND status = 'settled' AND type IN ('balance','full') LIMIT 1`,
      [order.id],
    );
    return {
      amount: await this.outstanding(manager, order),
      type: paidBalance ? 'top_up' : 'balance',
    };
  }

  async panel(user: AuthUser, orderId: string) {
    const manager = this.database.manager;
    const order = await manager.findOneBy(Order, { id: orderId });
    if (!order) throw notFound('Không tìm thấy đơn hàng.');
    const request = await manager.findOneByOrFail(QuotationRequest, { id: order.requestId });
    if (request.buyerId !== user.id) throw forbidden();
    if (order.status === null) return null;
    const due = ['awaiting_deposit', 'in_production', 'disputed'].includes(order.status)
      ? await this.due(manager, order)
      : null;
    const history = await manager.query<Transaction[]>(
      `SELECT pt.*, COALESCE(pcs."checkoutJson", pt."checkoutJson") AS "checkoutJson"
       FROM payment_transactions pt
       LEFT JOIN payment_checkout_sessions pcs ON pcs."paymentTransactionId" = pt.id
       WHERE pt."orderId" = $1 ORDER BY pt."createdAt" DESC, pt.id`,
      [order.id],
    );
    const documents = await manager.query(
      'SELECT id,type,"invoiceNumber","amountVnd" FROM invoices WHERE "orderId" = $1 ORDER BY "invoiceNumber"',
      [order.id],
    );
    const { deposit, balance } = wholesaleMilestones(BigInt(order.totalValue), order.depositBps);
    return {
      status: order.status,
      depositBps: order.depositBps,
      depositDueAt: order.depositDueAt,
      totalVnd: String(order.totalValue),
      depositVnd: deposit.toString(),
      balanceVnd: balance.toString(),
      due: due && { type: due.type, amountVnd: due.amount.toString() },
      history,
      documents,
      sandbox: this.config.paymentSandbox === true,
      sepay: Boolean(this.config.sepay),
    };
  }

  /** Phương thức trực tuyến đang bật; giao diện dùng để chọn mặc định (SePay ưu tiên khi đã cấu hình). */
  methods() {
    return { sepay: Boolean(this.config.sepay), sandbox: this.config.paymentSandbox === true };
  }

  /** Mã đối soát: SePay cần tiền tố + chuỗi chữ-số liền nhau để tự nhận diện; cổng khác giữ định dạng cũ. */
  newReference(provider: PaymentProvider, legacy: () => string) {
    if (provider !== 'sepay') return legacy();
    if (!this.config.sepay) throw this.unavailable();
    return generateSepayCode(this.config.sepay.paymentPrefix);
  }

  async initiate(
    user: AuthUser,
    orderId: string,
    provider: Exclude<PaymentProvider, 'cod'>,
    ip = '127.0.0.1',
  ) {
    let remoteMeta: {
      paymentTransactionId: string;
      reference: string;
      amount: string;
    } | null = null;
    const result = await this.withOrder(orderId, async (manager, order, request) => {
      if (request.buyerId !== user.id || !user.emailVerifiedAt) throw forbidden();
      if (!['awaiting_deposit', 'in_production', 'disputed'].includes(order.status ?? ''))
        throw conflict('Đơn hàng chưa có khoản cần thanh toán.');
      const now = this.clock.now();
      const expiry =
        order.status === 'awaiting_deposit'
          ? order.depositDueAt!
          : new Date(now.getTime() + 30 * 60_000);
      if (expiry <= now) throw conflict('Đã hết hạn thanh toán.', 'PAYMENT_EXPIRED');
      const { type, amount } = await this.due(manager, order);
      if (amount === 0n) throw conflict('Đơn hàng đã được thanh toán.');
      const reference = this.newReference(
        provider,
        () => `VBLOOM-${request.code}-${randomBytes(4).toString('hex').toUpperCase()}`,
      );
      const checkout = await this.prepareLocalCheckout(
        provider,
        reference,
        amount.toString(),
        `/don-hang/${order.id}`,
        now,
        expiry,
        ip,
      );
      const [intent] = await manager.query<Transaction[]>(
        `INSERT INTO payment_transactions ("orderId",provider,type,status,"amountVnd","paymentRef","expiresAt","actorId","checkoutJson")
        VALUES ($1,$2,$3,'initiated',$4,$5,$6,$7,$8) RETURNING *`,
        [
          order.id,
          provider,
          type,
          amount.toString(),
          reference,
          expiry,
          user.id,
          checkout.pendingRemoteCheckout ? null : checkout,
        ],
      );
      if (checkout.pendingRemoteCheckout) {
        remoteMeta = {
          paymentTransactionId: intent!.id,
          reference,
          amount: amount.toString(),
        };
      }
      return { ...intent!, ...checkout };
    });
    if (remoteMeta) {
      const meta = remoteMeta as {
        paymentTransactionId: string;
        reference: string;
        amount: string;
      };
      const finalize = async (committed: typeof result) => {
        const remote = await this.completeRemoteCheckout(
          meta.paymentTransactionId,
          provider,
          meta.reference,
          meta.amount,
          `/don-hang/${orderId}`,
        );
        const rest = { ...committed } as typeof result & { pendingRemoteCheckout?: boolean };
        delete rest.pendingRemoteCheckout;
        return { ...rest, ...remote };
      };
      if (writeManager()) {
        registerAfterCommit(finalize);
        return result;
      }
      return finalize(result);
    }
    return result;
  }

  async prepareLocalCheckout(
    provider: Exclude<PaymentProvider, 'cod'>,
    reference: string,
    amount: string,
    returnPath: string,
    now: Date,
    expiry: Date,
    ip: string,
  ): Promise<{
    sandbox: boolean;
    bank?: { code: string; account: string };
    qrImage?: string;
    qrPayload?: string;
    checkoutUrl?: string;
    pendingRemoteCheckout?: boolean;
    transfer?: SepayTransferInfo;
  }> {
    if (provider === 'sepay') {
      if (!this.config.sepay) throw this.unavailable();
      return {
        sandbox: this.config.paymentSandbox === true,
        transfer: sepayTransferInfo(this.config.sepay, amount, reference),
      };
    }
    if (provider === 'manual_bank') {
      const bank = process.env.VIETQR_BANK_BIN;
      const account = process.env.VIETQR_BANK_ACCOUNT;
      return { sandbox: false, ...(bank && account ? { bank: { code: bank, account } } : {}) };
    }
    if (provider === 'vietqr') {
      const bin = process.env.VIETQR_BANK_BIN ?? (this.config.paymentSandbox ? '970436' : '');
      const account =
        process.env.VIETQR_BANK_ACCOUNT ?? (this.config.paymentSandbox ? '0000000000' : '');
      if (!/^\d{6}$/.test(bin) || !/^\d{4,22}$/.test(account)) throw this.unavailable();
      const payload = vietQrPayload(bin, account, amount, reference);
      return {
        sandbox: this.config.paymentSandbox === true,
        qrImage: await QRCode.toDataURL(payload),
        qrPayload: payload,
      };
    }
    if (this.config.paymentSandbox) return { sandbox: true };
    const returnUrl = this.config.publicBaseUrl + returnPath;
    if (provider === 'vnpay') {
      try {
        const {
          VNPAY_CHECKOUT_URL: endpoint,
          VNPAY_TMN_CODE: merchant,
          VNPAY_HASH_SECRET: key,
        } = process.env;
        if (!endpoint || !merchant || !key) throw this.unavailable();
        return {
          sandbox: false,
          checkoutUrl: vnPayCheckout({
            endpoint,
            merchant,
            key,
            reference,
            amount,
            returnUrl,
            now,
            expiry,
            ip,
          }),
        };
      } catch {
        throw this.unavailable();
      }
    }
    const {
      MOMO_CHECKOUT_URL: endpoint,
      MOMO_PARTNER_CODE: merchant,
      MOMO_ACCESS_KEY: accessKey,
      MOMO_SECRET_KEY: key,
    } = process.env;
    if (!endpoint || !merchant || !accessKey || !key) throw this.unavailable();
    return { sandbox: false, pendingRemoteCheckout: true };
  }

  async completeRemoteCheckout(
    paymentTransactionId: string,
    provider: Exclude<PaymentProvider, 'cod'>,
    reference: string,
    amount: string,
    returnPath: string,
  ): Promise<{ sandbox: boolean; checkoutUrl: string }> {
    if (provider !== 'momo' || this.config.paymentSandbox) {
      return { sandbox: this.config.paymentSandbox === true, checkoutUrl: '' };
    }
    const returnUrl = this.config.publicBaseUrl + returnPath;
    const {
      MOMO_CHECKOUT_URL: endpoint,
      MOMO_PARTNER_CODE: merchant,
      MOMO_ACCESS_KEY: accessKey,
      MOMO_SECRET_KEY: key,
    } = process.env;
    if (!endpoint || !merchant || !accessKey || !key) throw this.unavailable();
    try {
      const checkoutUrl = await momoCheckout({
        endpoint,
        merchant,
        key,
        accessKey,
        reference,
        amount,
        returnUrl,
        ipnUrl: `${this.config.publicBaseUrl}/api/payments/ipn/momo`,
      });
      await this.database.query(
        `INSERT INTO payment_checkout_sessions ("paymentTransactionId", status, "checkoutJson")
         VALUES ($1, 'ready', $2) ON CONFLICT DO NOTHING`,
        [paymentTransactionId, { sandbox: false, checkoutUrl }],
      );
      return { sandbox: false, checkoutUrl };
    } catch {
      await this.database
        .query(
          `INSERT INTO payment_checkout_sessions ("paymentTransactionId", status, "errorCode")
           VALUES ($1, 'failed', 'GATEWAY_UNAVAILABLE') ON CONFLICT DO NOTHING`,
          [paymentTransactionId],
        )
        .catch(() => undefined);
      throw this.unavailable();
    }
  }

  async providerIpn(provider: 'momo' | 'vnpay', payload: Record<string, unknown>) {
    const {
      VNPAY_TMN_CODE,
      VNPAY_HASH_SECRET,
      MOMO_PARTNER_CODE,
      MOMO_ACCESS_KEY,
      MOMO_SECRET_KEY,
    } = process.env;
    const event =
      provider === 'vnpay'
        ? VNPAY_TMN_CODE &&
          VNPAY_HASH_SECRET &&
          vnPayEvent(payload, VNPAY_TMN_CODE, VNPAY_HASH_SECRET)
        : MOMO_PARTNER_CODE &&
          MOMO_ACCESS_KEY &&
          MOMO_SECRET_KEY &&
          momoEvent(payload, MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY);
    if (
      !event ||
      !Number.isFinite(event.timestamp) ||
      Math.abs(this.clock.now().getTime() - event.timestamp) > 5 * 60_000
    ) {
      throw forbidden('Chữ ký giao dịch không hợp lệ.', 'INVALID_PAYMENT_SIGNATURE');
    }
    return this.receive(provider, event);
  }

  private unavailable() {
    return new HttpException(
      { code: 'GATEWAY_UNAVAILABLE', message: 'Cổng thanh toán chưa được cấu hình.' },
      503,
    );
  }

  private async transaction(manager: EntityManager, id: string) {
    const [payment] = await manager.query<Transaction[]>(
      'SELECT * FROM payment_transactions WHERE id = $1',
      [id],
    );
    if (!payment) throw notFound('Không tìm thấy giao dịch.');
    return payment;
  }

  private async settledIntent(manager: EntityManager, id: string) {
    const [row] = await manager.query<Transaction[]>(
      'SELECT * FROM payment_transactions WHERE "intentId" = $1',
      [id],
    );
    return row;
  }

  private async recordReconciliation(
    manager: EntityManager,
    intent: Transaction,
    event: GatewayEvent,
    reason: string,
  ) {
    const [row] = await manager.query<{ id: string }[]>(
      `INSERT INTO payment_transactions ("orderId",provider,type,status,"amountVnd","paymentRef","externalEventId")
       VALUES ($1,$2,'refund','refund_pending',$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
      [intent.orderId, intent.provider, event.amountVnd, intent.paymentRef, event.externalEventId],
    );
    if (!row) throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
    await this.history.record(manager, {
      entityType: 'payment',
      entityId: row.id,
      from: 'initiated',
      to: 'refund_pending',
      metadata: { intentId: intent.id },
      reason,
    });
    await this.notifications.notifyAdmins(
      manager,
      {
        type: 'payment.review',
        title: 'Tiền về cần đối soát hoàn',
        body: reason,
        link: '/quan-tri/tai-chinh',
      },
      FINANCE_ROLES,
    );
    return { id: row.id, duplicate: false, refundPending: true };
  }

  private async settle(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    intent: Transaction,
    eventId: string | null,
    actorId: string | null,
    bankEvent?: GatewayEvent,
  ) {
    if (eventId) {
      const [past] = await manager.query<Transaction[]>(
        'SELECT * FROM payment_transactions WHERE provider = $1 AND "externalEventId" = $2',
        [intent.provider, eventId],
      );
      if (past) {
        if (
          past.paymentRef !== intent.paymentRef ||
          (bankEvent && past.amountVnd !== bankEvent.amountVnd)
        )
          throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
        return { id: past.id, duplicate: true };
      }
    }
    const settled = await this.settledIntent(manager, intent.id);
    if (settled) {
      if (bankEvent)
        return this.recordReconciliation(
          manager,
          intent,
          bankEvent,
          'Có thêm khoản tiền về cho mã đã đối soát.',
        );
      return { id: settled.id, duplicate: true };
    }
    if (
      intent.status !== 'initiated' ||
      intent.expiresAt! <= this.clock.now() ||
      !['awaiting_deposit', 'in_production', 'disputed'].includes(order.status ?? '')
    ) {
      if (bankEvent)
        return this.recordReconciliation(
          manager,
          intent,
          bankEvent,
          'Tiền về sau hạn hoặc khi đơn đã kết thúc.',
        );
      throw conflict('Giao dịch không còn có thể đối soát.', 'PAYMENT_EXPIRED');
    }
    const due = await this.due(manager, order);
    if (
      due.type !== intent.type ||
      due.amount !== BigInt(intent.amountVnd) ||
      (bankEvent && bankEvent.amountVnd !== intent.amountVnd)
    ) {
      if (bankEvent)
        return this.recordReconciliation(
          manager,
          intent,
          bankEvent,
          'Số tiền hoặc mốc thanh toán đã thay đổi.',
        );
      throw conflict('Số tiền đã thay đổi. Hãy tạo giao dịch mới.', 'PAYMENT_AMOUNT_CHANGED');
    }
    const [row] = await manager.query<{ id: string }[]>(
      `INSERT INTO payment_transactions ("orderId","intentId",provider,type,status,"amountVnd","paymentRef","externalEventId","actorId")
       VALUES ($1,$2,$3,$4,'settled',$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,
      [
        order.id,
        intent.id,
        intent.provider,
        intent.type,
        intent.amountVnd,
        intent.paymentRef,
        eventId,
        actorId,
      ],
    );
    if (!row) throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
    await this.escrow.capture(
      manager,
      (await this.activeAllocations(manager, order.id)).filter((a) => a.status !== 'confirmed'),
      due.amount,
      row.id,
      actorId,
    );
    await this.history.record(manager, {
      entityType: 'payment',
      entityId: row.id,
      from: 'initiated',
      to: 'settled',
      actorId,
      metadata: { intentId: intent.id },
    });
    if (order.status === 'awaiting_deposit')
      await this.orderStatus(manager, order, 'in_production', actorId);
    await this.invoices.issue(manager, order, request, 'payment_receipt', due.amount, row.id);
    await this.notifications.notify(
      manager,
      [
        request.buyerId,
        ...(await this.locker.accountIdsOf(
          manager,
          (await this.activeAllocations(manager, order.id)).map((a) => a.artisanId),
        )),
      ],
      {
        type: 'payment.settled',
        title: `Đã đối soát thanh toán đơn ${request.code}`,
        link: `/don-hang/${order.id}`,
      },
    );
    return { id: row.id, duplicate: false };
  }

  async verifyManual(user: AuthUser, id: string) {
    const intent = await this.transaction(writeManager() ?? this.database.manager, id);
    if (intent.provider !== 'manual_bank') throw forbidden();
    return this.withOrder(intent.orderId, async (manager, order, request) => {
      await this.factor.requireStepUp(user, manager, true);
      const proofs = await manager.query<{ count: string }[]>(
        `SELECT count(*) FROM media_files WHERE "ownerType" = $1 AND "ownerId" = $2 AND visibility = 'private'`,
        [BANK_PROOF, id],
      );
      if (Number(proofs[0]?.count) !== 1)
        throw unprocessable('Cần ảnh biên lai chuyển khoản.', 'BANK_PROOF_REQUIRED');
      return this.settle(manager, order, request, intent, null, user.id);
    });
  }

  async webhook(provider: GatewayProvider, event: GatewayEvent, signature: string) {
    const key = process.env[`${provider.toUpperCase()}_WEBHOOK_SECRET`];
    if (!key || !verifyGatewayEvent(provider, event, signature, key, this.clock.now()))
      throw forbidden('Chữ ký giao dịch không hợp lệ.', 'INVALID_PAYMENT_SIGNATURE');
    return this.receive(provider, event);
  }

  private async receive(provider: GatewayProvider, event: GatewayEvent, sandbox = false) {
    const [intent] = await this.database.query<Transaction[]>(
      `SELECT * FROM payment_transactions WHERE "paymentRef" = $1 AND provider = $2 AND status = 'initiated'`,
      [event.paymentRef, provider],
    );
    if (!intent) throw notFound('Không tìm thấy mã thanh toán.');
    if (!/^[1-9][0-9]{0,17}$/.test(event.amountVnd) || event.externalEventId.length > 120) {
      throw unprocessable('Số tiền hoặc mã sự kiện không hợp lệ.', 'INVALID_PAYMENT_EVENT');
    }
    if (intent.retailCheckoutGroupId)
      return this.retail.receive(provider, event, {
        id: intent.id,
        provider,
        paymentRef: intent.paymentRef,
        amountVnd: intent.amountVnd,
        expiresAt: intent.expiresAt!,
        retailCheckoutGroupId: intent.retailCheckoutGroupId,
      });
    if (intent.tourBookingId)
      return this.tourism.receive(provider, event, {
        id: intent.id,
        provider,
        paymentRef: intent.paymentRef,
        amountVnd: intent.amountVnd,
        expiresAt: intent.expiresAt!,
        tourBookingId: intent.tourBookingId,
      });
    return this.withOrder(intent.orderId, (manager, order, request) =>
      this.settle(
        manager,
        order,
        request,
        intent,
        event.externalEventId,
        null,
        sandbox ? undefined : event,
      ),
    );
  }

  /** Chỉ người mua của đơn, nhóm đơn bán lẻ hoặc vé tham quan gắn với giao dịch mới được thao tác. */
  private async assertIntentBuyer(user: AuthUser, intent: Transaction) {
    let buyerId: string | undefined;
    if (intent.retailCheckoutGroupId) {
      const [group] = await this.database.query<{ buyerId: string }[]>(
        'SELECT "buyerId" FROM retail_checkout_groups WHERE id = $1',
        [intent.retailCheckoutGroupId],
      );
      buyerId = group?.buyerId;
    } else if (intent.tourBookingId) {
      const [booking] = await this.database.query<{ buyerId: string }[]>(
        'SELECT "buyerId" FROM tour_bookings WHERE id = $1',
        [intent.tourBookingId],
      );
      buyerId = booking?.buyerId;
    } else {
      const order = await this.database.manager.findOneByOrFail(Order, { id: intent.orderId });
      const request = await this.database.manager.findOneByOrFail(QuotationRequest, {
        id: order.requestId,
      });
      buyerId = request.buyerId;
    }
    if (buyerId !== user.id) throw forbidden();
  }

  /** Trạng thái một yêu cầu thanh toán để giao diện hỏi lại định kỳ (không đổi dữ liệu). */
  async status(user: AuthUser, id: string) {
    const intent = await this.transaction(this.database.manager, id);
    await this.assertIntentBuyer(user, intent);
    const settled = await this.settledIntent(this.database.manager, id);
    const [review] = await this.database.query<{ id: string }[]>(
      `SELECT id FROM payment_transactions WHERE "paymentRef" = $1 AND status = 'refund_pending' LIMIT 1`,
      [intent.paymentRef],
    );
    const expired = !intent.expiresAt || new Date(intent.expiresAt) <= this.clock.now();
    return {
      id,
      status: settled ? 'paid' : expired ? 'expired' : 'pending',
      reviewPending: Boolean(review) && !settled,
      expiresAt: intent.expiresAt,
    };
  }

  /**
   * Webhook SePay: xác thực khóa, bỏ qua mọi giao dịch không thuộc vBloom (tài khoản ngân hàng dùng chung
   * với dự án khác) nhưng vẫn trả thành công để SePay không gửi lại, rồi dùng chung `receive()` để đối soát.
   * Lệch số tiền được ghi nhận thành khoản chờ hoàn, không bao giờ đánh dấu đã thanh toán.
   */
  async sepayWebhook(authorization: string | undefined, body: unknown) {
    const sepay = this.config.sepay;
    if (!sepay || !sepayAuthorized(authorization, sepay.apiKey))
      throw unauthorized('Khóa webhook không hợp lệ.', 'INVALID_PAYMENT_SIGNATURE');
    const transfer = parseSepayPayload(body);
    if (!transfer) throw unprocessable('Payload SePay không hợp lệ.', 'INVALID_PAYMENT_EVENT');
    const ignored = (reason: string) => ({ success: true, ignored: reason });
    if (transfer.transferType !== 'in') return ignored('not_incoming');
    if (transfer.accountNumber && transfer.accountNumber !== sepay.accountNumber)
      return ignored('other_account');
    const paymentRef = extractSepayCode(sepay.paymentPrefix, transfer.code, transfer.content);
    if (!paymentRef) return ignored('no_payment_code');
    try {
      const result = await this.receive('sepay', {
        paymentRef,
        externalEventId: `sepay-${transfer.id}`,
        amountVnd: transfer.amountVnd,
        timestamp: this.clock.now().getTime(),
      });
      return {
        success: true,
        duplicate: Boolean(result.duplicate),
        ...('refundPending' in result && result.refundPending ? { reviewPending: true } : {}),
      };
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 0;
      // Mã không có yêu cầu nào đang chờ (của dự án khác hoặc đã quá cũ).
      if (status === 404) return ignored('unknown_payment_code');
      // Mã sự kiện đã gắn với giao dịch khác: không tự sửa, để tài chính xem nhật ký webhook của SePay.
      if (status === 409) return { success: false, code: 'PAYMENT_EVENT_MISMATCH' };
      throw error;
    }
  }

  async simulate(user: AuthUser, id: string) {
    if (!this.config.paymentSandbox) throw notFound('Mô phỏng thanh toán chưa bật.');
    const intent = await this.transaction(this.database.manager, id);
    if (intent.provider === 'manual_bank' || intent.provider === 'cod') throw forbidden();
    await this.assertIntentBuyer(user, intent);
    const event = {
      paymentRef: intent.paymentRef,
      externalEventId: `sandbox-${id}`,
      amountVnd: intent.amountVnd,
      timestamp: this.clock.now().getTime(),
    };
    const key = randomBytes(32).toString('hex');
    if (
      !verifyGatewayEvent(
        intent.provider,
        event,
        gatewaySignature(intent.provider, event, key),
        key,
        this.clock.now(),
      )
    )
      throw this.unavailable();
    return this.receive(intent.provider, event, true);
  }

  async requestVat(user: AuthUser, id: string) {
    return this.withOrder(id, async (manager, order, request) => {
      if (request.buyerId !== user.id) throw forbidden();
      if (order.status !== 'completed')
        throw conflict('Chỉ yêu cầu hóa đơn GTGT sau khi đơn hoàn tất.');
      const [summary] = await manager.query<{ total: string }[]>(
        `SELECT COALESCE(SUM(CASE WHEN "entryType" IN ('release_farm','commission') THEN "amountVnd" ELSE 0 END), 0)::text AS total
        FROM escrow_ledger WHERE "orderId" = $1`,
        [order.id],
      );
      await this.invoices.issue(manager, order, request, 'vat_request', BigInt(summary!.total));
      return { requested: true };
    });
  }

  download(user: AuthUser, id: string, format?: string) {
    return this.invoices.download(this.database.manager, user, id, format);
  }
}
