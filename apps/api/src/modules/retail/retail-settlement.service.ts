import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict } from '../../common/http.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FINANCE_ROLES } from '../auth/admin-roles.js';
import { EscrowService } from '../payments/escrow.service.js';
import type { GatewayEvent, GatewayProvider } from '../payments/gateways.js';
import { settlement } from '../payments/money.js';

export interface RetailOrderRow {
  id: string;
  code: string;
  buyerId: string;
  artisanId: string;
  checkoutGroupId: string;
  status: string;
  paymentMethod: GatewayProvider | 'cod';
  subtotalVnd: string;
  totalVnd: string;
  shippingFeeVnd: string;
  commissionBps: number;
  isSampleOrder: boolean;
  paymentExpiresAt: Date | null;
  inspectionEndsAt: Date | null;
  deliveredAt: Date | null;
  completedAt: Date | null;
  deliveryAddressSnapshot: {
    recipientName: string;
    recipientPhone: string;
    address: string;
    ward: string;
    district: string;
  };
  timeSlot: string;
  otpHash: string | null;
  otpEncrypted: string | null;
  otpAttempts: number;
  recipientName: string | null;
  version: number;
}

interface RetailIntent {
  id: string;
  provider: GatewayProvider;
  paymentRef: string;
  retailCheckoutGroupId: string;
  expiresAt: Date;
  amountVnd: string;
}

@Injectable()
export class RetailSettlementService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly escrow: EscrowService,
    private readonly notifications: NotificationsService,
  ) {}

  async lockGroup(manager: EntityManager, id: string) {
    await manager.query('SELECT id FROM retail_checkout_groups WHERE id = $1 FOR UPDATE', [id]);
  }

  async transition(
    manager: EntityManager,
    order: RetailOrderRow,
    to: string,
    actorId: string | null,
  ) {
    await manager.query(
      'UPDATE retail_orders SET status = $2, version = version + 1 WHERE id = $1',
      [order.id, to],
    );
    await this.history.record(manager, {
      entityType: 'retail_order',
      entityId: order.id,
      from: order.status,
      to,
      actorId,
    });
  }

  private async entry(
    manager: EntityManager,
    orderId: string,
    kind: string,
    amount: bigint,
    balance: bigint,
    actorId: string | null,
    paymentId: string | null = null,
  ) {
    await manager.query(
      `INSERT INTO escrow_ledger ("retailOrderId","paymentId","entryType","amountVnd","balanceAfterVnd","actorId","idempotencyKey")
        VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        orderId,
        paymentId,
        kind,
        amount.toString(),
        balance.toString(),
        actorId,
        `retail:${kind}:${orderId}`,
      ],
    );
  }

  async receive(provider: GatewayProvider, event: GatewayEvent, intent: RetailIntent) {
    return this.database.transaction(async (manager) => {
      await this.lockGroup(manager, intent.retailCheckoutGroupId);
      const [past] = await manager.query<
        { id: string; paymentRef: string; amountVnd: string; status: string }[]
      >(
        'SELECT id,"paymentRef","amountVnd",status FROM payment_transactions WHERE provider = $1 AND "externalEventId" = $2',
        [provider, event.externalEventId],
      );
      if (past) {
        if (past.paymentRef !== intent.paymentRef || past.amountVnd !== event.amountVnd)
          throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
        return { id: past.id, duplicate: true, refundPending: past.status === 'refund_pending' };
      }
      const orders = await manager.query<RetailOrderRow[]>(
        `SELECT * FROM retail_orders WHERE "checkoutGroupId" = $1 ORDER BY "artisanId" FOR UPDATE`,
        [intent.retailCheckoutGroupId],
      );
      const refund =
        intent.amountVnd !== event.amountVnd ||
        intent.expiresAt <= this.clock.now() ||
        !orders.length ||
        orders.some((order) => order.status !== 'pending_payment');
      const [transaction] = await manager.query<{ id: string }[]>(
        `INSERT INTO payment_transactions ("retailCheckoutGroupId","intentId",provider,type,status,"amountVnd","paymentRef","externalEventId")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,
        [
          intent.retailCheckoutGroupId,
          refund ? null : intent.id,
          provider,
          refund ? 'refund' : 'full',
          refund ? 'refund_pending' : 'settled',
          event.amountVnd,
          event.paymentRef,
          event.externalEventId,
        ],
      );
      if (!transaction)
        throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
      await this.history.record(manager, {
        entityType: 'payment',
        entityId: transaction.id,
        from: 'initiated',
        to: refund ? 'refund_pending' : 'settled',
        metadata: { intentId: intent.id },
      });
      if (refund) {
        await this.notifications.notifyAdmins(
          manager,
          {
            type: 'payment.retail_refund_pending',
            title: 'Thanh toán bán lẻ cần đối soát hoàn',
            link: '/quan-tri/tai-chinh',
          },
          FINANCE_ROLES,
        );
        return { id: transaction.id, duplicate: false, refundPending: true };
      }
      for (const order of orders) {
        const amount = BigInt(order.totalVnd);
        await this.escrow.wallet(manager, order.artisanId);
        await manager.query(
          'UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" + $2, version = version + 1 WHERE "artisanId" = $1',
          [order.artisanId, order.totalVnd],
        );
        await this.entry(manager, order.id, 'hold', amount, amount, null, transaction.id);
        await this.transition(manager, order, 'confirmed', null);
      }
      return { id: transaction.id, duplicate: false, refundPending: false };
    });
  }

  async captureCod(manager: EntityManager, order: RetailOrderRow, actorId: string) {
    const gross = BigInt(order.totalVnd);
    await this.escrow.wallet(manager, order.artisanId);
    await manager.query(
      'UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" + $2, version = version + 1 WHERE "artisanId" = $1',
      [order.artisanId, order.totalVnd],
    );
    await this.entry(manager, order.id, 'hold', gross, gross, actorId);
  }

  async freeze(manager: EntityManager, order: RetailOrderRow, actorId: string) {
    const gross = BigInt(order.totalVnd);
    await this.entry(manager, order.id, 'freeze', gross, gross, actorId);
  }

  async complete(
    manager: EntityManager,
    order: RetailOrderRow,
    actorId: string | null,
    refund = 0n,
  ) {
    const gross = BigInt(order.totalVnd);
    const [held] = await manager.query<{ balanceAfterVnd: string }[]>(
      'SELECT "balanceAfterVnd" FROM escrow_ledger WHERE "retailOrderId" = $1 ORDER BY sequence DESC LIMIT 1',
      [order.id],
    );
    if (held?.balanceAfterVnd !== order.totalVnd)
      throw conflict('Ký quỹ của đơn chưa đủ.', 'ESCROW_MISMATCH');
    const split = settlement(gross, refund, order.commissionBps);
    await this.escrow.wallet(manager, order.artisanId);
    await manager.query(
      `UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" - $2,
        "availableBalanceVnd" = "availableBalanceVnd" + $3, version = version + 1 WHERE "artisanId" = $1`,
      [order.artisanId, order.totalVnd, split.net.toString()],
    );
    if (order.status === 'disputed')
      await this.entry(manager, order.id, 'unfreeze', gross, gross, actorId);
    if (refund > 0n) {
      const [payment] = await manager.query<{ id: string }[]>(
        `INSERT INTO payment_transactions ("retailCheckoutGroupId",provider,type,status,"amountVnd","paymentRef","actorId")
         VALUES ($1,$2,'refund','refund_pending',$3,$4,$5) RETURNING id`,
        [
          order.checkoutGroupId,
          order.paymentMethod,
          refund.toString(),
          'VBLOOM-' + order.code,
          actorId,
        ],
      );
      await this.entry(
        manager,
        order.id,
        'refund_buyer',
        refund,
        gross - refund,
        actorId,
        payment!.id,
      );
    }
    await this.entry(manager, order.id, 'commission', split.commission, split.net, actorId);
    await this.entry(manager, order.id, 'release_farm', split.net, 0n, actorId);
    const complete = refund < gross;
    if (complete)
      await manager.query('UPDATE retail_orders SET "completedAt" = $2 WHERE id = $1', [
        order.id,
        this.clock.now(),
      ]);
    await this.transition(manager, order, complete ? 'completed' : 'refunded', actorId);
  }
}
