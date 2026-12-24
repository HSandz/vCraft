import { describe, expect, it } from 'vitest';
import type { ShowcaseContext } from './context.js';
import { isoWeek, weighted } from './market.js';
import { DAY, HOUR, dayAt, later, runTimeline, type Story } from './timeline.js';

const now = new Date('2026-12-24T03:00:00Z');

function fakeContext() {
  let current = new Date(0);
  const messages: string[] = [];
  const ctx = {
    now,
    clock: { now: () => current, set: (value: Date) => (current = value) },
    log: (message: string) => messages.push(message),
  } as unknown as ShowcaseContext;
  return { ctx, messages };
}

describe('dòng thời gian của bộ trình diễn', () => {
  it('đan xen các câu chuyện theo thời gian và bỏ bước rơi vào tương lai', async () => {
    const { ctx } = fakeContext();
    const seen: string[] = [];
    async function* story(name: string, start: Date, gaps: number[]): Story {
      let at = start;
      for (const [index, gap] of gaps.entries()) {
        at = later(at, gap);
        yield at;
        seen.push(`${name}${index}@${ctx.clock.now().toISOString().slice(0, 13)}`);
      }
    }
    const failures = await runTimeline(ctx, [
      { label: 'a', story: story('a', later(now, -10 * DAY), [0, 5 * DAY, 20 * DAY]) },
      { label: 'b', story: story('b', later(now, -7 * DAY), [0, DAY]) },
    ]);
    expect(failures).toBe(0);
    expect(seen).toEqual([
      'a0@2026-12-14T03',
      'b0@2026-12-17T03',
      'b1@2026-12-18T03',
      'a1@2026-12-19T03',
    ]);
    expect(ctx.clock.now()).toEqual(now);
  });

  it('clampToNow chạy nốt bước hẹn sau hiện tại, không đặt giờ tương lai', async () => {
    const { ctx } = fakeContext();
    const seen: Date[] = [];
    async function* story(): Story {
      yield later(now, 3 * HOUR);
      seen.push(ctx.clock.now());
    }
    await runTimeline(ctx, [{ label: 'a', story: story() }], { clampToNow: true });
    expect(seen).toEqual([now]);
  });

  it('một câu chuyện lỗi được đếm và ghi lại, câu chuyện khác vẫn chạy', async () => {
    const { ctx, messages } = fakeContext();
    let finished = false;
    async function* broken(): Story {
      yield later(now, -DAY);
      throw new Error('hết hoa');
    }
    async function* healthy(): Story {
      yield later(now, -HOUR);
      finished = true;
    }
    const failures = await runTimeline(ctx, [
      { label: 'hỏng', story: broken() },
      { label: 'ổn', story: healthy() },
    ]);
    expect(failures).toBe(1);
    expect(messages[0]).toContain('hỏng dừng ở');
    expect(finished).toBe(true);
  });

  it('dayAt tính theo ngày Việt Nam; tuần ISO qua năm mới; trọng số 0 không bao giờ được chọn', () => {
    // 23:30 ngày 24/12 giờ Việt Nam vẫn là ngày 24 dù UTC mới 16:30.
    expect(dayAt(new Date('2026-12-24T16:30:00Z'), 1, 8).toISOString()).toBe(
      '2026-12-25T01:00:00.000Z',
    );
    expect(isoWeek('2026-12-21')).toBe('2026-W52');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
    expect(isoWeek('2027-01-04')).toBe('2027-W01');
    const picks = [0, 1, 2, 3].map((roll) =>
      weighted(
        () => roll,
        [
          ['a', 1],
          ['b', 0],
          ['c', 3],
        ],
      ),
    );
    expect(picks).toEqual(['a', 'c', 'c', 'c']);
  });
});
