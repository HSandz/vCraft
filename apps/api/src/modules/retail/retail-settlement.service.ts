import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict } from '../../common/http.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { farmOperators } from '../artisans/farm-access.js';
import { FINANCE_ROLES } from '../auth/admin-roles.js';
import { EscrowService } from '../payments/escrow.service.js';
import type { GatewayEvent, GatewayProvider } from '../payments/gateways.js';
import { insertIfAbsent } from '../payments/insert-if-absent.js';
import { paymentBlocked } from '../payments/payment-batches.js';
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

  /** Một thông báo khi đơn lần đầu đủ điều kiện chuẩn bị, ghi trong giao dịch xác nhận. */
  async notifyReady(manager: EntityManager, order: RetailOrder) {
    await this.notifications.notify(manager, await farmOperators(manager, order.artisanId), {
      type: 'retail_order.confirmed',
      title: `Đơn lẻ ${order.code} cần chuẩn bị`,
      link: `/quan-ly/don-ban-le/${order.id}`,
    });
  }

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
    reason: string | null = null,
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
      reason,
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
        orders.some((order) => order.status !== 'pending_payment') ||
        (await paymentBlocked(
          manager,
          { retailCheckoutGroupId: intent.retailCheckoutGroupId },
          true,
        ));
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
        const group = await manager.findOneByOrFail(RetailCheckoutGroup, {
          id: intent.retailCheckoutGroupId,
        });
        await this.notifications.notify(manager, [group.buyerId], {
          type: 'payment.retail_refund_pending',
          title: 'Khoản chuyển cho đơn lẻ đang chờ đối soát hoàn',
          body: 'Khoản tiền này chưa được ghi nhận cho đơn. Vui lòng kiểm tra thông tin hoàn tiền trước khi chuyển thêm.',
          link: '/tai-khoan?muc=hoan-tien',
        });
        await this.notifications.notifyAdmins(
          manager,
          {
            type: 'payment.retail_refund_pending',
            title: 'Thanh toán bán lẻ cần đối soát hoàn',
            link: '/quan-tri/tai-chinh?muc=hoan-tien',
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
        await this.notifyReady(manager, order);
      }
      return { id: transaction.id, duplicate: false, refundPending: false };
    });
  }

  /**
   * Ghi nhận tiền thu hộ vào ký quỹ. Đơn mới chỉ gọi lúc quyết toán (`complete`), vì trước đó người giao
   * mới cầm tiền mặt; đơn cũ đã có `hold` từ lúc bàn giao thì `complete` dùng lại bút toán đó.
   */
  async captureCod(manager: EntityManager, order: RetailOrderRow, actorId: string | null) {
    const gross = BigInt(order.totalVnd);
    await this.escrow.wallet(manager, order.artisanId);
    await this.addPendingEscrow(manager, order.artisanId, order.totalVnd);
    await this.entry(manager, order.id, 'hold', gross, gross, actorId);
  }

  /** Số ký quỹ đơn đang giữ theo bút toán mới nhất. */
  private async held(manager: EntityManager, orderId: string): Promise<bigint> {
    const last = await manager.findOne(EscrowLedgerEntry, {
      select: { balanceAfterVnd: true },
      where: { retailOrderId: orderId },
      order: { sequence: 'DESC' },
    });
    return BigInt(last?.balanceAfterVnd ?? 0);
  }

  /** Đóng băng đúng số đang giữ: đơn thu hộ chưa quyết toán thì là 0. */
  async freeze(manager: EntityManager, order: RetailOrderRow, actorId: string) {
    const held = await this.held(manager, order.id);
    await this.entry(manager, order.id, 'freeze', held, held, actorId);
  }

  /** Hủy đơn đã trả trước: rút khỏi ký quỹ và đưa toàn bộ vào hàng chờ hoàn, không thu phí sàn. */
  async refundCancelled(manager: EntityManager, order: RetailOrderRow, actorId: string | null) {
    const gross = BigInt(order.totalVnd);
    if ((await this.held(manager, order.id)) !== gross)
      throw conflict('Ký quỹ của đơn chưa đủ.', 'ESCROW_MISMATCH');
    await this.escrow.wallet(manager, order.artisanId);
    await this.addPendingEscrow(manager, order.artisanId, (-gross).toString());
    await this.refundBuyer(manager, order, gross, 0n, actorId);
    await this.notifications.notifyAdmins(
      manager,
      {
        type: 'payment.retail_refund_pending',
        title: `Đơn ${order.code} đã hủy, cần chuyển tiền hoàn`,
        link: '/quan-tri/tai-chinh',
      },
      FINANCE_ROLES,
    );
  }

  private async refundBuyer(
    manager: EntityManager,
    order: RetailOrderRow,
    amount: bigint,
    balance: bigint,
    actorId: string | null,
  ) {
    const payment = await manager.insert(PaymentTransaction, {
      retailCheckoutGroupId: order.checkoutGroupId,
      provider: order.paymentMethod,
      type: 'refund',
      status: 'refund_pending',
      amountVnd: amount.toString(),
      paymentRef: 'VBLOOM-' + order.code,
      actorId,
    });
    await this.entry(
      manager,
      order.id,
      'refund_buyer',
      amount,
      balance,
      actorId,
      (payment.identifiers[0] as { id: string }).id,
    );
  }

  async complete(
    manager: EntityManager,
    order: RetailOrderRow,
    actorId: string | null,
    refund = 0n,
  ) {
    const gross = BigInt(order.totalVnd);
    const cod = order.paymentMethod === 'cod';
    if (cod) {
      const captured = await manager.existsBy(EscrowLedgerEntry, {
        retailOrderId: order.id,
        entryType: 'hold',
      });
      if (!captured) await this.captureCod(manager, order, actorId);
    }
    // Khiếu nại ghi `freeze` trước khi thu hộ được ghi nhận, nên đơn thu hộ đối chiếu theo `hold` vừa có.
    if (!cod && (await this.held(manager, order.id)) !== gross)
      throw conflict('Ký quỹ của đơn chưa đủ.', 'ESCROW_MISMATCH');
    const split = settlement(gross, refund, order.commissionBps);
    // Đơn thu hộ: nhà vườn đã cầm đủ tiền mặt, nên ví chỉ còn lại phần phí sàn (và tiền hoàn) phải trừ.
    const cash = cod ? gross : 0n;
    await this.escrow.wallet(manager, order.artisanId);
    await this.escrow.adjustWallet(manager, order.artisanId, {
      pending: -gross,
      available: split.net - cash,
    });
    if (order.status === 'disputed')
      await this.entry(manager, order.id, 'unfreeze', gross, gross, actorId);
    if (refund > 0n) await this.refundBuyer(manager, order, refund, gross - refund, actorId);
    await this.entry(manager, order.id, 'commission', split.commission, split.net, actorId);
    await this.entry(manager, order.id, 'release_farm', split.net, 0n, actorId);
    // Ghi sau cùng để số dư ký quỹ mới nhất của đơn vẫn là 0.
    if (cash > 0n) await this.entry(manager, order.id, 'adjustment', cash, 0n, actorId);
    const complete = refund < gross;
    if (complete)
      await manager.update(RetailOrder, { id: order.id }, { completedAt: this.clock.now() });
    await this.transition(manager, order, complete ? 'completed' : 'refunded', actorId);
  }
}
