import { allocationSubtotal } from './money.js';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { conflict } from '../../common/http.js';
import type { Allocation, Order } from '../orders/order.entities.js';
import { halfUp, settlement, splitByWeight, subtotal } from './money.js';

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
  async wallet(manager: EntityManager, artisanId: string): Promise<Wallet> {
    await manager.query(
      'INSERT INTO farm_wallets ("artisanId") VALUES ($1) ON CONFLICT DO NOTHING',
      [artisanId],
    );
    const [row] = await manager.query<Wallet[]>(
      'SELECT * FROM farm_wallets WHERE "artisanId" = $1 FOR UPDATE',
      [artisanId],
    );
    return row!;
  }

  async balance(manager: EntityManager, allocationId: string): Promise<bigint> {
    const [row] = await manager.query<{ balanceAfterVnd: string }[]>(
      'SELECT "balanceAfterVnd" FROM escrow_ledger WHERE "allocationId" = $1 ORDER BY sequence DESC LIMIT 1',
      [allocationId],
    );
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
    await manager.query(
      `INSERT INTO escrow_ledger ("orderId","allocationId","paymentId","entryType","amountVnd","balanceAfterVnd","actorId","idempotencyKey")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        allocation.orderId,
        allocation.id,
        paymentId,
        kind,
        amount.toString(),
        balance.toString(),
        actorId,
        key,
      ],
    );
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
      await manager.query(
        `UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" + $2, version = version + 1 WHERE "artisanId" = $1`,
        [allocation.artisanId, part.toString()],
      );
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

  async freeze(manager: EntityManager, allocation: Allocation, disputeId: string, actorId: string) {
    const held = await this.balance(manager, allocation.id);
    await this.entry(manager, allocation, 'freeze', held, held, `freeze:${disputeId}`, actorId);
  }

  async unfreeze(
    manager: EntityManager,
    allocation: Allocation,
    disputeId: string,
    actorId: string,
  ) {
    const held = await this.balance(manager, allocation.id);
    await this.entry(manager, allocation, 'unfreeze', held, held, `unfreeze:${disputeId}`, actorId);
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
    await manager.query(
      `UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" - $2,
         "availableBalanceVnd" = "availableBalanceVnd" + $3, version = version + 1 WHERE "artisanId" = $1`,
      [allocation.artisanId, gross.toString(), split.net.toString()],
    );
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
    const [payment] = await manager.query<{ id: string }[]>(
      `INSERT INTO payment_transactions ("orderId",provider,type,status,"amountVnd","paymentRef","actorId")
       VALUES ($1,'manual_bank','refund','refund_pending',$2,$3,$4) RETURNING id`,
      [allocation.orderId, amount.toString(), `REFUND-${allocation.id}`, actorId],
    );
    await this.entry(
      manager,
      allocation,
      'refund_buyer',
      amount,
      balance,
      `refund:${key}`,
      actorId,
      payment!.id,
    );
  }

  async refundCancelled(manager: EntityManager, allocation: Allocation, actorId: string | null) {
    const held = await this.balance(manager, allocation.id);
    if (held === 0n) return;
    await this.wallet(manager, allocation.artisanId);
    await manager.query(
      'UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" - $2, version = version + 1 WHERE "artisanId" = $1',
      [allocation.artisanId, held.toString()],
    );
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
    await manager.query(
      'UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" - $2, version = version + 1 WHERE "artisanId" = $1',
      [from.artisanId, move.toString()],
    );
    await manager.query(
      'UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" + $2, version = version + 1 WHERE "artisanId" = $1',
      [to.artisanId, retained.toString()],
    );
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
