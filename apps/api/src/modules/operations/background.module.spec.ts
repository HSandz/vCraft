import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackgroundJobs } from './background.module.js';

/** Dựng BackgroundJobs với phụ thuộc giả; chỉ outbox và một tác vụ quét được quan sát. */
function jobs(processDue: () => Promise<unknown>) {
  const swept = vi.fn(async () => {});
  const runner = {
    isTransactionActive: false,
    connect: async () => {},
    startTransaction: async () => {},
    rollbackTransaction: async () => {},
    release: async () => {},
  };
  const database = { createQueryRunner: () => runner, transaction: async () => {} };
  const idle = { sweep: async () => {}, collectGarbage: async () => {} };
  const instance = new BackgroundJobs(
    ...([
      database,
      { now: () => new Date('2026-12-04T00:00:00Z') },
      { tryAcquireTransactionLock: async () => true },
      { sweep: swept },
      idle,
      idle,
      idle,
      idle,
      idle,
      idle,
      idle,
      { processDue },
      { recordJobFailure: () => {} },
      true,
    ] as unknown as ConstructorParameters<typeof BackgroundJobs>),
  );
  return { instance, swept };
}

describe('BackgroundJobs', () => {
  afterEach(() => vi.useRealTimers());

  it('gửi thông báo bị treo không hoãn chu kỳ quét kế tiếp', async () => {
    vi.useFakeTimers();
    let release = () => {};
    const processDue = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    const { instance, swept } = jobs(processDue);
    instance.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(swept).toHaveBeenCalledTimes(3);
    expect(processDue).toHaveBeenCalledTimes(1);
    release();
    await instance.onModuleDestroy();
  });

  it('runOnce vẫn chờ gửi xong thông báo', async () => {
    const processDue = vi.fn(async () => {});
    await jobs(processDue).instance.runOnce();
    expect(processDue).toHaveBeenCalledTimes(1);
  });
});
