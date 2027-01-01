import { In, type EntityManager } from 'typeorm';
import { vnDate, vnEndOfDay } from '../../common/dates.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Shipment } from '../logistics/logistics.entities.js';
import { orderBalances } from '../payments/order-balances.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailOrder, RetailOrderItem } from '../retail/retail.entities.js';
import { promisedDeliveryEnd } from '../retail/retail-rules.js';
import { TourBooking, TourSlot, TourExperience } from '../tourism/tourism.entities.js';
import { vnSlotTimestamp } from '../tourism/tourism-rules.js';
import { Batch } from '../traceability/traceability.entities.js';
import { quantityTotals } from './delivery-items.js';
import { Allocation, Order } from './order.entities.js';
import { deliveryHold, listDeliveryLots, replacementHold } from './delivery-readiness.js';
import { isLate } from './plan-rules.js';

type Action =
  | 'deposit'
  | 'balance'
  | 'revoked'
  | 'external'
  | 'ready'
  | 'dispatch'
  | 'handoff'
  | 'check_in'
  | 'prepare'
  | 'missing'
  | 'harvest'
  | 'scheduled'
  | 'replacement_expired'
  | 'coordinate';
interface Operation {
  id: string;
  kind: 'shipment' | 'retail' | 'tour' | 'wholesale';
  orderId?: string;
  code: string;
  title: string;
  action: Action;
  state: 'action' | 'waiting' | 'moving' | 'issue';
  dueAt: Date;
  dueKind?: 'replacement' | 'commitment' | 'scheduled';
  late: boolean;
}

/** Phần việc chỉ còn trong hàng chờ lập chuyến nếu còn lượng chưa xếp. Mỗi chuyến có hạn và người thực hiện riêng. */
export async function farmOperations(manager: EntityManager, artisanId: string, now: Date) {
  const today = vnDate(now);
  const jobs: Operation[] = [];
  const active = await manager.find(Allocation, {
    where: {
      artisanId,
      status: In(['pending', 'in_production', 'packed', 'in_transit', 'disputed']),
    },
    order: { committedOn: 'ASC', createdAt: 'ASC', id: 'ASC' },
  });
  const allocationIds = active.map((p) => p.id);
  const orders = active.length
    ? await manager.find(Order, {
        select: { id: true, requestId: true, status: true },
        where: { id: In(active.map((p) => p.orderId)) },
      })
    : [];
  const requests = orders.length
    ? await manager.find(QuotationRequest, {
        select: { id: true, code: true, title: true, unit: true, receiveMethod: true },
        where: { id: In(orders.map((o) => o.requestId)) },
      })
    : [];
  const trips = active.length
    ? await manager.find(Shipment, {
        select: {
          id: true,
          allocationId: true,
          status: true,
          mode: true,
          scheduledOn: true,
          timeSlot: true,
          plannedQty: true,
          items: true,
          shipperId: true,
          replacementDisputeId: true,
        },
        where: { allocationId: In(allocationIds), status: In(['planned', 'in_transit']) },
      })
    : [];
  const lots = await listDeliveryLots(manager, allocationIds);
  const replacements = trips.flatMap((t) =>
    t.replacementDisputeId ? [t.replacementDisputeId] : [],
  );
  const deadlines = new Map(
    (replacements.length
      ? await manager.find(Dispute, {
          where: { id: In(replacements) },
          select: { id: true, replacementDueAt: true },
        })
      : []
    ).map((row) => [row.id, row.replacementDueAt]),
  );
  const balances = await orderBalances(
    manager,
    active
      .filter((p) => ['packed', 'in_transit', 'disputed'].includes(p.status))
      .map((p) => p.orderId),
  );
  const items = active.flatMap((a) => {
    const order = orders.find((o) => o.id === a.orderId);
    const request = requests.find((q) => q.id === order?.requestId);
    if (!order || !request || ['cancelled', 'completed'].includes(order.status ?? '')) return [];
    const title = request.title ?? '',
      code = request.code;
    const common = { orderId: order.id, title, code };
    const dueAt = vnEndOfDay(a.committedOn);
    const late = isLate(a, today);
    const linked = lots.get(a.id) ?? [];
    const revoked = a.status !== 'disputed' && linked.some((l) => l.status === 'revoked');
    const waiting = order.status === 'awaiting_deposit';
    const owing = (balances.get(order.id) ?? 0n) > 0n;
    if (revoked || waiting) {
      jobs.push({
        ...common,
        kind: 'wholesale',
        id: a.id,
        action: revoked ? 'revoked' : 'deposit',
        state: revoked ? 'issue' : 'waiting',
        late,
        dueAt,
      });
      return [];
    }
    let remaining = a.quantity - (a.deliveredQty ?? 0);
    for (const trip of trips.filter((t) => t.allocationId === a.id)) {
      if (!trip.replacementDisputeId) remaining -= trip.plannedQty;
      const deadline = trip.replacementDisputeId
        ? (deadlines.get(trip.replacementDisputeId) ?? null)
        : null;
      const end =
        deadline ??
        (trip.scheduledOn
          ? vnSlotTimestamp(trip.scheduledOn, trip.timeSlot.split('-')[1]!)
          : dueAt);
      const moving = trip.status === 'in_transit';
      const hold = trip.replacementDisputeId
        ? replacementHold(linked, deadline, now)
        : deliveryHold(a, linked, trip.items, today);
      const upcoming = !moving && !!trip.scheduledOn && trip.scheduledOn > today;
      const external = !!trip.shipperId;
      const blocked = !moving && owing;
      let action: Action;
      if (hold?.code === 'REPLACEMENT_EXPIRED') action = 'replacement_expired';
      else if (hold?.code === 'BATCH_REVOKED') action = 'revoked';
      else if (blocked) action = 'balance';
      else if (external) action = 'external';
      else if (hold) action = 'harvest';
      else if (upcoming) action = 'scheduled';
      else if (moving) action = 'handoff';
      else action = trip.mode === 'pickup' ? 'ready' : 'dispatch';
      jobs.push({
        ...common,
        kind: 'shipment',
        id: trip.id,
        dueAt: end,
        dueKind: deadline ? 'replacement' : trip.scheduledOn ? 'scheduled' : 'commitment',
        late: end < now,
        state:
          action === 'revoked' || action === 'replacement_expired'
            ? 'issue'
            : blocked || external || hold || upcoming
              ? 'waiting'
              : moving
                ? 'moving'
                : 'action',
        action,
      });
    }
    if (a.status === 'disputed' || remaining <= 0) return [];
    if (
      ['packed', 'in_transit'].includes(a.status) &&
      ['cooperative_cold_truck', '3pl'].includes(request.receiveMethod ?? '')
    ) {
      jobs.push({
        ...common,
        kind: 'wholesale',
        id: a.id,
        action: 'coordinate',
        state: 'waiting',
        late,
        dueAt,
      });
      return [];
    }
    return [
      {
        ...common,
        id: a.id,
        status: a.status,
        quantity: a.quantity,
        unit: request.unit,
        committedOn: a.committedOn,
        late,
        unitTotals: quantityTotals(a, request.unit ?? ''),
        inspectionEndsAt: a.inspectionEndsAt,
      },
    ];
  });
  const retail = await manager.find(RetailOrder, {
    select: {
      id: true,
      code: true,
      status: true,
      reportedMissingAt: true,
      createdAt: true,
      timeSlot: true,
    },
    where: { artisanId, status: In(['confirmed', 'preparing', 'in_transit']) },
  });
  const lines = retail.length
    ? await manager
        .createQueryBuilder(RetailOrderItem, 'i')
        .leftJoin(Batch, 'b', 'b.id = i.batchId')
        .select('i.retailOrderId', 'id')
        .addSelect('i.titleSnapshot', 'title')
        .addSelect('b.status', 'status')
        .addSelect('(b.harvestedQty IS NULL AND b.expectedHarvestOn > :today)', 'future')
        .where('i.retailOrderId IN (:...ids)', { ids: retail.map((r) => r.id), today })
        .orderBy('i.id')
        .getRawMany<{ id: string; title: string; status: string | null; future: boolean }>()
    : [];
  for (const row of retail) {
    const details = lines.filter((l) => l.id === row.id);
    const dueAt = promisedDeliveryEnd(row.createdAt, row.timeSlot);
    const late = dueAt < now;
    const action = details.some((l) => l.status === 'revoked')
      ? 'revoked'
      : row.reportedMissingAt
        ? 'missing'
        : row.status === 'confirmed'
          ? 'prepare'
          : details.some((l) => l.future)
            ? 'harvest'
            : row.status === 'preparing'
              ? 'dispatch'
              : 'handoff';
    jobs.push({
      id: row.id,
      kind: 'retail',
      code: row.code,
      title:
        (details[0]?.title ?? row.code) +
        (details.length > 1 ? ` và ${details.length - 1} mặt hàng` : ''),
      action,
      state:
        action === 'missing' || action === 'revoked'
          ? 'issue'
          : action === 'harvest'
            ? 'waiting'
            : action === 'handoff'
              ? 'moving'
              : 'action',
      late,
      dueAt,
    });
  }
  const tours = await manager
    .createQueryBuilder(TourBooking, 'b')
    .innerJoin(TourSlot, 's', 's.id = b.slotId')
    .innerJoin(TourExperience, 'e', 'e.id = b.experienceId')
    .select('b.id', 'id')
    .addSelect('b.code', 'code')
    .addSelect('e.title', 'title')
    .addSelect('b.guests', 'guests')
    .addSelect('s.startTime', 'start')
    .addSelect('s.endTime', 'end')
    .where("b.artisanId = :artisanId AND b.status = 'confirmed' AND s.visitDate = :today", {
      artisanId,
      today,
    })
    .andWhere('b.reportedAt IS NULL')
    .getRawMany<{
      id: string;
      code: string;
      title: string;
      guests: number;
      start: string;
      end: string;
    }>();
  for (const tour of tours) {
    if (vnSlotTimestamp(today, tour.end) <= now) continue;
    jobs.push({
      kind: 'tour',
      id: tour.id,
      code: tour.code,
      title: `${tour.title} · ${tour.guests} khách`,
      action: 'check_in',
      state: 'action',
      dueAt: vnSlotTimestamp(today, tour.start),
      late: false,
    });
  }
  jobs.sort(
    (a, b) =>
      Number(a.state === 'waiting') - Number(b.state === 'waiting') ||
      Number(b.state === 'issue') - Number(a.state === 'issue') ||
      a.dueAt.getTime() - b.dueAt.getTime() ||
      a.id.localeCompare(b.id),
  );
  return { items, jobs };
}
