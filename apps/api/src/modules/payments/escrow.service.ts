import { allocationSubtotal } from './money.js';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { conflict } from '../../common/http.js';
import type { Allocation, Order } from '../orders/order.entities.js';
import { halfUp, settlement, splitByWeight, subtotal } from './money.js';
import { EscrowLedgerEntry, FarmWallet, PaymentTransaction } from './payments.entities.js';

export interface Wallet {
  artisanId: string;
  pendingEscrowVnd: string;
  availableBalanceVnd: string;
  totalWithdrawnVnd: string;
  version: number;
}

type EntryType =
  'hold' | 'freeze' | 'unfreeze' | 'release_farm' | 'commission' | 'refund_buyer' | 'adjustment';

@Injectable()
export class EscrowService {
  /** Tạo ví nếu chưa có rồi khóa dòng ví (khóa ghi) đến hết giao dịch hiện tại. */
  async wallet(manager: EntityManager, artisanId: string): Promise<Wallet> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(FarmWallet)
      .values({ artisanId })
      .orIgnore()
      .execute();
    return manager.findOneOrFail(FarmWallet, {
      where: { artisanId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /**
   * Cộng (hoặc trừ, nếu số âm) vào các số dư của ví và tăng `version` trong một câu lệnh; số tiền là chuỗi/BigInt
   * nên không mất chính xác. Người gọi phải đã khóa ví bằng {@link wallet} trong cùng giao dịch.
   */
  async adjustWallet(
    manager: EntityManager,
    artisanId: string,
    delta: { pending?: bigint | string; available?: bigint | string; withdrawn?: bigint | string },
  ) {
    const quote = (column: string) => manager.connection.driver.escape(column);
    const set: Record<string, () => string> = { version: () => `${quote('version')} + 1` };
    const parameters: Record<string, string> = {};
    const add = (key: string, column: keyof FarmWallet, amount?: bigint | string) => {
      if (amount === undefined) return;
      parameters[key] = BigInt(amount).toString();
      set[column] = () => `${quote(column)} + :${key}`;
    };
    add('pendingDelta', 'pendingEscrowVnd', delta.pending);
    add('availableDelta', 'availableBalanceVnd', delta.available);
    add('withdrawnDelta', 'totalWithdrawnVnd', delta.withdrawn);
    await manager
      .createQueryBuilder()
      .update(FarmWallet)
      .set(set)
      .where({ artisanId })
      .setParameters(parameters)
      .execute();
  }

  async balance(manager: EntityManager, allocationId: string): Promise<bigint> {
    const row = await manager.findOne(EscrowLedgerEntry, {
      select: { balanceAfterVnd: true },
      where: { allocationId },
      order: { sequence: 'DESC' },
    });
    return BigInt(row?.balanceAfterVnd ?? 0);
  }

  private async entry(
    manager: EntityManager,
    allocation: Allocation,
    kind: EntryType,
    amount: bigint,
    balance: bigint,
    key: string,
    actorId: string | null,
    paymentId: string | null = null,
  ) {
    await manager.insert(EscrowLedgerEntry, {
      orderId: allocation.orderId,
      allocationId: allocation.id,
      paymentId,
      entryType: kind,
      amountVnd: amount.toString(),
      balanceAfterVnd: balance.toString(),
      actorId,
      idempotencyKey: key,
    });
  }

  async capture(
    manager: EntityManager,
    allocations: Allocation[],
    amount: bigint,
    paymentId: string,
    actorId: string | null,
  ) {
    // Khóa ví theo thứ tự cố định vì đơn khác nhau có thể cùng hai nhà vườn.
    const sorted = allocations.toSorted(
      (a, b) => a.artisanId.localeCompare(b.artisanId) || a.id.localeCompare(b.id),
    );
    const balances: bigint[] = [];
    for (const allocation of sorted) balances.push(await this.balance(manager, allocation.id));
    const parts = splitByWeight(
      amount,
      sorted.map((a, i) => allocationSubtotal(a) - balances[i]!),
    );
    for (const [i, allocation] of sorted.entries()) {
      const part = parts[i]!;
      if (part === 0n) continue;
      await this.wallet(manager, allocation.artisanId);
      await this.adjustWallet(manager, allocation.artisanId, { pending: part });
      await this.entry(
        manager,
        allocation,
        'hold',
        part,
        balances[i]! + part,
        `hold:${paymentId}:${allocation.id}`,
        actorId,
        paymentId,
      );
    }
  }

  /** `round` > 1 khi khiếu nại được mở lại: khóa sổ phải khác lần đóng băng trước. */
  async freeze(
    manager: EntityManager,
    allocation: Allocation,
    disputeId: string,
    actorId: string | null,
    round = 1,
  ) {
    const held = await this.balance(manager, allocation.id);
    const key = round > 1 ? `freeze:${disputeId}:${round}` : `freeze:${disputeId}`;
    await this.entry(manager, allocation, 'freeze', held, held, key, actorId);
  }

  async unfreeze(
    manager: EntityManager,
    allocation: Allocation,
    disputeId: string,
    actorId: string,
    round = 1,
  ) {
    const held = await this.balance(manager, allocation.id);
    const key = round > 1 ? `unfreeze:${disputeId}:${round}` : `unfreeze:${disputeId}`;
    await this.entry(manager, allocation, 'unfreeze', held, held, key, actorId);
  }

  async release(
    manager: EntityManager,
    order: Order,
    allocation: Allocation,
    refund: bigint,
    actorId: string | null,
  ) {
    const held = await this.balance(manager, allocation.id);
    const gross = allocationSubtotal(allocation);
    if (held !== gross || refund > held)
      throw conflict('Ký quỹ của phần hàng chưa đủ.', 'ESCROW_MISMATCH');
    const split = settlement(gross, refund, order.commissionBps);
    await this.wallet(manager, allocation.artisanId);
    await this.adjustWallet(manager, allocation.artisanId, {
      pending: -gross,
      available: split.net,
    });
    if (refund > 0n) {
      await this.refund(
        manager,
        allocation,
        refund,
        held - refund,
        actorId,
        `settlement:${allocation.id}`,
      );
    }
    await this.entry(
      manager,
      allocation,
      'commission',
      split.commission,
      split.net,
      `commission:${allocation.id}`,
      actorId,
    );
    await this.entry(
      manager,
      allocation,
      'release_farm',
      split.net,
      0n,
      `release:${allocation.id}`,
      actorId,
    );
    return split;
  }

  private async refund(
    manager: EntityManager,
    allocation: Allocation,
    amount: bigint,
    balance: bigint,
    actorId: string | null,
    key: string,
  ) {
    const payment = await manager.save(
      manager.create(PaymentTransaction, {
        orderId: allocation.orderId,
        provider: 'manual_bank',
        type: 'refund',
        status: 'refund_pending',
        amountVnd: amount.toString(),
        paymentRef: `REFUND-${allocation.id}`,
        actorId,
      }),
    );
    await this.entry(
      manager,
      allocation,
      'refund_buyer',
      amount,
      balance,
      `refund:${key}`,
      actorId,
      payment.id,
    );
  }

  async refundCancelled(manager: EntityManager, allocation: Allocation, actorId: string | null) {
    const held = await this.balance(manager, allocation.id);
    if (held === 0n) return;
    await this.wallet(manager, allocation.artisanId);
    await this.adjustWallet(manager, allocation.artisanId, { pending: -held });
    await this.refund(manager, allocation, held, 0n, actorId, `cancel:${allocation.id}`);
  }

  async reallocate(
    manager: EntityManager,
    from: Allocation,
    to: Allocation,
    movedQty: number,
    originalQty: number,
    actorId: string,
  ) {
    const held = await this.balance(manager, from.id);
    const previousGross = subtotal(movedQty, from.unitPrice);
    const nextGross = subtotal(to.quantity, to.unitPrice);
    const move = splitByWeight(held, [
      previousGross,
      subtotal(originalQty - movedQty, from.unitPrice),
    ])[0]!;
    const retained = nextGross < previousGross ? halfUp(move, nextGross, previousGross) : move;
    if (move === 0n) return;
    for (const artisanId of [from.artisanId, to.artisanId].sort())
      await this.wallet(manager, artisanId);
    await this.adjustWallet(manager, from.artisanId, { pending: -move });
    await this.adjustWallet(manager, to.artisanId, { pending: retained });
    await this.entry(
      manager,
      from,
      'adjustment',
      retained,
      held - retained,
      `reallocate-out:${to.id}`,
      actorId,
    );
    await this.entry(
      manager,
      to,
      'adjustment',
      retained,
      retained,
      `reallocate-in:${to.id}`,
      actorId,
    );
    if (move > retained)
      await this.refund(
        manager,
        from,
        move - retained,
        held - move,
        actorId,
        `reallocate:${to.id}`,
      );
  }
}
