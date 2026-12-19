import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../common/clock.js';
import type { AppConfig } from '../../config.js';
import type { Mailer } from '../auth/mailer.js';
import { NotificationOutboxService } from './notification-outbox.service.js';
import type { ZaloSmsAdapter } from './zalo-sms.adapter.js';

describe('NotificationOutboxService.processDue', () => {
  it('tách I/O khỏi giao dịch nhận lô và không hoàn tác dòng 1 khi dòng 2 lỗi', async () => {
    const now = new Date('2026-11-28T09:00:00.000Z');
    const clock = new FixedClock(now);
    const events: string[] = [];
    const rows = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        channel: 'email' as const,
        eventType: 'order.created',
        recipient: 'ok@vbloom.example',
        subject: 'Đơn hàng mới',
        payloadJson: { title: 'Đơn hàng mới', body: 'Chi tiết', link: '/don-hang/1' },
        attempts: 0,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        accountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        channel: 'zalo_sms' as const,
        eventType: 'dispute.opened',
        recipient: '0901234567',
        subject: 'Khiếu nại mới',
        payloadJson: { title: 'Khiếu nại mới', body: 'Cần phản hồi', link: '/khieu-nai/2' },
        attempts: 4,
      },
    ];
    const updates: { criteria: unknown; patch: Record<string, unknown> }[] = [];
    let inTransaction = false;

    // Giả lập query builder nhận lô: trả về dòng đến hạn và kiểm tra khóa SKIP LOCKED.
    const claimQuery = {
      select: () => claimQuery,
      where: () => claimQuery,
      orderBy: () => claimQuery,
      addOrderBy: () => claimQuery,
      limit: () => claimQuery,
      setLock: (mode: string) => {
        expect(mode).toBe('pessimistic_write');
        return claimQuery;
      },
      setOnLocked: (mode: string) => {
        expect(mode).toBe('skip_locked');
        return claimQuery;
      },
      async getMany() {
        events.push('tx:claim');
        return rows;
      },
    };

    const database = {
      async transaction<T>(
        fn: (manager: {
          createQueryBuilder: () => typeof claimQuery;
          update: (entity: unknown, criteria: unknown, patch: Record<string, unknown>) => unknown;
        }) => Promise<T>,
      ) {
        inTransaction = true;
        events.push('tx:start');
        try {
          return await fn({
            createQueryBuilder: () => claimQuery,
            async update(_entity, _criteria, patch) {
              events.push('tx:lease');
              expect(patch.nextAttemptAt).toEqual(new Date(now.getTime() + 120_000));
              return {};
            },
          });
        } finally {
          inTransaction = false;
          events.push('tx:commit');
        }
      },
      getRepository: () => ({
        async update(criteria: { id: string }, patch: Record<string, unknown>) {
          expect(inTransaction).toBe(false);
          updates.push({ criteria, patch });
          events.push(`autocommit:${criteria.id}`);
          return {};
        },
      }),
    };

    const mailer = {
      enabled: true,
      async send() {
        expect(inTransaction).toBe(false);
        events.push('io:email');
        return true;
      },
    } as unknown as Mailer;

    const zalo = {
      async send() {
        expect(inTransaction).toBe(false);
        events.push('io:zalo');
        throw new Error('Zalo gateway unavailable');
      },
    } as unknown as ZaloSmsAdapter;

    const service = new NotificationOutboxService(
      database as never,
      { publicBaseUrl: 'https://vbloom.example' } as AppConfig,
      clock,
      mailer,
      zalo,
      { publish: async () => undefined } as never,
    );

    const result = await service.processDue(10);

    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(events).toEqual([
      'tx:start',
      'tx:claim',
      'tx:lease',
      'tx:commit',
      'io:email',
      `autocommit:${rows[0]!.id}`,
      'io:zalo',
      `autocommit:${rows[1]!.id}`,
    ]);
    expect(updates).toHaveLength(2);
    expect(updates[0]!.criteria).toEqual({ id: rows[0]!.id, status: 'pending' });
    expect(updates[0]!.patch).toEqual({ status: 'sent', sentAt: now, lastError: null });
    expect(updates[1]!.criteria).toEqual({ id: rows[1]!.id, status: 'pending' });
    expect(updates[1]!.patch).toMatchObject({
      attempts: 5,
      status: 'failed',
      lastError: 'Zalo gateway unavailable',
    });
  });
});
