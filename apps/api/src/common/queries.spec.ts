import type { EntityManager } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { readQueries } from './queries.js';

describe('Đọc dữ liệu khi trả kết quả của một giao dịch', () => {
  const transaction = { queryRunner: {} } as EntityManager;
  it('đợi từng truy vấn trên cùng kết nối, ngừng ngay khi có lỗi', async () => {
    const events: string[] = [];
    await expect(
      readQueries(
        transaction,
        async () => {
          events.push('start');
          await Promise.resolve();
          events.push('done');
        },
        () => {
          events.push('error');
          throw new Error('Không thể đọc dữ liệu');
        },
        () => events.push('after'),
      ),
    ).rejects.toThrow('Không thể đọc dữ liệu');
    expect(events).toEqual(['start', 'done', 'error']);
  });
  it('các truy vấn độc lập có thể chạy cùng lúc, giữ thứ tự kết quả', async () => {
    const events: string[] = [];
    const values = await readQueries(
      undefined,
      async () => {
        await Promise.resolve();
        events.push('first');
        return 12;
      },
      () => {
        events.push('second');
        return 'ok';
      },
    );
    expect(events).toEqual(['second', 'first']);
    expect(values).toEqual([12, 'ok']);
  });
});
