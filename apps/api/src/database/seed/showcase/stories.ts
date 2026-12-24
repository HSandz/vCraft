import { MessagingService } from '../../../modules/messaging/messaging.service.js';
import { REVIEW_OWNER, ReviewsService } from '../../../modules/reviews/reviews.service.js';
import {
  CONVERSATIONS,
  HIDDEN_REVIEW_COMMENTS,
  HIDDEN_REVIEW_REASONS,
  REVIEW_PARTS,
  REVIEW_REPLIES,
} from './content.js';
import type { Buyer, Farm, ShowcaseContext } from './context.js';
import { HOUR, MINUTE, later, type Story } from './timeline.js';

type Rating = 1 | 2 | 3 | 4 | 5;

/** Đánh giá sau giao dịch, có thể kèm ảnh, phản hồi của vườn và quyết định ẩn của Ban quản lý. */
export async function* review(
  ctx: ShowcaseContext,
  input: {
    kind: 'wholesale' | 'retail' | 'tour';
    buyer: Buyer;
    farm: Farm;
    target: { allocationId?: string; retailOrderId?: string; tourBookingId?: string };
    category: number;
    after: Date;
    low?: boolean;
    pendingReply?: boolean;
  },
): Story {
  const reviews = ctx.app.get(ReviewsService);
  yield input.after;
  const roll = ctx.random(100);
  const overall: Rating = input.low
    ? ctx.pick([1, 2, 2, 3, 3, 4] as const)
    : roll < 64
      ? 5
      : roll < 88
        ? 4
        : roll < 96
          ? 3
          : roll < 99
            ? 2
            : 1;
  const hidden = !input.pendingReply && ctx.chance(2);
  const comment = hidden
    ? ctx.pick(HIDDEN_REVIEW_COMMENTS)
    : REVIEW_PARTS[input.kind][overall]
        .map((sentences, part) =>
          ctx.deal(`${input.farm.profile.id}|${input.kind}|${overall}|${part}`, sentences),
        )
        .filter(Boolean)
        .join(' ');
  const near = () => Math.min(5, Math.max(1, overall + ctx.pick([0, 0, 0, 1, -1])));
  const saved = await reviews.create(input.buyer.user, {
    ...input.target,
    overallRating: overall,
    freshnessRating: near(),
    packagingRating: near(),
    timelinessRating: near(),
    // Một phần khách chỉ chấm sao, không viết gì.
    comment: ctx.chance(12) && !hidden ? undefined : comment,
  });
  if (!hidden && overall >= 3 && ctx.chance(input.kind === 'tour' ? 45 : 26))
    await ctx.attach(
      REVIEW_OWNER,
      saved.id,
      ctx.reviewPhotos(input.kind, input.category),
      'Ảnh khách gửi kèm đánh giá',
      'public',
    );
  if (hidden) {
    yield later(input.after, (6 + ctx.random(30)) * HOUR);
    const index = HIDDEN_REVIEW_COMMENTS.indexOf(
      comment as (typeof HIDDEN_REVIEW_COMMENTS)[number],
    );
    await reviews.moderate(ctx.operator('moderator').id, saved.id, {
      status: 'hidden',
      reason: [HIDDEN_REVIEW_REASONS[1], HIDDEN_REVIEW_REASONS[2], HIDDEN_REVIEW_REASONS[0]][
        index
      ]!,
    });
    return;
  }
  if (input.pendingReply || !ctx.chance(overall <= 3 ? 75 : 45)) return;
  yield later(input.after, (3 + ctx.random(40)) * HOUR);
  await reviews.reply(
    input.farm.user,
    saved.id,
    ctx.deal(
      `${input.farm.profile.id}|reply|${overall >= 4}`,
      REVIEW_REPLIES[overall >= 4 ? 'good' : 'bad'],
    ),
  );
}

/** Hội thoại hai hoặc ba bên trong đúng ngữ cảnh giao dịch; `unread` để tin cuối còn mới với người nhận. */
export async function* conversation(
  ctx: ShowcaseContext,
  input: {
    context: 'farm_inquiry' | 'rfq_thread' | 'order_thread' | 'dispute_thread';
    contextId: string;
    buyer: Buyer;
    farm: Farm;
    start: Date;
    unread?: boolean;
    script?: number;
    productId?: string;
  },
): Story {
  const messaging = ctx.app.get(MessagingService);
  const scripts = CONVERSATIONS[input.context];
  const script = scripts[input.script ?? ctx.random(scripts.length)]!;
  const people = { b: input.buyer.user, f: input.farm.user, c: ctx.operator('coordinator') };
  let clock = input.start;
  yield clock;
  const opener = script[0]![0] === 'c' ? 'b' : script[0]![0];
  const thread = await messaging.open(people[input.context === 'farm_inquiry' ? 'b' : opener], {
    contextType: input.context,
    contextId: input.contextId,
    ...(input.context === 'farm_inquiry' ? {} : { artisanId: input.farm.profile.id }),
  });
  let last: { id: string } | null = null;
  const lines = input.unread ? script.slice(0, 1 + ctx.random(script.length - 1)) : script;
  for (const [index, [who, body]] of lines.entries()) {
    if (index > 0) {
      clock = later(clock, (2 + ctx.random(38)) * MINUTE);
      yield clock;
    }
    if (last) await messaging.read(people[who], thread!.id, last.id);
    last = (await messaging.send(people[who], thread!.id, {
      body,
      ...(index === 0 && input.productId
        ? { card: { type: 'product' as const, id: input.productId } }
        : {}),
    })) as { id: string };
  }
  if (!input.unread && last) {
    yield later(clock, 6 * MINUTE);
    for (const person of input.context === 'dispute_thread'
      ? (['b', 'f', 'c'] as const)
      : (['b', 'f'] as const))
      await messaging.read(people[person], thread!.id, last.id);
  }
}
