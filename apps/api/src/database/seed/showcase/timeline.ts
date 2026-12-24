import type { ShowcaseContext } from './context.js';

/** Một câu chuyện: mỗi `yield` là thời điểm của bước kế tiếp. */
export type Story = AsyncGenerator<Date, void, void>;

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const later = (from: Date, ms: number) => new Date(from.getTime() + ms);

/** Giờ `hour` (giờ Việt Nam) của ngày cách `from` đúng `days` ngày. */
export function dayAt(from: Date, days: number, hour: number, minute = 0): Date {
  const local = new Date(from.getTime() + 7 * HOUR);
  return new Date(
    Date.UTC(
      local.getUTCFullYear(),
      local.getUTCMonth(),
      local.getUTCDate() + days,
      hour - 7,
      minute,
    ),
  );
}

export async function* once(at: Date, run: () => Promise<unknown>): Story {
  yield at;
  await run();
}

/**
 * Chạy mọi câu chuyện đan xen theo đúng thứ tự thời gian: bước sớm nhất chạy trước. Nhờ vậy số thứ tự sổ ký
 * quỹ, số hóa đơn, ví và lượt rút tiền khớp với trình tự ngoài đời. Bước rơi vào tương lai bị bỏ, giao dịch
 * dừng ở trạng thái đang diễn ra; với `clampToNow` bước đó chạy ngay tại thời điểm hiện tại.
 */
export async function runTimeline(
  ctx: ShowcaseContext,
  stories: { label: string; story: Story }[],
  options: { clampToNow?: boolean } = {},
): Promise<number> {
  const queue: { at: number; order: number; label: string; story: Story }[] = [];
  let failures = 0;
  const push = (entry: (typeof queue)[number]) => {
    let low = 0;
    let high = queue.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const other = queue[middle]!;
      // Hàng đợi giảm dần để lấy bước sớm nhất bằng `pop`.
      if (other.at > entry.at || (other.at === entry.at && other.order > entry.order))
        low = middle + 1;
      else high = middle;
    }
    queue.splice(low, 0, entry);
  };
  const advance = async (label: string, story: Story, order: number) => {
    try {
      const { value, done } = await story.next();
      if (!done && value) push({ at: value.getTime(), order, label, story });
    } catch (error) {
      failures += 1;
      const detail = error as { message?: string; response?: unknown };
      ctx.log(
        `  ! ${label} dừng ở ${ctx.clock.now().toISOString()}: ${detail.message} ${JSON.stringify(detail.response ?? '')}`,
      );
    }
  };
  for (const [order, { label, story }] of stories.entries()) await advance(label, story, order);
  let steps = 0;
  let clock = 0;
  while (queue.length) {
    const next = queue.pop()!;
    if (next.at > ctx.now.getTime() && !options.clampToNow) continue;
    // Bước hẹn sớm hơn việc vừa làm vẫn xảy ra sau nó: đồng hồ không lùi.
    ctx.clock.set(new Date(Math.min(Math.max(next.at, clock), ctx.now.getTime())));
    clock = ctx.clock.now().getTime();
    await advance(next.label, next.story, next.order);
    if (++steps % 2000 === 0)
      ctx.log(`  ${steps} bước, tới ngày ${ctx.clock.now().toISOString().slice(0, 10)}`);
  }
  ctx.clock.set(ctx.now);
  return failures;
}
