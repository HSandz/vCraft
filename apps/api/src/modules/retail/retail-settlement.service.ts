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
import { insertIfAbsent } from '../payments/insert-if-absent.js';
import { settlement } from '../payments/money.js';
import {
  EscrowLedgerEntry,
  FarmWallet,
  PaymentTransaction,
} from '../payments/payments.entities.js';
import { RetailCheckoutGroup, RetailOrder, type RetailOrderStatus } from './retail.entities.js';

/** Một dòng `retail_orders` đọc nguyên bản từ CSDL (entity, không qua dựng lại). */
export type RetailOrderRow = RetailOrder;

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
    await manager.findOne(RetailCheckoutGroup, {
      select: { id: true },
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async transition(
    manager: EntityManager,
    order: RetailOrderRow,
    to: string,
    actorId: string | null,
  ) {
    await manager
      .createQueryBuilder()
      .update(RetailOrder)
      .set({ status: to as RetailOrderStatus, version: () => 'version + 1' })
      .where('id = :id', { id: order.id })
      .execute();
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
    await manager.insert(EscrowLedgerEntry, {
      retailOrderId: orderId,
      paymentId,
      entryType: kind,
      amountVnd: amount.toString(),
      balanceAfterVnd: balance.toString(),
      actorId,
      idempotencyKey: `retail:${kind}:${orderId}`,
    });
  }

  /** Cộng tiền ký quỹ đang giữ của ví nhà vườn (tăng `version` để phát hiện ghi chồng). */
  private async addPendingEscrow(manager: EntityManager, artisanId: string, amount: string) {
    await manager
      .createQueryBuilder()
      .update(FarmWallet)
      .set({
        pendingEscrowVnd: () => `${manager.connection.driver.escape('pendingEscrowVnd')} + :amount`,
        version: () => 'version + 1',
      })
      .where({ artisanId })
      .setParameter('amount', amount)
      .execute();
  }

  async receive(provider: GatewayProvider, event: GatewayEvent, intent: RetailIntent) {
    return this.database.transaction(async (manager) => {
      await this.lockGroup(manager, intent.retailCheckoutGroupId);
      const past = await manager.findOne(PaymentTransaction, {
        select: { id: true, paymentRef: true, amountVnd: true, status: true },
        where: { provider, externalEventId: event.externalEventId },
      });
      if (past) {
        if (past.paymentRef !== intent.paymentRef || past.amountVnd !== event.amountVnd)
          throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
        return { id: past.id, duplicate: true, refundPending: past.status === 'refund_pending' };
      }
      const orders = await manager.find(RetailOrder, {
        where: { checkoutGroupId: intent.retailCheckoutGroupId },
        order: { artisanId: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const refund =
        intent.amountVnd !== event.amountVnd ||
        intent.expiresAt <= this.clock.now() ||
        !orders.length ||
        orders.some((order) => order.status !== 'pending_payment');
      const transactionId = await insertIfAbsent(manager, PaymentTransaction, {
        retailCheckoutGroupId: intent.retailCheckoutGroupId,
        intentId: refund ? null : intent.id,
        provider,
        type: refund ? 'refund' : 'full',
        status: refund ? 'refund_pending' : 'settled',
        amountVnd: event.amountVnd,
        paymentRef: event.paymentRef,
        externalEventId: event.externalEventId,
      });
      if (!transactionId)
        throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
      const transaction = { id: transactionId };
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
        await this.addPendingEscrow(manager, order.artisanId, order.totalVnd);
        await this.entry(manager, order.id, 'hold', amount, amount, null, transaction.id);
        await this.transition(manager, order, 'confirmed', null);
      }
      return { id: transaction.id, duplicate: false, refundPending: false };
    });
  }

  async captureCod(manager: EntityManager, order: RetailOrderRow, actorId: string) {
    const gross = BigInt(order.totalVnd);
    await this.escrow.wallet(manager, order.artisanId);
    await this.addPendingEscrow(manager, order.artisanId, order.totalVnd);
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
    const held = await manager.findOne(EscrowLedgerEntry, {
      select: { balanceAfterVnd: true },
      where: { retailOrderId: order.id },
      order: { sequence: 'DESC' },
    });
    if (held?.balanceAfterVnd !== order.totalVnd)
      throw conflict('Ký quỹ của đơn chưa đủ.', 'ESCROW_MISMATCH');
    const split = settlement(gross, refund, order.commissionBps);
    await this.escrow.wallet(manager, order.artisanId);
    await manager
      .createQueryBuilder()
      .update(FarmWallet)
      .set({
        pendingEscrowVnd: () => `${manager.connection.driver.escape('pendingEscrowVnd')} - :gross`,
        availableBalanceVnd: () =>
          `${manager.connection.driver.escape('availableBalanceVnd')} + :net`,
        version: () => 'version + 1',
      })
      .where({ artisanId: order.artisanId })
      .setParameters({ gross: order.totalVnd, net: split.net.toString() })
      .execute();
    if (order.status === 'disputed')
      await this.entry(manager, order.id, 'unfreeze', gross, gross, actorId);
    if (refund > 0n) {
      const payment = await manager.insert(PaymentTransaction, {
        retailCheckoutGroupId: order.checkoutGroupId,
        provider: order.paymentMethod,
        type: 'refund',
        status: 'refund_pending',
        amountVnd: refund.toString(),
        paymentRef: 'VBLOOM-' + order.code,
        actorId,
      });
      await this.entry(
        manager,
        order.id,
        'refund_buyer',
        refund,
        gross - refund,
        actorId,
        (payment.identifiers[0] as { id: string }).id,
      );
    }
    await this.entry(manager, order.id, 'commission', split.commission, split.net, actorId);
    await this.entry(manager, order.id, 'release_farm', split.net, 0n, actorId);
    const complete = refund < gross;
    if (complete)
      await manager.update(RetailOrder, { id: order.id }, { completedAt: this.clock.now() });
    await this.transition(manager, order, complete ? 'completed' : 'refunded', actorId);
  }
}
