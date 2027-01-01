import { In, type EntityManager } from 'typeorm';
import { Allocation } from '../orders/order.entities.js';
import { EscrowLedgerEntry } from './payments.entities.js';
import { allocationSubtotal } from './money.js';

/** Cùng quy tắc với outstanding. Đọc số dư cuối theo phần để nhắc đúng việc mà không lộ tiền của hộ khác. */
export async function orderBalances(manager: EntityManager, orderIds: string[]) {
  const result = new Map<string, bigint>();
  if (!orderIds.length) return result;
  const parts = await manager.find(Allocation, {
    where: {
      orderId: In([...new Set(orderIds)]),
      status: In(['pending', 'in_production', 'packed', 'in_transit', 'delivered', 'disputed']),
    },
    select: { id: true, orderId: true, quantity: true, valuationVnd: true, unitPrice: true },
  });
  if (!parts.length) return result;
  const query = manager.createQueryBuilder(EscrowLedgerEntry, 'ledger');
  const latest = query
    .subQuery()
    .select('MAX(lastEntry.sequence)')
    .from(EscrowLedgerEntry, 'lastEntry')
    .where('lastEntry.allocationId = ledger.allocationId')
    .getQuery();
  const balances = await query
    .select(['ledger.id', 'ledger.allocationId', 'ledger.balanceAfterVnd'])
    .where('ledger.allocationId IN (:...parts)', { parts: parts.map((p) => p.id) })
    .andWhere('ledger.sequence = ' + latest)
    .getMany();
  const held = new Map(balances.map((l) => [l.allocationId, BigInt(l.balanceAfterVnd)]));
  for (const part of parts)
    result.set(
      part.orderId,
      (result.get(part.orderId) ?? 0n) + allocationSubtotal(part) - (held.get(part.id) ?? 0n),
    );
  return result;
}
