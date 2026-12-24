import { describe, expect, it } from 'vitest';
import { sweepEach } from './sweep.js';

describe('sweepEach', () => {
  it('vẫn xử lý các bản ghi sau bản ghi lỗi và gom lỗi ở cuối', async () => {
    const done: number[] = [];
    const run = sweepEach([1, 2, 3], async (item) => {
      if (item === 2) throw new Error('hỏng');
      done.push(item);
    });
    await expect(run).rejects.toBeInstanceOf(AggregateError);
    expect(done).toEqual([1, 3]);
  });

  it('không ném khi mọi bản ghi đều xong', async () => {
    await expect(sweepEach([1, 2], async () => undefined)).resolves.toBeUndefined();
  });
});
