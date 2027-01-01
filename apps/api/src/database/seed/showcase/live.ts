import { In } from 'typeorm';
import { addDays } from '../../../common/dates.js';
import { FarmWallet } from '../../../modules/payments/payments.entities.js';
import { PayoutsService } from '../../../modules/payments/payouts.service.js';
import { QuotationRequest } from '../../../modules/quotations/quotation.entities.js';
import { TourExperience } from '../../../modules/tourism/tourism.entities.js';
import { DEMO_DOMAIN, type Farm, type ShowcaseContext } from './context.js';
import { farmCategories, retailItems } from './market.js';
import { retailStory, type RetailEnd, type RetailItem } from './retail.js';
import { conversation } from './stories.js';
import { DAY, HOUR, later, type Story } from './timeline.js';
import { tourStory } from './tours.js';
import { wholesaleStory, type WholesaleEnd, type WholesaleOptions } from './wholesale.js';

type Entry = { label: string; story: Story };

/** Hạn của các ca đang mở được nối dài từ 12 tới 32 ngày, để bộ trình diễn không tự trôi hết trạng thái. */
const OPEN_DAYS = 12;

/**
 * [trạng thái, số ngày trước, số ngày tới hạn giao, dùng khách chính, dùng vườn chính, tùy chọn].
 * Mỗi trạng thái có ít nhất một ca của khách chính và một ca của vườn chính để hai tài khoản đăng nhập
 * trình diễn thấy đủ màn hình.
 */
type Case = readonly [WholesaleEnd, number, number, boolean, boolean, Partial<WholesaleOptions>?];
const TET = { leadDays: 40, biddingDays: 24 } as const;
const WHOLESALE_CASES: readonly Case[] = [
  ['draft', 1, 30, true, false],
  ['draft', 4, 36, true, true, { scope: 'general' }],
  ['sent', 1, 40, true, false, { ...TET, scope: 'general' }],
  ['sent', 1, 38, false, true, { ...TET }],
  ['sent', 0, 41, false, true, { ...TET }],
  ['bidding', 3, 42, true, true, { ...TET, scope: 'general', bidders: 4, quantity: 3000 }],
  ['bidding', 2, 41, false, true, { ...TET, scope: 'general', bidders: 3 }],
  ['bidding', 4, 39, false, false, { ...TET, scope: 'general', bidders: 2 }],
  ['revision', 2, 38, true, true, { ...TET }],
  ['revision', 3, 40, false, true, { ...TET }],
  ['coordination', 3, 40, false, true, { ...TET, farms: 2, quantity: 5000 }],
  ['coordination', 2, 42, true, false, { ...TET, farms: 2, quantity: 4000 }],
  ['plan_draft', 4, 40, false, true, { ...TET, farms: 2, quantity: 3600 }],
  ['plan_sent', 4, 41, true, true, { ...TET, farms: 2, quantity: 4800 }],
  ['awaiting_deposit', 1, 35, true, true, { ...TET }],
  ['awaiting_deposit', 1, 36, false, false, { ...TET }],
  ['receipt', 1, 34, true, false, { ...TET }],
  ['receipt', 1, 33, false, true, { ...TET }],
  ['pending', 2, 34, false, true, { ...TET }],
  ['pending', 2, 36, true, false, { ...TET }],
  ['in_production', 5, 20, true, true],
  ['in_production', 4, 24, false, true, { farms: 2 }],
  ['in_production', 6, 18, false, false],
  // Hai đơn đã quá ngày cam kết để Ban quản lý thấy việc cần xử lý.
  ['in_production', 9, 8, false, true],
  ['packed', 10, 8, false, false, { packAfter: 8 }],
  ['reallocation', 4, 26, false, true, { ...TET, scope: 'general', bidders: 4 }],
  ['reallocation', 5, 28, true, false, { ...TET, scope: 'general', bidders: 4 }],
  ['balance_due', 6, 14, true, true, { payUpfront: false, packAfter: 5 }],
  ['balance_due', 6, 19, false, true, { payUpfront: false, packAfter: 5 }],
  ['packed', 6, 16, false, true, { packAfter: 5 }],
  ['planned', 6, 13, true, true, { mode: 'farm_delivery', packAfter: 5 }],
  ['planned', 6, 17, false, false, { mode: '3pl', packAfter: 5 }],
  ['planned', 6, 21, false, true, { farms: 2, plan: true, packAfter: 5 }],
  ['in_transit', 7, 12, true, true, { mode: 'farm_delivery', packAfter: 6 }],
  ['in_transit', 7, 15, false, false, { mode: '3pl', packAfter: 6 }],
  ['in_transit', 7, 18, true, false, { farms: 2, plan: false, packAfter: 6 }],
  ['complaint', 7, 14, true, true, { mode: 'farm_delivery', packAfter: 5 }],
  ['complaint', 7, 16, false, false, { mode: '3pl', packAfter: 5 }],
  ['partial', 7, 20, true, true, { mode: 'farm_delivery', packAfter: 5 }],
  ['delivered', 7, 8, true, true, { mode: 'farm_delivery', packAfter: 5 }],
  ['delivered', 7, 9, false, true, { mode: '3pl', packAfter: 5 }],
  ['dispute_draft', 8, 8, true, false, { disputeCase: 0, packAfter: 5 }],
  ['dispute_awaiting', 8, 8, true, true, { disputeCase: 1, packAfter: 5 }],
  ['dispute_awaiting', 8, 9, false, false, { disputeCase: 3, packAfter: 5 }],
  ['dispute_mediation', 9, 8, true, true, { disputeCase: 2, packAfter: 5 }],
  ['dispute_mediation', 9, 8, false, false, { disputeCase: 0, packAfter: 5 }],
  [
    'dispute_resolved',
    10,
    9,
    false,
    true,
    { disputeCase: 1, verdict: 'partial_refund', packAfter: 5 },
  ],
  ['dispute_replacement', 10, 9, true, true, { disputeCase: 0, packAfter: 5 }],
];

const RETAIL_CASES: readonly (readonly [RetailEnd, number, boolean, boolean, 'cod' | 'online'])[] =
  [
    ['pending_payment', 0.02, true, true, 'online'],
    ['pending_payment', 0.03, false, false, 'online'],
    ['confirmed', 0.1, true, false, 'online'],
    ['confirmed', 0.15, false, true, 'cod'],
    ['confirmed', 0.2, false, true, 'online'],
    ['preparing', 0.5, true, true, 'cod'],
    ['preparing', 0.6, false, true, 'online'],
    ['in_transit', 1.2, true, true, 'online'],
    ['in_transit', 1.3, false, true, 'cod'],
    ['redelivery', 1.4, false, true, 'online'],
    ['delivered', 1.5, true, true, 'online'],
    ['delivered', 1.6, false, true, 'cod'],
    ['dispute_draft', 1.8, true, false, 'online'],
    ['dispute_awaiting', 2, true, true, 'online'],
    ['dispute_awaiting', 2.1, false, false, 'cod'],
    ['dispute_mediation', 3, true, true, 'online'],
    ['dispute_mediation', 3.1, false, false, 'online'],
    ['dispute_resolved', 4, true, true, 'online'],
  ];

export async function planLive(ctx: ShowcaseContext): Promise<Entry[]> {
  const entries: Entry[] = [];
  const main = ctx.farm(ctx.newFarmSlug(0));
  const buyer = ctx.buyers[0]!;
  const categories = await farmCategories(ctx);
  const growers = (category: number) =>
    ctx.farms.filter(({ profile }) => categories.get(profile.id)!.includes(category));
  const rest = ctx.farms.filter(
    ({ profile }) => profile.id !== main.profile.id && profile.slug !== ctx.newFarmSlug(3),
  );
  for (const [index, [end, ago, lead, ownBuyer, ownFarm, extra]] of WHOLESALE_CASES.entries()) {
    const shared = (extra?.farms ?? 1) > 1 || extra?.scope === 'general';
    let farm: Farm = ownFarm ? main : rest[(index * 5) % rest.length]!;
    let choices = categories.get(farm.profile.id)!;
    // Đơn chia vườn cần loại hoa có từ hai vườn trồng trở lên.
    if (shared) {
      choices = choices.filter((category) => growers(category).length > 2);
      if (!choices.length) {
        farm = rest.find(({ profile }) =>
          categories.get(profile.id)!.some((category) => growers(category).length > 2),
        )!;
        choices = categories
          .get(farm.profile.id)!
          .filter((category) => growers(category).length > 2);
      }
    }
    entries.push({
      label: `đơn sỉ đang mở (${end})`,
      story: wholesaleStory(ctx, {
        start: later(ctx.now, -ago * DAY - (3 + (index % 7)) * HOUR),
        end,
        buyer: ownBuyer ? buyer : ctx.buyers[1 + ((index * 3) % (ctx.buyers.length - 1))]!,
        farm,
        category: choices[index % choices.length]!,
        leadDays: lead,
        ...extra,
      }),
    });
  }
  entries.push(...(await planRetail(ctx, RETAIL_CASES)));
  entries.push(...(await planVisits(ctx)));
  for (const [index, farm] of [main, main, rest[0]!].entries())
    entries.push({
      label: 'tin nhắn mới',
      story: conversation(ctx, {
        context: 'farm_inquiry',
        contextId: farm.profile.id,
        buyer: index === 0 ? ctx.buyers[4]! : index === 1 ? ctx.buyers[9]! : buyer,
        farm,
        start: later(ctx.now, -(5 + index * 9) * HOUR),
        unread: true,
        script: index,
      }),
    });
  entries.push({ label: 'rút tiền đang chờ', story: openPayouts(ctx) });
  return entries;
}

async function planRetail(ctx: ShowcaseContext, cases: typeof RETAIL_CASES): Promise<Entry[]> {
  const main = ctx.farm(ctx.newFarmSlug(0));
  const buyer = ctx.buyers[0]!;
  const items = await retailItems(ctx);
  const own = items.filter(({ farmId }) => farmId === main.profile.id);
  const others = items.filter(
    ({ farmId }) => farmId !== main.profile.id && ctx.farmById(farmId).profile.codEnabled,
  );
  const from = (list: RetailItem[], index: number) => list[(index * 7) % list.length]!;
  const entries: Entry[] = cases.map(([end, ago, ownBuyer, ownFarm, method], index) => ({
    label: `đơn lẻ đang mở (${end})`,
    story: retailStory(ctx, {
      start: later(ctx.now, -ago * DAY),
      end,
      buyer: ownBuyer ? buyer : ctx.buyers[2 + ((index * 5) % (ctx.buyers.length - 2))]!,
      items: ownFarm
        ? [...new Set([from(own, index), from(own, index + 3)])]
        : [from(others, index)],
      method,
    }),
  }));
  // Giỏ hàng còn đồ của khách chính, lấy từ hai vườn.
  entries.push({
    label: 'giỏ hàng',
    story: retailStory(ctx, {
      start: ctx.now,
      end: 'cart',
      buyer,
      items: [from(own, 1), from(own, 5), from(others, 11)],
      method: 'online',
    }),
  });
  return entries;
}

async function planVisits(ctx: ShowcaseContext): Promise<Entry[]> {
  const experiences = await ctx.manager.find(TourExperience, {
    where: { status: 'active', artisanId: In(ctx.farms.map(({ profile }) => profile.id)) },
    order: { title: 'ASC' },
  });
  const main = ctx.farm(ctx.newFarmSlug(0));
  const mine = experiences.filter(({ artisanId }) => artisanId === main.profile.id);
  const [first, second, third] = [mine[0]!, mine[1] ?? mine[0]!, mine[2] ?? mine[0]!];
  const elsewhere = experiences.filter(({ artisanId }) => artisanId !== main.profile.id);
  const buyers = ctx.buyers;
  const visit = (
    experience: TourExperience,
    ahead: number,
    bookings: Parameters<typeof tourStory>[1]['bookings'],
    extra: { cancelled?: boolean } = {},
  ): Entry => {
    const farm = ctx.farmById(experience.artisanId);
    const endMinutes = 15 * 60 + experience.durationMinutes;
    const endTime = `${Math.floor(endMinutes / 60)}:${String(endMinutes % 60).padStart(2, '0')}`;
    return {
      label: `tham quan đang mở (${ahead} ngày)`,
      story: tourStory(ctx, {
        experience,
        farm,
        category: ctx.categoryIndex(farm.profile.mainCategoryId),
        date: ctx.day(-ahead),
        hours: { startTime: '15:00', endTime },
        maxGuests: 20,
        openedAt: later(ctx.now, Math.min(-2, ahead - 5) * DAY),
        bookings,
        ...extra,
      }),
    };
  };
  return [
    visit(first, 3, [
      { buyer: buyers[0]!, guests: 3, end: 'confirmed', after: 9 * HOUR },
      { buyer: buyers[3]!, guests: 2, end: 'confirmed', after: 20 * HOUR },
      { buyer: buyers[7]!, guests: 5, end: 'confirmed', after: 30 * HOUR },
      { buyer: buyers[11]!, guests: 2, end: 'cancelled', after: 34 * HOUR },
    ]),
    visit(second, 10, [
      { buyer: buyers[0]!, guests: 2, end: 'pending', after: 47.8 * HOUR },
      { buyer: buyers[5]!, guests: 4, end: 'confirmed', after: 12 * HOUR },
    ]),
    visit(third, 17, [
      { buyer: buyers[8]!, guests: 6, end: 'confirmed', after: 12 * HOUR },
      { buyer: buyers[14]!, guests: 2, end: 'pending', after: 47.7 * HOUR },
    ]),
    visit(elsewhere[0]!, 6, [{ buyer: buyers[0]!, guests: 2, end: 'confirmed', after: 6 * HOUR }]),
    visit(first, -1, [
      { buyer: buyers[0]!, guests: 2, end: 'reported', after: 10 * HOUR },
      { buyer: buyers[6]!, guests: 3, end: 'completed', after: 12 * HOUR },
    ]),
    visit(elsewhere.at(-1)!, -1, [
      { buyer: buyers[10]!, guests: 4, end: 'reported', after: 10 * HOUR },
    ]),
    visit(
      second,
      -3,
      [
        { buyer: buyers[0]!, guests: 2, end: 'confirmed', after: 8 * HOUR },
        { buyer: buyers[12]!, guests: 2, end: 'confirmed', after: 11 * HOUR },
      ],
      { cancelled: true },
    ),
  ];
}

/** Hàng đợi rút tiền của Tài chính: đang chờ duyệt, đã duyệt chờ chuyển, và một yêu cầu vừa bị từ chối. */
async function* openPayouts(ctx: ShowcaseContext): Story {
  const payouts = ctx.app.get(PayoutsService);
  const finance = ctx.operator('finance-admin');
  const states = [
    'requested',
    'approved',
    'requested',
    'rejected',
    'requested',
    'approved',
  ] as const;
  let index = 0;
  const main = ctx.farm(ctx.newFarmSlug(0));
  const ordered = [
    main,
    main,
    ...ctx.farms.filter(({ profile }) => profile.id !== main.profile.id),
  ];
  for (const farm of ordered) {
    if (index >= states.length) return;
    yield later(ctx.now, -(30 - index * 4) * HOUR);
    const wallet = await ctx.manager.findOneBy(FarmWallet, { artisanId: farm.profile.id });
    const available = Number(wallet?.availableBalanceVnd ?? 0);
    if (available < 250_000) continue;
    const amount = Math.floor((available * 0.35) / 10_000) * 10_000;
    const { id } = await payouts.request(farm.user, String(Math.max(100_000, amount)));
    const state = states[index++]!;
    if (state === 'requested') continue;
    yield later(ctx.clock.now(), 2 * HOUR);
    if (state === 'approved') await payouts.transition(finance, id, 'approved');
    else
      await payouts.transition(
        finance,
        id,
        'rejected',
        undefined,
        'Số tài khoản thiếu một chữ số, hãy kiểm tra lại',
      );
  }
}

/**
 * Nối dài hạn xử lý của những ca đang mở thuộc bộ trình diễn, mỗi ca một hạn khác nhau. Chỉ đụng cột hạn, chỉ
 * với khách `.example`; sổ tiền và lịch sử giữ nguyên.
 */
export async function holdOpenCases(ctx: ShowcaseContext): Promise<void> {
  const until = later(ctx.now, OPEN_DAYS * DAY);
  const demo = `(SELECT id FROM accounts WHERE email LIKE '%${DEMO_DOMAIN}')`;
  const due = (id: string) =>
    `$1::timestamptz + mod(abs(hashtext(${id}::text)), 20 * 24 * 60) * interval '1 minute'`;
  const statements = [
    `UPDATE orders o SET "depositDueAt" = ${due('o.id')} FROM quotation_requests q
      WHERE q.id = o."requestId" AND q."buyerId" IN ${demo} AND o.status = 'awaiting_deposit'`,
    `UPDATE allocations a SET "inspectionEndsAt" = ${due('a.id')} FROM orders o JOIN quotation_requests q ON q.id = o."requestId"
      WHERE o.id = a."orderId" AND q."buyerId" IN ${demo} AND a.status = 'delivered'`,
    `UPDATE retail_orders SET "inspectionEndsAt" = ${due('id')} WHERE "buyerId" IN ${demo} AND status = 'delivered'`,
    `UPDATE retail_orders SET "paymentExpiresAt" = ${due('id')} WHERE "buyerId" IN ${demo} AND status = 'pending_payment'`,
    `UPDATE tour_bookings SET "paymentExpiresAt" = ${due('id')} WHERE "buyerId" IN ${demo} AND status = 'pending_payment'`,
    `UPDATE disputes SET "vendorResponseDueAt" = ${due('id')} WHERE "buyerId" IN ${demo} AND status = 'awaiting_vendor_response'`,
    `UPDATE disputes d SET "replacementDueAt" = ${due('d.id')} FROM shipments s
      WHERE s."replacementDisputeId" = d.id AND s.status IN ('planned','in_transit') AND d."buyerId" IN ${demo}
        AND d."replacementDueAt" IS NOT NULL`,
  ];
  for (const sql of statements) await ctx.db.query(sql, [until]);
  await moveLateOrders(ctx);
}

/** Đơn đang làm đã quá ngày cam kết được dời hạn tới, chỉ giữ lại hai đơn trễ gần nhất làm ví dụ. */
async function moveLateOrders(ctx: ShowcaseContext): Promise<void> {
  const rows: { orderId: string; requestId: string }[] = await ctx.db.query(
    `SELECT o.id AS "orderId", q.id AS "requestId", max(a."committedOn") AS due
      FROM allocations a JOIN orders o ON o.id = a."orderId" JOIN quotation_requests q ON q.id = o."requestId"
      JOIN accounts b ON b.id = q."buyerId"
      WHERE b.email LIKE $1 AND a.status IN ('pending','in_production','packed','in_transit') AND a."committedOn" < $2
      GROUP BY o.id, q.id ORDER BY due DESC, o.id`,
    [`%${DEMO_DOMAIN}`, ctx.today],
  );
  for (const { orderId, requestId } of rows.slice(2)) {
    const neededOn = addDays(ctx.today, 7 + (ctx.hash(orderId) % 18));
    await ctx.manager.update(QuotationRequest, requestId, { neededOn });
    await ctx.db.query(
      `UPDATE allocations SET "committedOn" = $2 WHERE "orderId" = $1 AND status IN ('pending','in_production','packed','in_transit')`,
      [orderId, addDays(neededOn, -1)],
    );
  }
}

/** Các bước đơn lẻ trôi nhanh (tự hủy sau khoảng ba ngày): thêm lại đúng những bước đang thiếu. */
export async function planMissingRetail(ctx: ShowcaseContext): Promise<Entry[]> {
  const rows: { status: string; count: string }[] = await ctx.db.query(
    `SELECT r.status, count(*) AS count FROM retail_orders r JOIN accounts a ON a.id = r."buyerId"
      WHERE a.email LIKE $1 GROUP BY r.status`,
    [`%${DEMO_DOMAIN}`],
  );
  const have = new Map(rows.map(({ status, count }) => [status, Number(count)]));
  return planRetail(
    ctx,
    RETAIL_CASES.filter(
      ([end]) =>
        ['pending_payment', 'confirmed', 'preparing', 'in_transit', 'delivered'].includes(end) &&
        (have.get(end) ?? 0) < 2,
    ),
  );
}
