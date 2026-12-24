import { In } from 'typeorm';
import { addDays, vnDate } from '../../../common/dates.js';
import { Product, ProductVariant } from '../../../modules/catalog/catalog.entities.js';
import { PriceBoardService } from '../../../modules/community/price-board.service.js';
import { FarmWallet } from '../../../modules/payments/payments.entities.js';
import { PayoutsService } from '../../../modules/payments/payouts.service.js';
import { RefundsService } from '../../../modules/payments/refunds.service.js';
import { TourExperience, TourSlot } from '../../../modules/tourism/tourism.entities.js';
import { STEM_PRICE_BANDS } from '../village.js';
import { PRICE_LABELS } from './content.js';
import { DEMO_DOMAIN, type Buyer, type Farm, type ShowcaseContext } from './context.js';
import { HISTORY_DAYS } from './people.js';
import { retailStory, type RetailEnd, type RetailItem } from './retail.js';
import { conversation } from './stories.js';
import { DAY, HOUR, MINUTE, dayAt, later, once, type Story } from './timeline.js';
import { TOUR_HOURS, tourStory, type BookingEnd } from './tours.js';
import { wholesaleStory, type WholesaleEnd, type WholesaleOptions } from './wholesale.js';

type Entry = { label: string; story: Story };

/** Nhịp mua theo tháng: cao vào Tết, 8/3, 20/10, 20/11 và cuối năm; thấp giữa hè. */
const SEASON = [2, 1.6, 1.4, 1, 1, 0.7, 0.65, 0.8, 0.9, 1.35, 1.45, 1.3];

/** Chọn theo trọng số. */
export function weighted<T>(
  random: (bound: number) => number,
  choices: readonly (readonly [T, number])[],
): T {
  let roll = random(choices.reduce((sum, [, weight]) => sum + weight, 0));
  for (const [value, weight] of choices) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return choices[0]![0];
}

const WHOLESALE_ENDS: readonly (readonly [WholesaleEnd, number])[] = [
  ['completed', 70],
  ['disputed', 7],
  ['cancelled', 7],
  ['unfulfilled', 6],
  ['deposit_expired', 3],
  ['buyer_cancelled', 3],
  ['admin_cancelled', 3],
];
const RETAIL_ENDS: readonly (readonly [RetailEnd, number])[] = [
  ['completed', 80],
  ['disputed', 5],
  ['buyer_cancelled', 6],
  ['expired', 4],
  ['farm_cancelled', 2],
  ['admin_cancelled', 1],
  ['overdue', 1],
];
const BOOKING_ENDS: readonly (readonly [BookingEnd, number])[] = [
  ['completed', 82],
  ['cancelled', 8],
  ['expired', 4],
  ['no_show', 4],
  ['refunded', 1],
  ['released', 1],
];

/** Loại hoa cắt cành mà mỗi vườn đang bán, để yêu cầu báo giá đúng thứ vườn có. */
export async function farmCategories(ctx: ShowcaseContext): Promise<Map<string, number[]>> {
  const products = await ctx.manager.findBy(Product, {
    artisanId: In(ctx.farms.map(({ profile }) => profile.id)),
    status: 'visible',
  });
  const found = new Map<string, number[]>();
  for (const farm of ctx.farms) {
    const own = products.filter(
      ({ artisanId, form }) => artisanId === farm.profile.id && form === 'cut',
    );
    const categories = [
      ...new Set(own.map(({ categoryId }) => ctx.categoryIndex(categoryId))),
    ].sort((a, b) => a - b);
    const main = ctx.categoryIndex(farm.profile.mainCategoryId);
    found.set(farm.profile.id, farm.profile.slug === ctx.newFarmSlug(0) ? categories : [main]);
  }
  return found;
}

export async function retailItems(ctx: ShowcaseContext): Promise<RetailItem[]> {
  const rows = await ctx.db
    .createQueryBuilder(ProductVariant, 'v')
    .innerJoin(Product, 'p', 'p.id = v.productId')
    .select('v.id', 'variantId')
    .addSelect('p.id', 'productId')
    .addSelect('p.artisanId', 'farmId')
    .addSelect('p.categoryId', 'categoryId')
    .addSelect('v.unit', 'unit')
    .addSelect('v.isSample', 'sample')
    .addSelect('COALESCE(v.retailPrice, p.retailPrice)', 'price')
    .where('p.artisanId IN (:...farms)', { farms: ctx.farms.map(({ profile }) => profile.id) })
    .andWhere("p.status = 'visible' AND v.isActive = true AND v.stockQty > 70")
    .andWhere('(p.retailEnabled = true OR (p.isSampleBox = true AND v.isSample = true))')
    .andWhere('COALESCE(v.retailPrice, p.retailPrice) BETWEEN 3000 AND 400000')
    .orderBy('p.slug')
    .addOrderBy('v.sku')
    .getRawMany<Omit<RetailItem, 'category' | 'price'> & { categoryId: string; price: string }>();
  return rows.map(({ categoryId, price, ...row }) => ({
    ...row,
    price: Number(price),
    category: ctx.categoryIndex(categoryId),
  }));
}

/** Rải `count` mốc thời gian theo nhịp mùa và mức tăng trưởng đều trong năm. */
function spread(ctx: ShowcaseContext, count: number, oldest: number, newest: number): Date[] {
  const days = Array.from({ length: oldest - newest + 1 }, (_, index) => {
    const ago = oldest - index;
    const month = Number(ctx.day(ago).slice(5, 7));
    const growth = 0.55 + 0.75 * (index / (oldest - newest));
    return { ago, weight: Math.round(SEASON[month - 1]! * growth * 100) };
  });
  return Array.from({ length: count }, () => {
    const ago = weighted(
      ctx.random,
      days.map(({ ago: value, weight }) => [value, weight] as const),
    );
    return dayAt(ctx.now, -ago, 7 + ctx.random(13), ctx.random(59));
  }).sort((a, b) => a.getTime() - b.getTime());
}

function pickBuyer(ctx: ShowcaseContext, when: Date, share: number, notFarm?: Farm): Buyer {
  const main = ctx.buyers[0]!;
  if (ctx.chance(share) && main.since < when) return main;
  const ready = ctx.buyers.filter(
    ({ since, user }) => since < when && user.id !== notFarm?.user.id,
  );
  return ready.length ? ctx.pick(ready) : main;
}

function pickFarm(ctx: ShowcaseContext, share: number): Farm {
  const main = ctx.farm(ctx.newFarmSlug(0));
  return ctx.chance(share) ? main : ctx.pick(ctx.farms);
}

export async function planHistory(ctx: ShowcaseContext, scale: number): Promise<Entry[]> {
  const entries: Entry[] = ctx.scheduled.map(({ at, label, run }) => ({
    label,
    story: once(at, run),
  }));
  const categories = await farmCategories(ctx);
  const items = await retailItems(ctx);
  const size = (count: number) => Math.max(1, Math.round(count * scale));

  // Mỗi vườn được chọn đều chào giá; đơn chia hai vườn chỉ đặt ở loại hoa có từ hai vườn demo trở lên.
  const growers = (category: number) =>
    ctx.farms.filter(({ profile }) => categories.get(profile.id)!.includes(category));
  const verdicts = [
    'partial_refund',
    'full_refund',
    'rejected',
    'replacement',
    'partial_refund',
  ] as const;
  let disputes = 0;
  // Thêm một nhịp đơn sỉ quyết toán trong ba mươi ngày gần nhất: các vườn bắt đầu gom hàng cuối năm.
  const starts = spread(ctx, size(235), HISTORY_DAYS - 14, 2);
  const recent = Array.from({ length: size(8) }, () =>
    dayAt(ctx.now, -(11 + ctx.random(22)), 7 + ctx.random(12), ctx.random(59)),
  );
  const busy = new Set(recent);
  for (const [index, start] of [...starts, ...recent].entries()) {
    const farm = pickFarm(ctx, 24);
    const category = ctx.pick(categories.get(farm.profile.id)!);
    const potted = farm.profile.slug === ctx.newFarmSlug(3);
    const shared = !potted && growers(category).length > 1 && ctx.chance(38);
    const end = busy.has(start) ? 'completed' : weighted(ctx.random, WHOLESALE_ENDS);
    const options: WholesaleOptions = {
      start,
      end,
      buyer: pickBuyer(ctx, start, 13, farm),
      farm,
      category,
      scope: ctx.chance(55) ? 'general' : 'targeted',
      farms: shared ? 2 : 1,
      plan: ctx.chance(60),
      payUpfront: ctx.chance(12),
      shortClose: end === 'completed' && !shared && ctx.chance(4),
      ...(end === 'disputed'
        ? { verdict: verdicts[disputes % verdicts.length]!, disputeCase: disputes++ % 5 }
        : {}),
    };
    entries.push({ label: `đơn sỉ ${index + 1} (${end})`, story: wholesaleStory(ctx, options) });
  }

  const byFarm = new Map<string, RetailItem[]>();
  for (const item of items) byFarm.set(item.farmId, [...(byFarm.get(item.farmId) ?? []), item]);
  const shops = ctx.farms.filter(({ profile }) => byFarm.has(profile.id));
  const main = ctx.farm(ctx.newFarmSlug(0));
  const claims = ['partial_refund', 'full_refund', 'rejected'] as const;
  let claimed = 0;
  for (const [index, start] of spread(ctx, size(760), HISTORY_DAYS - 12, 1).entries()) {
    const farm = ctx.chance(22) ? main : ctx.pick(shops);
    const basket = [ctx.pick(byFarm.get(farm.profile.id)!)];
    const more = ctx.random(100);
    if (more < 26) basket.push(ctx.pick(byFarm.get(farm.profile.id)!));
    else if (more < 36) basket.push(ctx.pick(byFarm.get(ctx.pick(shops).profile.id)!));
    const unique = [...new Map(basket.map((item) => [item.variantId, item])).values()];
    const end = weighted(ctx.random, RETAIL_ENDS);
    entries.push({
      label: `đơn lẻ ${index + 1} (${end})`,
      story: retailStory(ctx, {
        start,
        end,
        buyer: pickBuyer(ctx, start, 9, farm),
        items: unique,
        method: end !== 'expired' && ctx.chance(38) ? 'cod' : 'online',
        verdict: end === 'disputed' ? claims[claimed++ % claims.length]! : undefined,
      }),
    });
  }

  entries.push(...(await planVisits(ctx, size(190))));
  for (const [index, start] of spread(ctx, size(46), HISTORY_DAYS - 20, 2).entries()) {
    const farm = pickFarm(ctx, 26);
    entries.push({
      label: `hỏi vườn ${index + 1}`,
      story: conversation(ctx, {
        context: 'farm_inquiry',
        contextId: farm.profile.id,
        buyer: pickBuyer(ctx, start, 8, farm),
        farm,
        start,
        productId: ctx.chance(50) ? byFarm.get(farm.profile.id)?.[0]?.productId : undefined,
      }),
    });
  }
  entries.push({ label: 'rút tiền', story: payoutCycles(ctx) });
  entries.push({ label: 'chi hoàn', story: refundCycles(ctx) });
  entries.push({ label: 'giá sỉ', story: priceWeeks(ctx) });
  return entries;
}

async function planVisits(ctx: ShowcaseContext, count: number): Promise<Entry[]> {
  const experiences = await ctx.manager.find(TourExperience, {
    where: { status: 'active', artisanId: In(ctx.farms.map(({ profile }) => profile.id)) },
    order: { title: 'ASC' },
  });
  const taken = new Set(
    (await ctx.manager.findBy(TourSlot, { experienceId: In(experiences.map(({ id }) => id)) })).map(
      (slot) => `${slot.experienceId}|${String(slot.visitDate).slice(0, 10)}`,
    ),
  );
  const entries: Entry[] = [];
  for (const [index, when] of spread(ctx, count, HISTORY_DAYS - 26, 1).entries()) {
    const experience = ctx.pick(experiences);
    const farm = ctx.farmById(experience.artisanId);
    // Vé loa kèn chỉ có trong tháng 3–4; tháng khác dời sang trải nghiệm của vườn chính.
    let date = vnDate(when);
    const lily = experience.title.startsWith('Mùa loa kèn');
    if (lily && !['03', '04'].includes(date.slice(5, 7)))
      date = `${date.slice(0, 4) === ctx.today.slice(0, 4) ? date.slice(0, 4) : ctx.today.slice(0, 4)}-04-${String(1 + ctx.random(24)).padStart(2, '0')}`;
    if (date >= ctx.today || date < ctx.day(HISTORY_DAYS - 26)) continue;
    const key = `${experience.id}|${date}`;
    if (taken.has(key)) continue;
    taken.add(key);
    const openedAt = dayAt(new Date(`${date}T00:00:00+07:00`), -6, 9);
    const cancelled = ctx.chance(3);
    const parties = 1 + ctx.random(4);
    const people = new Map<string, Buyer>();
    while (people.size < parties) {
      const buyer = pickBuyer(ctx, openedAt, 12, farm);
      if (
        people.has(buyer.user.id) &&
        people.size >= ctx.buyers.filter(({ since }) => since < openedAt).length
      )
        break;
      people.set(buyer.user.id, buyer);
    }
    entries.push({
      label: `tham quan ${index + 1}`,
      story: tourStory(ctx, {
        experience,
        farm,
        category: ctx.categoryIndex(farm.profile.mainCategoryId),
        date,
        hours: TOUR_HOURS[experience.type],
        maxGuests: 20,
        openedAt,
        cancelled,
        bookings: [...people.values()].map((buyer) => ({
          buyer,
          guests: 1 + ctx.random(experience.type === 'group_tour' ? 5 : 4),
          end: cancelled ? 'confirmed' : weighted(ctx.random, BOOKING_ENDS),
          after: (1 + ctx.random(100)) * HOUR,
        })),
      }),
    });
  }
  return entries;
}

/** Cuối mỗi tháng các vườn rút phần lớn số dư; Ban quản lý duyệt rồi chuyển khoản trong hai ngày. */
async function* payoutCycles(ctx: ShowcaseContext): Story {
  const payouts = ctx.app.get(PayoutsService);
  const finance = ctx.operator('finance-admin');
  let serial = 1;
  // Kỳ gần nhất cách đây 11 ngày, nên ví của vườn luôn có một lượt đã chi trong tháng.
  for (let ago = 11 + 30 * 11; ago >= 11; ago -= 30) {
    const day = dayAt(ctx.now, -ago, 9);
    const requested: string[] = [];
    for (const [index, farm] of ctx.farms.entries()) {
      yield later(day, index * 9 * MINUTE);
      const wallet = await ctx.manager.findOneBy(FarmWallet, { artisanId: farm.profile.id });
      const available = Number(wallet?.availableBalanceVnd ?? 0);
      if (available < 400_000 || (index > 0 && !ctx.chance(82))) continue;
      const amount = Math.floor((available * (0.6 + ctx.random(35) / 100)) / 10_000) * 10_000;
      requested.push((await payouts.request(farm.user, String(amount))).id);
    }
    const approved: string[] = [];
    for (const [index, id] of requested.entries()) {
      yield later(day, DAY + index * 6 * MINUTE);
      if (ctx.chance(5))
        await payouts.transition(
          finance,
          id,
          'rejected',
          undefined,
          'Tên chủ tài khoản không khớp hồ sơ vườn, hãy cập nhật rồi gửi lại',
        );
      else {
        await payouts.transition(finance, id, 'approved');
        approved.push(id);
      }
    }
    for (const [index, id] of approved.entries()) {
      yield later(day, 2 * DAY + index * 5 * MINUTE);
      const reference = `FT${vnDate(ctx.clock.now()).replaceAll('-', '')}${String(serial++).padStart(4, '0')}`;
      await payouts.transition(finance, id, 'paid', reference);
    }
  }
}

/** Mỗi tuần tài chính chi các khoản hoàn đã chờ; khoản của vài ngày gần nhất vẫn còn trong hàng đợi. */
async function* refundCycles(ctx: ShowcaseContext): Story {
  const refunds = ctx.app.get(RefundsService);
  const finance = ctx.operator('finance-admin');
  const waiting = new Set(ctx.buyers);
  let serial = 1;
  for (let ago = HISTORY_DAYS - 24; ago >= 9; ago -= 7) {
    yield dayAt(ctx.now, -ago, 16);
    // Bốn phần năm số khách khai sẵn tài khoản nhận hoàn; người còn lại chỉ khai khi có khoản chờ quá mười ngày.
    const overdue = new Set(
      (await refunds.list('pending', 1, 100)).items
        .filter(({ createdAt }) => createdAt < later(ctx.clock.now(), -10 * DAY))
        .map(({ customer }) => customer.email),
    );
    for (const buyer of [...waiting])
      if (
        buyer.since < ctx.clock.now() &&
        (ctx.buyers.indexOf(buyer) % 5 !== 4 || overdue.has(buyer.user.email))
      ) {
        await refunds.saveAccount(buyer.user, {
          bankCode: ctx.pick(['VCB', 'TCB', 'BIDV', 'MBB']),
          accountNumber: `00000${String(10000 + ctx.buyers.indexOf(buyer))}`,
          accountHolder: 'TAI KHOAN MINH HOA',
        });
        waiting.delete(buyer);
      }
    const { items } = await refunds.list('pending', 1, 100);
    for (const item of items) {
      const ours = item.customer.email.endsWith(DEMO_DOMAIN) && item.createdAt < ctx.clock.now();
      const gateway = !item.originProviders.includes('cod');
      if (!ours || (!item.account && !gateway)) continue;
      await refunds.complete(finance, item.id, {
        method: item.account ? 'bank_transfer' : 'gateway',
        bankReference: `RF${vnDate(ctx.clock.now()).replaceAll('-', '')}${String(serial++).padStart(4, '0')}`,
        note: item.account ? undefined : 'Hoàn qua cổng thanh toán đã thu tiền.',
      });
    }
  }
}

export function isoWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const first = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - first) / DAY + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Bảng giá sỉ mỗi thứ Hai, giá nhích lên trước ngày lễ; tuần đã có giá thì giữ nguyên. */
async function* priceWeeks(ctx: ShowcaseContext): Story {
  const board = ctx.app.get(PriceBoardService);
  const known = new Set(
    (
      await ctx.db.query(`SELECT DISTINCT "effectiveWeek" AS week FROM wholesale_price_entries`)
    ).map(({ week }: { week: string }) => week),
  );
  const weekday = (new Date(`${ctx.today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const drift = PRICE_LABELS.map(() => 0.45);
  for (let ago = 54 * 7 + weekday; ago >= 0; ago -= 7) {
    yield dayAt(ctx.now, -ago, 6, 30);
    const week = isoWeek(ctx.day(ago));
    if (known.has(week)) continue;
    // Giá đi trước nhu cầu hai tuần.
    const month = Number(addDays(ctx.day(ago), 14).slice(5, 7));
    for (const [index, row] of PRICE_LABELS.entries()) {
      // Mỗi loại hoa lên xuống theo sản lượng riêng của tuần, không cùng một chiều.
      const target = 0.2 + (SEASON[month - 1]! - 0.65) * 0.42 + ctx.random(56) / 100 - 0.16;
      const previous = drift[index]!;
      const next = previous + (target - previous) * 0.55;
      drift[index] = next;
      const [low, high] = STEM_PRICE_BANDS[row.category]!;
      const middle = low + (high - low) * next;
      const round = (value: number) => Math.max(500, Math.round(value / 100) * 100);
      await board.create(ctx.operator('moderator'), {
        categoryId: ctx.category(row.category).id,
        flowerLabel: row.label,
        grade: row.grade,
        unit: row.unit,
        minPriceVnd: String(round(middle * 0.9)),
        maxPriceVnd: String(round(middle * 1.12)),
        trend: next - previous > 0.04 ? 'up' : previous - next > 0.04 ? 'down' : 'flat',
        effectiveWeek: week,
        note: next - previous > 0.16 ? 'Khách gom hàng trước ngày lễ.' : undefined,
      });
    }
  }
}

/** Buổi tham quan mở bán cho những tuần tới, đủ ngày để khách chọn. */
export async function openVisits(ctx: ShowcaseContext, days: number): Promise<number> {
  const experiences = await ctx.manager.findBy(TourExperience, {
    status: 'active',
    artisanId: In(ctx.farms.map(({ profile }) => profile.id)),
  });
  const rows = await ctx.manager.findBy(TourSlot, {
    experienceId: In(experiences.map(({ id }) => id)),
  });
  const taken = new Set(
    rows.map((slot) => `${slot.experienceId}|${String(slot.visitDate).slice(0, 10)}`),
  );
  let created = 0;
  for (const experience of experiences)
    for (let ahead = 1; ahead <= days; ahead++) {
      const date = addDays(ctx.today, ahead);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      const open = [0, 6].includes(weekday) || (ahead + ctx.hash(experience.id)) % 3 === 0;
      if (!open || taken.has(`${experience.id}|${date}`)) continue;
      await ctx.manager.insert(TourSlot, {
        experienceId: experience.id,
        visitDate: date,
        ...TOUR_HOURS[experience.type],
        maxGuests: [0, 6].includes(weekday) ? 24 : 14,
        priceOverrideVnd:
          [0, 6].includes(weekday) && experience.type === 'workshop'
            ? String(Math.round((Number(experience.pricePerGuestVnd) * 1.15) / 1000) * 1000)
            : null,
      });
      created += 1;
    }
  return created;
}
