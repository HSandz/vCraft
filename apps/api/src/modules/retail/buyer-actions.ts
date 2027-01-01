import type { EntityManager } from 'typeorm';
import { vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Allocation, AllocationBatch, Order } from '../orders/order.entities.js';
import { quantityTotals } from '../orders/delivery-items.js';
import { receiptWaiting } from '../payments/bank-receipts.js';
import { orderBalances } from '../payments/order-balances.js';
import { wholesaleMilestones } from '../payments/money.js';
import { PaymentTransaction } from '../payments/payments.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { TourBooking, TourExperience, TourSlot } from '../tourism/tourism.entities.js';
import { fitsVisit, hasSlotEnded } from '../tourism/tourism-rules.js';
import { Batch } from '../traceability/traceability.entities.js';
import { RetailOrder, RetailOrderItem } from './retail.entities.js';
import { deliveryOverdue, promisedDeliveryEnd } from './retail-rules.js';

interface Entry {
  id: string;
  code: string;
  title: string;
}
interface Payment extends Entry {
  kind: 'wholesale' | 'retail' | 'tour';
  amountVnd: string;
  dueAt: Date | null;
  count: number;
}

/** Việc của khách được tính theo đúng đối tượng chạy hạn: phần giao, nhóm thanh toán hoặc vé. */
export async function buyerActions(manager: EntityManager, userId: string, now: Date) {
  const inspected = await manager
    .createQueryBuilder(Allocation, 'a')
    .innerJoin(Order, 'o', 'o.id = a.orderId')
    .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
    .innerJoin(ArtisanProfile, 'f', 'f.id = a.artisanId')
    .select('o.id', 'id')
    .addSelect('q.title', 'title')
    .addSelect('q.code', 'code')
    .addSelect('q.unit', 'unit')
    .addSelect('a.id', 'allocationId')
    .addSelect('a.inspectionEndsAt', 'dueAt')
    .addSelect('f.name', 'farmName')
    .addSelect('a.quantity', 'quantity')
    .addSelect('a.deliveredQty', 'deliveredQty')
    .addSelect('a.deliveredItems', 'deliveredItems')
    .addSelect('a.contractSnapshot', 'contractSnapshot')
    .where('q.buyerId = :userId', { userId })
    .andWhere("a.status = 'delivered' AND (o.status IS NOT NULL OR a.receivedAt IS NULL)")
    .orderBy('a.inspectionEndsAt')
    .addOrderBy('a.id')
    .getRawMany<
      Entry &
        Pick<Allocation, 'quantity' | 'deliveredQty' | 'contractSnapshot' | 'deliveredItems'> & {
          allocationId: string;
          dueAt: Date | null;
          farmName: string;
          unit: string;
        }
    >();
  const wholesaleDeliveries = inspected.map((row) => ({
    id: row.id,
    allocationId: row.allocationId,
    status: 'delivered',
    title: row.title,
    code: row.code,
    dueAt: row.dueAt,
    farmName: row.contractSnapshot?.farmName ?? row.farmName,
    unitTotals: quantityTotals(row, row.unit, true),
  }));

  const ready = manager
    .createQueryBuilder(Allocation, 'part')
    .select('1')
    .where('part.orderId = o.id')
    .andWhere("part.status IN ('packed','in_transit')")
    .getQuery();
  const revoked = manager
    .createQueryBuilder(AllocationBatch, 'link')
    .innerJoin(Allocation, 'a', 'a.id = link.allocationId')
    .innerJoin(Batch, 'b', 'b.id = link.batchId')
    .select('1')
    .where(
      "a.orderId = o.id AND a.status IN ('pending','in_production','packed','in_transit') AND b.status = 'revoked'",
    )
    .getQuery();
  // Một biên lai nộp đúng hạn vẫn chờ tài chính trả lời sau hạn cọc hoặc sau khi đơn bị hủy.
  const proofQuery = manager
    .createQueryBuilder(PaymentTransaction, 'payment')
    .innerJoin(Order, 'o', 'o.id = payment.orderId')
    .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId');
  const waiting = await proofQuery
    .select('o.id', 'id')
    .addSelect('q.code', 'code')
    .addSelect('q.title', 'title')
    .addSelect('payment.type', 'type')
    .where('q.buyerId = :userId', { userId })
    .andWhere(receiptWaiting(proofQuery, 'payment'))
    .orderBy('payment.createdAt')
    .addOrderBy('payment.id')
    .getRawMany<Entry & Pick<PaymentTransaction, 'type'>>();
  const receipts = [
    ...new Map(waiting.map(({ id, code, title }) => [id, { id, code, title }])).values(),
  ];
  const waitingDeposits = new Set(
    waiting.filter((p) => p.type === 'deposit' || p.type === 'full').map((p) => p.id),
  );
  const waitingBalances = new Set(
    waiting.filter((p) => p.type === 'balance' || p.type === 'top_up').map((p) => p.id),
  );
  const orders = manager
    .createQueryBuilder(Order, 'o')
    .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId');
  const pending = await orders
    .select('o.id', 'id')
    .addSelect('q.code', 'code')
    .addSelect('q.title', 'title')
    .addSelect('o.status', 'status')
    .addSelect('o.totalValue', 'gross')
    .addSelect('o.depositBps', 'bps')
    .addSelect('o.depositDueAt', 'dueAt')
    .where('q.buyerId = :userId', { userId })
    .andWhere(
      `((o.status = 'awaiting_deposit' AND (o.depositDueAt IS NULL OR o.depositDueAt > :now)) OR (o.status IN ('in_production','disputed') AND EXISTS (${ready})))`,
      { now },
    )
    .andWhere(`NOT EXISTS (${revoked})`)
    .orderBy('o.depositDueAt')
    .addOrderBy('o.id')
    .getRawMany<
      Entry & {
        status: string;
        gross: string;
        bps: number;
        dueAt: Date | null;
      }
    >();
  const deposits = pending
    .filter((o) => !waitingDeposits.has(o.id) && o.status === 'awaiting_deposit')
    .map((o) => ({
      id: o.id,
      title: o.title,
      code: o.code,
      dueAt: o.dueAt,
      status: o.status,
      amountVnd: wholesaleMilestones(BigInt(o.gross), o.bps).deposit.toString(),
      payUpfront: o.bps === 10000,
    }));
  const packed = pending.filter(
    (o) => !waitingBalances.has(o.id) && o.status !== 'awaiting_deposit',
  );
  const balances = await orderBalances(
    manager,
    packed.map((o) => o.id),
  );
  const payments: Payment[] = [];
  for (const row of packed) {
    const remaining = balances.get(row.id) ?? 0n;
    if (remaining > 0n)
      payments.push({
        id: row.id,
        code: row.code,
        title: row.title,
        kind: 'wholesale',
        dueAt: null,
        amountVnd: String(remaining),
        count: 1,
      });
  }

  const openRetail = await manager
    .createQueryBuilder(RetailOrder, 'r')
    .innerJoin(ArtisanProfile, 'f', 'f.id = r.artisanId')
    .leftJoin(
      PaymentTransaction,
      'pt',
      "pt.retailCheckoutGroupId = r.checkoutGroupId AND pt.status = 'initiated'",
    )
    .select('r.id', 'id')
    .addSelect('r.code', 'code')
    .addSelect('f.name', 'title')
    .addSelect('r.status', 'status')
    .addSelect('r.createdAt', 'createdAt')
    .addSelect('r.timeSlot', 'timeSlot')
    .addSelect('r.checkoutGroupId', 'groupId')
    .addSelect('pt.expiresAt', 'dueAt')
    .addSelect('pt.amountVnd', 'amountVnd')
    .addSelect(
      (q) =>
        q
          .select('1')
          .from(RetailOrderItem, 'line')
          .innerJoin(Batch, 'lot', 'lot.id = line.batchId')
          .where("line.retailOrderId = r.id AND lot.status = 'revoked'")
          .limit(1),
      'revoked',
    )
    .where('r.buyerId = :userId', { userId })
    .andWhere(
      "((r.status = 'pending_payment' AND r.paymentExpiresAt > :now AND pt.expiresAt > :now) OR (r.status = 'in_transit' AND r.reportedMissingAt IS NULL))",
      { now },
    )
    .orderBy('pt.expiresAt')
    .addOrderBy('r.id')
    .getRawMany<
      Entry & {
        status: string;
        createdAt: Date;
        timeSlot: string;
        groupId: string;
        dueAt: Date;
        amountVnd: string;
        revoked: number | null;
      }
    >();
  const groups = new Map<string, Payment>();
  const blocked = new Set(openRetail.filter((o) => o.revoked).map((o) => o.groupId));
  for (const row of openRetail) {
    if (row.status !== 'pending_payment' || blocked.has(row.groupId)) continue;
    const group = groups.get(row.groupId);
    if (group) group.count += 1;
    else
      groups.set(row.groupId, {
        kind: 'retail',
        id: row.id,
        code: row.code,
        title: row.title,
        amountVnd: row.amountVnd,
        dueAt: row.dueAt,
        count: 1,
      });
  }
  payments.push(...groups.values());
  const overdueDeliveries = openRetail
    .filter((o) => o.status === 'in_transit' && deliveryOverdue(o, now))
    .map((o) => ({
      id: o.id,
      code: o.code,
      title: o.title,
      dueAt: promisedDeliveryEnd(o.createdAt, o.timeSlot),
    }));
  const heldTours = await manager
    .createQueryBuilder(TourBooking, 'b')
    .innerJoin(TourExperience, 'e', 'e.id = b.experienceId')
    .innerJoin(TourSlot, 's', 's.id = b.slotId')
    .select('b.id', 'id')
    .addSelect('b.code', 'code')
    .addSelect('e.title', 'title')
    .addSelect('b.paymentExpiresAt', 'dueAt')
    .addSelect('b.totalVnd', 'amountVnd')
    .addSelect('s.visitDate', 'visitDate')
    .addSelect('e.durationMinutes', 'durationMinutes')
    .addSelect('s.startTime', 'startTime')
    .addSelect('s.endTime', 'endTime')
    .where('b.buyerId = :userId', { userId })
    .andWhere("b.status = 'pending_payment' AND b.paymentExpiresAt > :now", { now })
    .andWhere('s.visitDate >= :today', { today: vnDate(now) })
    .orderBy('b.paymentExpiresAt')
    .addOrderBy('b.id')
    .getRawMany<
      Entry & {
        dueAt: Date;
        amountVnd: string;
        visitDate: Date | string;
        durationMinutes: number;
        startTime: string;
        endTime: string;
      }
    >();
  for (const { visitDate, startTime, endTime, durationMinutes, ...ticket } of heldTours) {
    if (
      fitsVisit({ startTime, endTime }, durationMinutes) &&
      !hasSlotEnded(visitDate, endTime, now)
    )
      payments.push({ ...ticket, kind: 'tour', count: 1 });
  }
  payments.sort(
    (a, b) =>
      (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) ||
      a.id.localeCompare(b.id),
  );
  return {
    deposits,
    wholesaleDeliveries,
    payments,
    receipts,
    overdueDeliveries,
    actionCount:
      deposits.length + wholesaleDeliveries.length + payments.length + overdueDeliveries.length,
  };
}
