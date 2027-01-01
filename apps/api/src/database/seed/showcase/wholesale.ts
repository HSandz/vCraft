import { In } from 'typeorm';
import { vnDate, addDays } from '../../../common/dates.js';
import { DisputesService } from '../../../modules/disputes/disputes.service.js';
import { Dispute } from '../../../modules/disputes/dispute.entities.js';
import { POD_OWNER, ShipmentsService } from '../../../modules/logistics/shipments.service.js';
import { Shipment } from '../../../modules/logistics/logistics.entities.js';
import { ComplaintsService } from '../../../modules/orders/complaints.service.js';
import { FulfillmentService } from '../../../modules/orders/fulfillment.service.js';
import { Allocation, Order } from '../../../modules/orders/order.entities.js';
import { OrdersService } from '../../../modules/orders/orders.service.js';
import { ReallocationsService } from '../../../modules/orders/reallocations.service.js';
import { SupplyPlanService } from '../../../modules/orders/supply-plan.service.js';
import { BANK_PROOF } from '../../../modules/payments/bank-receipts.js';
import { PaymentsService } from '../../../modules/payments/payments.service.js';
import { BidRevisionService } from '../../../modules/quotations/bid-revision.service.js';
import {
  Bid,
  Invitation,
  QuotationRequest,
} from '../../../modules/quotations/quotation.entities.js';
import { QuotationsService } from '../../../modules/quotations/quotations.service.js';
import { RequestLocker } from '../../../modules/quotations/request-locker.js';
import { listBidLines, listRfqLines } from '../../../modules/quotations/rfq-lines.js';
import { Batch } from '../../../modules/traceability/traceability.entities.js';
import {
  acceptsNewOrders,
  batchCapacity,
  readyForDelivery,
} from '../../../modules/traceability/batch-rules.js';
import { CATEGORY_NAMES } from '../base.js';
import { STEM_PRICE_BANDS, POT_PRICE_BANDS } from '../village.js';
import {
  ADMIN_CANCEL_REASONS,
  BID_NOTES,
  CANCEL_REASONS,
  COMPLAINTS,
  DECLINE_REASONS,
  DISPUTE_CASES,
  PROGRESS_NOTES,
  REALLOCATION_REASONS,
  SPECIFICATIONS,
  VERDICT_NOTES,
  requestTitle,
} from './content.js';
import type { Buyer, Farm, ShowcaseContext } from './context.js';
import { conversation, review } from './stories.js';
import { DAY, HOUR, MINUTE, dayAt, later, type Story } from './timeline.js';

export type WholesaleEnd =
  | 'draft'
  | 'sent'
  | 'bidding'
  | 'revision'
  | 'coordination'
  | 'plan_draft'
  | 'plan_sent'
  | 'cancelled'
  | 'unfulfilled'
  | 'awaiting_deposit'
  | 'receipt'
  | 'deposit_expired'
  | 'buyer_cancelled'
  | 'admin_cancelled'
  | 'pending'
  | 'in_production'
  | 'reallocation'
  | 'balance_due'
  | 'packed'
  | 'planned'
  | 'in_transit'
  | 'complaint'
  | 'partial'
  | 'delivered'
  | 'dispute_draft'
  | 'dispute_awaiting'
  | 'dispute_mediation'
  | 'dispute_resolved'
  | 'dispute_replacement'
  | 'disputed'
  | 'completed';

type Mode = 'pickup' | 'farm_delivery' | 'cooperative_cold_truck' | '3pl';
type Verdict = keyof typeof VERDICT_NOTES;

export interface WholesaleOptions {
  start: Date;
  end: WholesaleEnd;
  buyer: Buyer;
  /** Vườn chính của đơn; yêu cầu gửi chung thì vườn này chắc chắn chào giá và được chọn. */
  farm: Farm;
  category: number;
  scope?: 'general' | 'targeted';
  /** Số vườn cùng làm: 1 là một vườn, từ 2 là chia đơn. */
  farms?: number;
  /** Chia đơn qua phương án của điều phối viên thay vì khách tự chia. */
  plan?: boolean;
  mode?: Mode;
  quantity?: number;
  verdict?: Verdict;
  disputeCase?: number;
  shortClose?: boolean;
  bidders?: number;
  /** Ngày cần giao tính từ lúc gửi; bộ đang mở dùng ngày xa hơn cho vụ Tết. */
  leadDays?: number;
  biddingDays?: number;
  /** Đóng gói sau chừng này ngày kể từ lúc gửi yêu cầu; mặc định đủ sớm để giao đúng ngày cam kết. */
  packAfter?: number;
  payUpfront?: boolean;
}

const roundTo = (value: number, step: number) => Math.max(step, Math.round(value / step) * step);
const HOLIDAY_MONTHS = [1, 2, 3, 10, 11];

export async function* wholesaleStory(ctx: ShowcaseContext, input: WholesaleOptions): Story {
  const { app, manager } = ctx;
  const quotes = app.get(QuotationsService);
  const orders = app.get(OrdersService);
  const payments = app.get(PaymentsService);
  const shipments = app.get(ShipmentsService);
  const fulfillment = app.get(FulfillmentService);
  const disputes = app.get(DisputesService);
  const plans = app.get(SupplyPlanService);
  const revisions = app.get(BidRevisionService);
  const coordinator = ctx.operator(ctx.chance(70) ? 'coordinator' : 'coordinator2');
  const finance = ctx.operator('finance-admin');
  const buyer = input.buyer.user;
  const { end } = input;
  const parts = input.farms ?? 1;
  const scope = parts > 1 ? 'general' : (input.scope ?? 'targeted');

  // ---------- Soạn và gửi yêu cầu ----------
  yield input.start;
  const month = Number(vnDate(ctx.clock.now()).slice(5, 7));
  const potted = input.farm.profile.slug === 'chau-hoa-bac-hoa';
  const unit = potted ? ('chau' as const) : ('canh' as const);
  const quantity =
    input.quantity ??
    (potted
      ? 20 + ctx.random(14) * 10
      : ctx.pick([200, 300, 300, 400, 500, 500, 600, 800, 1000, 1200, 1500, 2000]) *
        (parts > 1 ? 2 : 1));
  const lead = input.leadDays ?? 6 + ctx.random(4);
  const neededOn = addDays(vnDate(input.start), lead);
  const biddingDays = input.biddingDays ?? Math.min(3, lead - 2);
  const mode: Mode =
    input.mode ??
    (parts > 1
      ? 'cooperative_cold_truck'
      : ctx.pick(['farm_delivery', 'farm_delivery', '3pl', 'pickup']));
  const { address } = input.buyer;
  const title = requestTitle(CATEGORY_NAMES[input.category]!, input.buyer.kind, month, ctx.random);
  const draft = await quotes.createDraft(buyer, {
    title,
    categoryId: ctx.category(input.category).id,
    quantity,
    unit,
    specification: ctx.pick(SPECIFICATIONS),
    neededOn,
    bidDeadline: dayAt(input.start, biddingDays, 17).toISOString(),
    receiveMethod: mode,
    deliveryAddress:
      mode === 'pickup'
        ? undefined
        : `${address.address}, ${address.ward}, ${address.district}, Hà Nội`,
    deliveryTimeSlot: ctx.pick(['04:00-07:00', '08:00-11:00', '14:00-17:00'] as const),
    scope,
    ...(scope === 'targeted' ? { targetArtisanSlug: input.farm.profile.slug } : {}),
    contactName: buyer.fullName,
    contactPhone: buyer.phone!,
    contactEmail: buyer.email,
  });
  const requestId = draft.id;
  const touch = () => manager.update(QuotationRequest, requestId, { updatedAt: ctx.clock.now() });
  if (end === 'draft') return;

  yield later(input.start, 20 * MINUTE);
  await quotes.send(buyer, requestId);
  await ctx.keepOutRealFarms(requestId);
  if (end === 'sent') return;
  if (end === 'cancelled' && ctx.chance(40)) {
    yield later(input.start, 5 * HOUR);
    await quotes.cancel(buyer, requestId, ctx.pick(CANCEL_REASONS));
    return;
  }

  // ---------- Nhà vườn chào giá ----------
  const invited = (await manager.findBy(Invitation, { requestId }))
    .map(({ artisanId }) => ctx.farms.find(({ profile }) => profile.id === artisanId))
    .filter((farm): farm is Farm => Boolean(farm));
  const others = invited
    .filter(({ profile }) => profile.id !== input.farm.profile.id)
    .sort((a, b) => ctx.hash(requestId + a.profile.id) - ctx.hash(requestId + b.profile.id));
  const wanted = Math.max(parts, input.bidders ?? (scope === 'general' ? 1 + ctx.random(4) : 1));
  const silent = end === 'unfulfilled' && ctx.chance(60);
  const bidders = silent ? [] : [input.farm, ...others.slice(0, wanted - 1)];
  const [low, high] = (potted ? POT_PRICE_BANDS : STEM_PRICE_BANDS)[input.category]!;
  const base =
    (low + (high - low) * (0.35 + ctx.random(40) / 100)) *
    (HOLIDAY_MONTHS.includes(month) ? 1.18 : 1);
  let clock = later(input.start, 3 * HOUR);
  for (const [index, farm] of bidders.entries()) {
    clock = later(clock, (1 + ctx.random(5)) * HOUR);
    yield clock;
    // Mỗi vườn chỉ chào phần mình làm được khi đơn lớn; phần cộng lại luôn đủ số lượng.
    const share =
      parts > 1 ? roundTo(quantity * (0.55 + ctx.random(20) / 100), potted ? 10 : 100) : quantity;
    await quotes.submitBid(farm.user, requestId, {
      quantity: Math.min(quantity, index < parts ? share : ctx.chance(70) ? quantity : share),
      unitPrice: roundTo(
        base * (index === 0 ? 0.97 : 0.95 + ctx.random(18) / 100),
        potted ? 1000 : 100,
      ),
      deliverableOn: addDays(neededOn, -ctx.random(2)),
      validUntil: addDays(vnDate(input.start), Math.max(biddingDays + 2, lead - 1)),
      note: ctx.pick(BID_NOTES) ?? undefined,
    });
  }
  for (const farm of others.slice(wanted - 1, wanted + 1))
    if (ctx.chance(35)) await quotes.decline(farm.user, requestId, ctx.pick(DECLINE_REASONS));
  await touch();

  if (end === 'unfulfilled') {
    // Hết hạn nhận chào giá mà không có lựa chọn phù hợp: hệ thống đóng yêu cầu.
    yield dayAt(input.start, lead + 1, 1);
    await app.get(RequestLocker).sweep({ buyerId: buyer.id });
    return;
  }
  if (scope === 'general' && ctx.chance(18))
    yield* conversation(ctx, {
      context: 'rfq_thread',
      contextId: requestId,
      buyer: input.buyer,
      farm: input.farm,
      start: later(clock, 40 * MINUTE),
      unread: end === 'bidding',
    });
  if (end === 'cancelled') {
    yield later(clock, 6 * HOUR);
    await quotes.cancel(buyer, requestId, ctx.pick(CANCEL_REASONS));
    return;
  }
  if (end === 'bidding') return;

  const bidOf = (farm: Farm) =>
    manager.findOneByOrFail(Bid, { requestId, artisanId: farm.profile.id });
  if (end === 'revision' || (parts === 1 && ctx.chance(14))) {
    clock = later(clock, 2 * HOUR);
    yield clock;
    const bid = await bidOf(input.farm);
    const [line] = await listBidLines(manager, [bid.id]);
    await revisions.propose(buyer, requestId, bid.id, {
      bidVersion: bid.version,
      prices: [
        { rfqLineItemId: line!.rfqLineItemId, targetUnitPrice: roundTo(bid.unitPrice * 0.94, 100) },
      ],
      note: 'Bên tôi lấy đều hằng tháng, nhờ vườn xem lại giá giúp.',
    });
    if (end === 'revision') return;
    clock = later(clock, 3 * HOUR);
    yield clock;
    await revisions.respond(
      input.farm.user,
      requestId,
      bid.id,
      ctx.chance(65)
        ? { bidVersion: bid.version, action: 'accept' }
        : {
            bidVersion: bid.version,
            action: 'decline',
            reason: 'Giá này vườn chưa đủ tiền công cắt và bó.',
          },
    );
  }

  // ---------- Chốt chào giá ----------
  clock = later(clock, (3 + ctx.random(9)) * HOUR);
  yield clock;
  const makers = bidders.slice(0, parts);
  const divide = async () => {
    const bids = await Promise.all(makers.map(bidOf));
    let left = quantity;
    return bids.map((bid, index) => {
      const share =
        index === bids.length - 1 ? left : Math.min(bid.quantity, roundTo(quantity / parts, 10));
      const amount = Math.min(share, bid.quantity);
      left -= amount;
      return { bid, quantity: amount };
    });
  };
  let orderId: string;
  if (parts > 1 && (input.plan ?? true)) {
    await quotes.requestCoordination(buyer, requestId);
    if (end === 'coordination') return;
    clock = later(clock, 3 * HOUR);
    yield clock;
    const lines = (await divide()).map(({ bid, quantity: share }) => ({
      bidId: bid.id,
      quantity: share,
    }));
    let plan = await plans.createPlan(coordinator, requestId, {
      lines,
      note: 'Hai vườn cùng cắt trong một buổi, gom chung một chuyến xe lạnh.',
    });
    if (end === 'plan_draft') return;
    clock = later(clock, 30 * MINUTE);
    yield clock;
    plan = await plans.sendPlan(coordinator, plan.id, plan.version);
    if (end === 'plan_sent') return;
    if (ctx.chance(18)) {
      clock = later(clock, 2 * HOUR);
      yield clock;
      await plans.rejectPlan(
        buyer,
        plan.id,
        plan.version,
        'Tôi muốn số lượng hai vườn đều nhau hơn.',
      );
      clock = later(clock, 2 * HOUR);
      yield clock;
      plan = await plans.createPlan(coordinator, requestId, {
        lines,
        note: 'Đã trao đổi lại với hai vườn, giữ nguyên ngày giao.',
      });
      plan = await plans.sendPlan(coordinator, plan.id, plan.version);
    }
    clock = later(clock, 3 * HOUR);
    yield clock;
    orderId = (
      await orders.acceptPlan(
        buyer,
        requestId,
        plan.id,
        plan.version,
        true,
        input.payUpfront ?? false,
      )
    ).id;
  } else if (parts > 1) {
    const [line] = await listRfqLines(manager, requestId);
    orderId = (
      await orders.acceptSplit(buyer, requestId, {
        allocations: (await divide()).map(({ bid, quantity: share }) => ({
          bidId: bid.id,
          bidVersion: bid.version,
          rfqLineItemId: line!.id,
          quantity: share,
        })),
        confirmPartial: true,
      })
    ).id;
  } else {
    const bid = await bidOf(input.farm);
    orderId = (
      await orders.acceptBid(buyer, requestId, bid.id, bid.version, input.payUpfront ?? false)
    ).id;
  }
  await touch();
  if (end === 'awaiting_deposit') return;
  if (end === 'deposit_expired') {
    yield later(clock, 25 * HOUR);
    await fulfillment.sweep();
    return;
  }

  if (end === 'buyer_cancelled') {
    yield later(clock, 2 * HOUR);
    await fulfillment.cancelBuyer(buyer, orderId);
    return;
  }

  // ---------- Đặt cọc ----------
  const pay = async () => {
    const order = await manager.findOneByOrFail(Order, { id: orderId });
    if (order.status !== 'awaiting_deposit' && (await payments.outstanding(manager, order)) === 0n)
      return;
    const intent = await payments.initiate(buyer, orderId, ctx.onlineProvider());
    await payments.simulate(buyer, intent.id);
  };
  clock = later(clock, (1 + ctx.random(7)) * HOUR);
  yield clock;
  if (end === 'receipt' || ctx.chance(12)) {
    const intent = await payments.initiate(buyer, orderId, 'manual_bank');
    await ctx.attachReceipt(BANK_PROOF, intent.id, intent.amountVnd, intent.paymentRef);
    if (end === 'receipt') return;
    clock = later(clock, 2 * HOUR);
    yield clock;
    if (ctx.chance(20)) {
      await payments.rejectReceipt(finance, intent.id, 'Ảnh biên lai bị cắt mất phần số tiền.');
      clock = later(clock, 90 * MINUTE);
      yield clock;
      await pay();
    } else await payments.verifyManual(finance, intent.id);
  } else await pay();
  const allocations = await manager.find(Allocation, {
    where: { orderId },
    order: { quantity: 'DESC' },
  });
  const part =
    allocations.find(({ artisanId }) => artisanId === input.farm.profile.id) ?? allocations[0]!;
  if (end === 'pending') return;

  // ---------- Sản xuất ----------
  const work = dayAt(clock, 1, 7, ctx.random(50));
  yield work;
  for (const allocation of allocations) {
    const farm = ctx.farmById(allocation.artisanId);
    await orders.startAllocation(farm.user, allocation.id);
    await linkLot(ctx, allocation, input.category, unit);
    if (ctx.chance(70))
      await orders.addProgress(farm.user, allocation.id, ctx.pick(PROGRESS_NOTES));
  }
  if (end === 'admin_cancelled') {
    yield later(work, 5 * HOUR);
    await orders.cancelOrder(coordinator, orderId, ctx.pick(ADMIN_CANCEL_REASONS));
    return;
  }
  if (end === 'reallocation') {
    yield later(work, 4 * HOUR);
    const candidates = await manager.findBy(Bid, {
      requestId,
      artisanId: In(others.map(({ profile }) => profile.id)),
    });
    const receiver = candidates.find(
      (bid) => bid.quantity >= 100 && bid.validUntil >= vnDate(ctx.clock.now()),
    );
    if (receiver)
      await app.get(ReallocationsService).propose(coordinator, part.id, {
        bidId: receiver.id,
        quantity: Math.min(receiver.quantity, roundTo(part.quantity / 3, 10)),
        reason: ctx.pick(REALLOCATION_REASONS),
      });
    return;
  }
  if (end === 'in_production') return;

  // ---------- Đóng gói, trả nốt, giao ----------
  // Khoảng một phần mười hai số đơn giao trễ ngày cam kết; còn lại xe tới trước hạn.
  const late = end === 'completed' && ctx.chance(8);
  const packAfter = input.packAfter ?? (late ? lead : lead - 3);
  const planned = dayAt(input.start, packAfter, 14, ctx.random(50));
  const packing = planned > work ? planned : later(work, 6 * HOUR);
  yield packing;
  for (const allocation of allocations) {
    const farm = ctx.farmById(allocation.artisanId);
    if (ctx.chance(45))
      await orders.addProgress(farm.user, allocation.id, 'Bó xong, xếp thùng và dán tem lô.');
    await shipments.pack(farm.user, allocation.id);
  }
  if (end === 'balance_due') return;
  yield later(packing, 2 * HOUR);
  await pay();
  if (end === 'packed') return;
  yield later(packing, 3 * HOUR);
  const slot = ctx.pick(['04:00-07:00', '08:00-11:00', '14:00-17:00'] as const);
  const shipper = ctx.operator(ctx.pick(['shipper', 'shipper', 'shipper2', 'shipper3']));
  const executor = (allocation: Allocation) =>
    mode === '3pl' || mode === 'cooperative_cold_truck'
      ? shipper
      : ctx.farmById(allocation.artisanId).user;
  const split =
    parts === 1 &&
    (end === 'partial' || input.shortClose === true || (end === 'completed' && ctx.chance(10)));
  const drops: { id: string; allocation: Allocation }[] = [];
  if (mode === 'cooperative_cold_truck' && allocations.length > 1) {
    const manifest = await shipments.manifest(
      coordinator,
      orderId,
      allocations.map(({ id }) => id),
      slot,
      shipper.id,
      { changeNote: 'Dữ liệu minh họa, các bên đã thống nhất khung giờ của xe lạnh.' },
    );
    for (const id of manifest.shipmentIds) {
      const row = await manager.findOneByOrFail(Shipment, { id });
      drops.push({ id, allocation: allocations.find((entry) => entry.id === row.allocationId)! });
    }
  } else
    for (const allocation of allocations) {
      const real = mode === 'cooperative_cold_truck' ? 'farm_delivery' : mode;
      const first = split ? roundTo(allocation.quantity * 0.6, 10) : allocation.quantity;
      for (const amount of split ? [first, allocation.quantity - first] : [first]) {
        const actor = real === '3pl' ? coordinator : ctx.farmById(allocation.artisanId).user;
        const row = await shipments.plan(
          actor,
          allocation.id,
          real,
          slot,
          amount,
          real === '3pl' ? shipper.id : undefined,
          { changeNote: 'Dữ liệu minh họa, khách và vườn đã thống nhất lịch thực tế.' },
        );
        drops.push({ id: row.id, allocation });
      }
    }
  if (end === 'planned') return;

  const complaints = app.get(ComplaintsService);
  let deliver = dayAt(packing, 1, Number(slot.slice(0, 2)), ctx.random(40));
  const handover = async (drop: (typeof drops)[number]) => {
    const { otp } = (await shipments.list(buyer, orderId)).find(({ id }) => id === drop.id)!;
    await ctx.attach(
      POD_OWNER,
      drop.id,
      ctx.deliveryPhotos(input.category),
      'Bàn giao hoa cho khách',
    );
    await shipments.deliver(executor(drop.allocation), drop.id, {
      otp: otp!,
      recipientName: address.recipientName,
      podNotes: ctx.chance(30) ? 'Đã đếm đủ số bó cùng người nhận.' : undefined,
    });
  };
  for (const [index, drop] of drops.entries()) {
    yield deliver;
    await shipments.dispatch(executor(drop.allocation), drop.id);
    if (end === 'in_transit' && index === drops.length - 1) return;
    if (end === 'complaint' && index === 0) {
      yield later(deliver, 2 * HOUR);
      await complaints.create(buyer, drop.allocation.id, ctx.pick(COMPLAINTS).content);
      return;
    }
    if (end === 'completed' && ctx.chance(7)) {
      const issue = ctx.pick(COMPLAINTS);
      yield later(deliver, 70 * MINUTE);
      const open = await complaints.create(buyer, drop.allocation.id, issue.content);
      yield later(deliver, 95 * MINUTE);
      await complaints.close(coordinator, open.id, open.version, issue.reply);
    }
    if (end === 'completed' && !split && ctx.chance(6)) {
      yield later(deliver, 100 * MINUTE);
      await shipments.fail(
        executor(drop.allocation),
        drop.id,
        'Không gọi được người nhận, hẹn giao lại trong ngày.',
      );
      deliver = later(deliver, 4 * HOUR);
      yield deliver;
      await shipments.dispatch(executor(drop.allocation), drop.id);
    }
    yield later(deliver, 2 * HOUR);
    await handover(drop);
    if (split) {
      if (end === 'partial') return;
      if (input.shortClose) {
        yield later(deliver, 5 * HOUR);
        await shipments.cancel(
          coordinator,
          drops[1]!.id,
          'Vườn không còn đủ hoa đạt loại cho chuyến hai.',
        );
        await shipments.closeShort(
          coordinator,
          drop.allocation.id,
          'Phần còn lại không đạt loại, khách đồng ý nhận số đã giao.',
        );
        break;
      }
      deliver = later(deliver, 5 * HOUR);
    } else deliver = later(deliver, 15 * MINUTE);
  }
  await touch();
  if (end === 'delivered') return;

  // ---------- Kiểm nhận, khiếu nại ----------
  if (end === 'disputed' || end.startsWith('dispute_')) {
    yield* disputeStory(ctx, {
      input,
      orderId,
      part,
      start: later(deliver, 5 * HOUR),
      disputes,
      coordinator,
    });
  }
  const remaining = await manager.findBy(Allocation, { orderId, status: 'delivered' });
  if (end !== 'completed' && end !== 'disputed') return;
  if (remaining.length) {
    if (ctx.chance(16)) {
      yield later(deliver, 2 * DAY + 4 * HOUR);
      await fulfillment.sweep();
    } else {
      yield later(deliver, (4 + ctx.random(20)) * HOUR);
      for (const allocation of remaining) await fulfillment.confirm(buyer, orderId, allocation.id);
    }
  }
  await touch();
  if (input.buyer.kind !== 'ca-nhan' && ctx.chance(22)) {
    const order = await manager.findOneByOrFail(Order, { id: orderId });
    if (order.status === 'completed') await payments.requestVat(buyer, orderId);
  }
  if (ctx.chance(16))
    yield* conversation(ctx, {
      context: 'order_thread',
      contextId: orderId,
      buyer: input.buyer,
      farm: input.farm,
      start: later(deliver, 6 * HOUR),
    });
  for (const allocation of await manager.findBy(Allocation, { orderId, status: 'confirmed' }))
    if (ctx.chance(72))
      yield* review(ctx, {
        kind: 'wholesale',
        buyer: input.buyer,
        farm: ctx.farmById(allocation.artisanId),
        target: { allocationId: allocation.id },
        category: input.category,
        after: later(ctx.clock.now(), (4 + ctx.random(60)) * HOUR),
        low: end === 'disputed',
      });
}

/** Ghi lô đã thu hoạch vào phần việc khi vườn có lô còn đủ hàng ở thời điểm đó. */
async function linkLot(
  ctx: ShowcaseContext,
  allocation: Allocation,
  category: number,
  unit: string,
) {
  // Dữ liệu nhiều dòng này chào giá không gắn lô. Giữ đúng hợp đồng, không tự thêm nguồn.
  if (allocation.contractSnapshot?.lines) return;
  const today = vnDate(ctx.clock.now());
  const lots = await ctx.manager
    .createQueryBuilder(Batch, 'b')
    .innerJoin('products', 'p', 'p.id = b."productId"')
    .where('b."artisanId" = :farm AND p."categoryId" = :category', {
      farm: allocation.artisanId,
      category: ctx.category(category).id,
    })
    .andWhere(`b.status = 'published' AND b."expectedUnit" = :unit`, { unit })
    .andWhere('b."publishedAt" <= :now', { now: ctx.clock.now() })
    .orderBy('b."startDate"')
    .addOrderBy('b.code')
    .getMany();
  const lot = lots.find(
    (b) =>
      acceptsNewOrders(b, today) &&
      readyForDelivery(b, today) &&
      readyForDelivery(b, allocation.committedOn) &&
      (batchCapacity(b).availableQty ?? 0) >= allocation.quantity,
  );
  if (lot)
    await ctx.app
      .get(OrdersService)
      .linkBatches(ctx.farmById(allocation.artisanId).user, allocation.id, {
        items: [{ batchId: lot.id, allocatedQty: allocation.quantity }],
      });
}

async function* disputeStory(
  ctx: ShowcaseContext,
  args: {
    input: WholesaleOptions;
    orderId: string;
    part: Allocation;
    start: Date;
    disputes: DisputesService;
    coordinator: ReturnType<ShowcaseContext['operator']>;
  },
): Story {
  const { input, orderId, part, disputes, coordinator } = args;
  const { manager } = ctx;
  const buyer = input.buyer.user;
  const farm = ctx.farmById(part.artisanId);
  const finance = ctx.operator('finance-admin');
  const { end } = input;
  const verdict: Verdict =
    end === 'dispute_replacement' ? 'replacement' : (input.verdict ?? 'partial_refund');
  const issue = DISPUTE_CASES[input.disputeCase ?? ctx.random(DISPUTE_CASES.length)]!;
  const value = BigInt(part.valuationVnd ?? part.quantity * part.unitPrice);
  const partial = ((value / 4n / 1000n) * 1000n || 1000n).toString();
  let clock = args.start;
  yield clock;
  const claim = await disputes.draft(buyer, orderId, part.id, {
    reason: issue.reason,
    requestedRemedy:
      verdict === 'full_refund'
        ? 'full_refund'
        : verdict === 'replacement'
          ? 'replacement_delivery'
          : 'partial_refund',
    ...(verdict === 'partial_refund' || verdict === 'rejected'
      ? { requestedRefundVnd: partial }
      : {}),
    description: issue.description,
  });
  const version = async () => (await manager.findOneByOrFail(Dispute, { id: claim.id })).version;
  await ctx.attach(
    'dispute-buyer',
    claim.id,
    ctx.evidencePhotos(input.category),
    'Ảnh hoa lúc mở thùng',
  );
  if (end === 'dispute_draft') return;
  clock = later(clock, 15 * MINUTE);
  yield clock;
  await disputes.submit(buyer, claim.id, claim.version);
  if (end === 'dispute_awaiting') return;
  const accepted = end === 'disputed' && verdict !== 'rejected' && ctx.chance(30);
  if (!accepted && end === 'disputed' && ctx.chance(20)) {
    clock = later(clock, 25 * HOUR);
    yield clock;
    await disputes.sweep();
  } else {
    clock = later(clock, (2 + ctx.random(9)) * HOUR);
    yield clock;
    if (accepted) {
      await disputes.respond(
        farm.user,
        claim.id,
        await version(),
        'accept',
        'Vườn nhận lỗi và đồng ý cách xử lý khách đề nghị.',
      );
      if (verdict === 'replacement') yield* replacement(ctx, args, claim.id, clock);
      return;
    }
    await ctx.attach(
      'dispute-vendor',
      claim.id,
      ctx.vendorPhotos(input.category),
      'Ảnh vườn chụp lúc đóng thùng',
    );
    await disputes.respond(farm.user, claim.id, await version(), 'contest', issue.reply);
  }
  if (ctx.chance(45) || end === 'dispute_mediation')
    yield* conversation(ctx, {
      context: 'dispute_thread',
      contextId: claim.id,
      buyer: input.buyer,
      farm,
      start: later(clock, 30 * MINUTE),
      unread: end === 'dispute_mediation',
    });
  if (end === 'dispute_mediation') return;
  clock = later(clock, 9 * HOUR);
  yield clock;
  await disputes.mediate(
    coordinator,
    claim.id,
    await version(),
    verdict,
    verdict === 'partial_refund' ? partial : undefined,
    VERDICT_NOTES[verdict],
  );
  if (end === 'dispute_resolved') return;
  clock = later(clock, 6 * HOUR);
  yield clock;
  await disputes.execute(finance, claim.id, await version());
  if (verdict === 'replacement') yield* replacement(ctx, args, claim.id, clock);
}

async function* replacement(
  ctx: ShowcaseContext,
  args: { input: WholesaleOptions; orderId: string; part: Allocation },
  claimId: string,
  from: Date,
): Story {
  const { input, orderId, part } = args;
  const shipments = ctx.app.get(ShipmentsService);
  const buyer = input.buyer.user;
  const farm = ctx.farmById(part.artisanId).user;
  const drop = await ctx.manager.findOneByOrFail(Shipment, { replacementDisputeId: claimId });
  if (input.end === 'dispute_replacement') return;
  const go = dayAt(from, 1, 8, ctx.random(50));
  yield go;
  await shipments.dispatch(farm, drop.id);
  yield later(go, 2 * HOUR);
  const { otp } = (await shipments.list(buyer, orderId)).find(({ id }) => id === drop.id)!;
  await ctx.attach(POD_OWNER, drop.id, ctx.deliveryPhotos(input.category), 'Bàn giao hoa giao bù');
  await shipments.deliver(farm, drop.id, {
    otp: otp!,
    recipientName: input.buyer.address.recipientName,
  });
}
