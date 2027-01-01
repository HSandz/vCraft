import { vnDate } from '../../../common/dates.js';
import { Dispute } from '../../../modules/disputes/dispute.entities.js';
import { CartService } from '../../../modules/retail/cart.service.js';
import { ProductVariant } from '../../../modules/catalog/catalog.entities.js';
import { RetailDisputeService } from '../../../modules/retail/retail-disputes.service.js';
import { RetailOrder } from '../../../modules/retail/retail.entities.js';
import { RetailService } from '../../../modules/retail/retail.service.js';
import { readyForRetail, retailPromise } from '../../../modules/retail/retail-rules.js';
import { acceptsNewOrders, batchCapacity } from '../../../modules/traceability/batch-rules.js';
import { Batch } from '../../../modules/traceability/traceability.entities.js';
import { CANCEL_REASONS, DISPUTE_CASES, VERDICT_NOTES } from './content.js';
import type { Buyer, Farm, ShowcaseContext } from './context.js';
import { conversation, review } from './stories.js';
import { DAY, HOUR, MINUTE, dayAt, later, type Story } from './timeline.js';

export type RetailEnd =
  | 'cart'
  | 'pending_payment'
  | 'expired'
  | 'buyer_cancelled'
  | 'farm_cancelled'
  | 'admin_cancelled'
  | 'overdue'
  | 'confirmed'
  | 'preparing'
  | 'in_transit'
  | 'redelivery'
  | 'delivered'
  | 'dispute_draft'
  | 'dispute_awaiting'
  | 'dispute_mediation'
  | 'dispute_resolved'
  | 'disputed'
  | 'completed';

/** Một quy cách bán lẻ của vườn demo. */
export interface RetailItem {
  variantId: string;
  productId: string;
  farmId: string;
  category: number;
  unit: string;
  price: number;
  sample: boolean;
}

export interface RetailOptions {
  start: Date;
  end: RetailEnd;
  buyer: Buyer;
  items: RetailItem[];
  method: 'cod' | 'online';
  verdict?: 'full_refund' | 'partial_refund' | 'rejected';
}

export async function* retailStory(ctx: ShowcaseContext, input: RetailOptions): Story {
  const { app, manager } = ctx;
  const cart = app.get(CartService);
  const retail = app.get(RetailService);
  const { end } = input;
  const buyer = input.buyer.user;
  const identity = { accountId: buyer.id };
  yield input.start;
  const lines: { item: RetailItem; quantity: number }[] = [];
  for (const item of input.items) {
    const target = 90_000 + ctx.random(9) * 45_000;
    const quantity = item.sample
      ? 1
      : Math.min(
          item.unit === 'canh' ? 60 : 6,
          Math.max(item.unit === 'canh' ? 10 : 1, Math.round(target / item.price)),
        );
    const lot = item.sample ? null : await openLot(ctx, item, quantity);
    await cart.update(buyer, identity, {
      variantId: item.variantId,
      quantity,
      ...(lot ? { batchId: lot } : {}),
    });
    lines.push({ item, quantity });
  }
  if (end === 'cart') return;
  const state = await cart.list(identity);
  const farms = new Set(input.items.map(({ farmId }) => farmId));
  const total =
    lines.reduce((sum, { item, quantity }) => sum + item.price * quantity, 0) + farms.size * 30_000;
  const cod =
    input.method === 'cod' &&
    total <= 1_900_000 &&
    [...farms].every((id) => ctx.farmById(id).profile.codEnabled);
  const { address } = input.buyer;
  const checkout = await retail.checkout(
    buyer,
    {
      revision: state.revision,
      deliveryOn: state.deliveryOn,
      addressSnapshot: JSON.stringify([
        address.recipientName,
        address.recipientPhone,
        address.address,
        address.ward,
        address.district,
      ]),
      addressId: address.id,
      timeSlot: ctx.pick(['08:00-11:00', '14:00-17:00', '18:00-21:00'] as const),
      paymentMethod: cod ? 'cod' : ctx.onlineProvider(),
    },
    '127.0.0.1',
  );
  const ids = checkout.orders.map(({ id }) => id);
  const version = async (id: string) =>
    (await manager.findOneByOrFail(RetailOrder, { id })).version;
  // Vườn nhập thêm đúng số đã bán nên tồn kho không cạn sau hơn một năm giao dịch.
  const refill = async () => {
    for (const { item, quantity } of lines)
      await manager.increment(ProductVariant, { id: item.variantId }, 'stockQty', quantity);
  };
  if (!cod) {
    if (end === 'pending_payment') return;
    if (end === 'expired') {
      yield later(input.start, 32 * MINUTE);
      await retail.sweep();
      return;
    }
    yield later(input.start, (1 + ctx.random(9)) * MINUTE);
    await ctx.pay(buyer, checkout.payment!.id);
  }
  if (end === 'confirmed') return;
  if (end === 'buyer_cancelled') {
    yield later(input.start, (1 + ctx.random(4)) * HOUR);
    for (const id of ids)
      await retail.cancel(buyer, id, await version(id), ctx.pick(CANCEL_REASONS));
    return;
  }
  if (end === 'overdue') {
    yield later(input.start, 6 * DAY);
    await retail.sweep();
    return;
  }
  if (end === 'farm_cancelled') {
    yield later(input.start, 5 * HOUR);
    for (const id of ids)
      await retail.cancel(
        await seller(ctx, id),
        id,
        await version(id),
        'Lứa hoa này vừa bị dập sau mưa, vườn không đủ hàng đẹp để giao.',
      );
    return;
  }

  const preparing = dayAt(
    input.start,
    0,
    Math.min(20, new Date(input.start.getTime() + 7 * HOUR).getUTCHours() + 2),
    ctx.random(55),
  );
  yield preparing;
  for (const id of ids)
    await retail.advance(await seller(ctx, id), id, await version(id), 'preparing');
  if (end === 'preparing') return;
  if (end === 'admin_cancelled') {
    yield later(preparing, 8 * HOUR);
    for (const id of ids)
      await retail.cancelByAdmin(
        ctx.operator('coordinator'),
        id,
        await version(id),
        'Khách báo nhầm địa chỉ ngoài vùng giao, hai bên đồng ý hủy.',
      );
    return;
  }
  let go = dayAt(
    preparing,
    retailPromise(input.start).afterCutoff ? 2 : 1,
    8 + ctx.random(7),
    ctx.random(55),
  );
  yield go;
  for (const id of ids)
    await retail.advance(await seller(ctx, id), id, await version(id), 'in_transit');
  if (end === 'in_transit') return;
  if (end === 'redelivery' || (end === 'completed' && ctx.chance(3))) {
    yield later(go, 2 * HOUR);
    for (const id of ids)
      await retail.deliveryFailed(
        await seller(ctx, id),
        id,
        await version(id),
        'Khách đi vắng, hẹn giao lại buổi chiều.',
      );
    if (end === 'redelivery') return;
    go = later(go, 5 * HOUR);
    yield go;
    for (const id of ids)
      await retail.advance(await seller(ctx, id), id, await version(id), 'in_transit');
  }
  const arrived = later(go, (45 + ctx.random(90)) * MINUTE);
  yield arrived;
  const category = input.items[0]!.category;
  for (const id of ids) {
    const { otp } = await retail.detail(buyer, id);
    await ctx.attach(
      'retail-pod',
      id,
      ctx.deliveryPhotos(category).slice(0, 1),
      'Bàn giao đơn hoa',
    );
    await retail.deliver(await seller(ctx, id), id, {
      version: await version(id),
      otp: otp!,
      recipientName: address.recipientName,
    });
  }
  await refill();
  if (end === 'delivered') return;

  if (end === 'disputed' || end.startsWith('dispute_'))
    yield* retailDispute(ctx, input, ids[0]!, later(arrived, 3 * HOUR));
  if (end !== 'completed' && end !== 'disputed') return;
  const waiting = async () => {
    const rows = await Promise.all(ids.map((id) => manager.findOneByOrFail(RetailOrder, { id })));
    return rows.filter(({ status }) => status === 'delivered');
  };
  if (ctx.chance(35)) {
    yield later(arrived, 25 * HOUR);
    if ((await waiting()).length) await retail.sweep();
  } else {
    yield later(arrived, (1 + ctx.random(9)) * HOUR);
    for (const order of await waiting()) await retail.confirm(buyer, order.id, order.version);
  }
  if (ctx.chance(8))
    yield* conversation(ctx, {
      context: 'order_thread',
      contextId: ids[0]!,
      buyer: input.buyer,
      farm: await farmOf(ctx, ids[0]!),
      start: later(arrived, 5 * HOUR),
    });
  for (const id of ids) {
    const order = await manager.findOneByOrFail(RetailOrder, { id });
    if (order.status === 'completed' && ctx.chance(52))
      yield* review(ctx, {
        kind: 'retail',
        buyer: input.buyer,
        farm: ctx.farmById(order.artisanId),
        target: { retailOrderId: id },
        category,
        after: later(ctx.clock.now(), (6 + ctx.random(70)) * HOUR),
        low: end === 'disputed',
      });
  }
}

const farmOf = async (ctx: ShowcaseContext, orderId: string): Promise<Farm> =>
  ctx.farmById((await ctx.manager.findOneByOrFail(RetailOrder, { id: orderId })).artisanId);
const seller = async (ctx: ShowcaseContext, orderId: string) => (await farmOf(ctx, orderId)).user;

/** Lô đang bán đủ số lượng ở thời điểm đó; không có thì đơn không gắn lô. */
async function openLot(
  ctx: ShowcaseContext,
  item: RetailItem,
  quantity: number,
): Promise<string | null> {
  const now = ctx.clock.now();
  const today = vnDate(now);
  // Các tình huống đang mở có thể dừng ở ngày trình diễn trước ngày hẹn.
  const deliveryOn = retailPromise(now).deliveryOn;
  const readyBy = deliveryOn < ctx.today ? deliveryOn : ctx.today;
  const lots = await ctx.manager
    .createQueryBuilder(Batch, 'b')
    .where('b."productId" = :product', { product: item.productId })
    .andWhere(`b.status = 'published' AND b."expectedUnit" = :unit`, { unit: item.unit })
    .andWhere('b."publishedAt" <= :now', { now })
    .orderBy('b."startDate"')
    .addOrderBy('b.code')
    .getMany();
  return (
    lots.find(
      (lot) =>
        acceptsNewOrders(lot, today) &&
        readyForRetail(lot, readyBy) &&
        (batchCapacity(lot).availableQty ?? 0) >= quantity * 4,
    )?.id ?? null
  );
}

async function* retailDispute(
  ctx: ShowcaseContext,
  input: RetailOptions,
  orderId: string,
  start: Date,
): Story {
  const claims = ctx.app.get(RetailDisputeService);
  const buyer = input.buyer.user;
  const farm = await farmOf(ctx, orderId);
  const order = await ctx.manager.findOneByOrFail(RetailOrder, { id: orderId });
  const { end } = input;
  const issue = ctx.pick(DISPUTE_CASES);
  const verdict = input.verdict ?? 'partial_refund';
  const partial = ((BigInt(order.totalVnd) / 3n / 1000n) * 1000n).toString();
  const category = input.items[0]!.category;
  let clock = start;
  yield clock;
  const claim = await claims.draft(buyer, orderId, {
    reason: issue.reason,
    requestedRemedy: verdict === 'full_refund' ? 'full_refund' : 'partial_refund',
    ...(verdict === 'full_refund' ? {} : { requestedRefundVnd: partial }),
    description: issue.description,
  });
  const version = async () =>
    (await ctx.manager.findOneByOrFail(Dispute, { id: claim.id })).version;
  await ctx.attach(
    'retail-dispute-buyer',
    claim.id,
    ctx.evidencePhotos(category),
    'Ảnh hoa lúc nhận',
  );
  if (end === 'dispute_draft') return;
  clock = later(clock, 10 * MINUTE);
  yield clock;
  await claims.submit(buyer, claim.id, claim.version);
  if (end === 'dispute_awaiting') return;
  clock = later(clock, (2 + ctx.random(8)) * HOUR);
  yield clock;
  if (end === 'disputed' && verdict !== 'rejected' && ctx.chance(50)) {
    await claims.respond(farm.user, claim.id, {
      version: await version(),
      action: 'accept',
      response: 'Vườn xin lỗi và đồng ý hoàn tiền theo đề nghị của khách.',
    });
    return;
  }
  await ctx.attach(
    'retail-dispute-farm',
    claim.id,
    ctx.vendorPhotos(category),
    'Ảnh vườn chụp trước khi giao',
  );
  await claims.respond(farm.user, claim.id, {
    version: await version(),
    action: 'contest',
    response: issue.reply,
  });
  if (end === 'dispute_mediation') return;
  clock = later(clock, 7 * HOUR);
  yield clock;
  await claims.verdict(ctx.operator('coordinator'), claim.id, {
    version: await version(),
    verdict,
    ...(verdict === 'partial_refund' ? { refundVnd: partial } : {}),
    note: VERDICT_NOTES[verdict],
  });
  if (end === 'dispute_resolved') return;
  clock = later(clock, 4 * HOUR);
  yield clock;
  await claims.settle(ctx.operator('finance-admin'), claim.id, await version());
}
