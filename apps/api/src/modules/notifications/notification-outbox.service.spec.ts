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
    const updates: { sql: string; params: unknown[] }[] = [];
    let inTransaction = false;

    const database = {
      async transaction<T>(
        fn: (manager: {
          query: (sql: string, params?: unknown[]) => Promise<unknown>;
        }) => Promise<T>,
      ) {
        inTransaction = true;
        events.push('tx:start');
        try {
          return await fn({
            async query(sql: string, params: unknown[] = []) {
              if (sql.includes('FOR UPDATE SKIP LOCKED')) {
                events.push('tx:claim');
                return rows;
              }
              if (sql.includes('SET "nextAttemptAt"')) {
                events.push('tx:lease');
                expect(params[1]).toEqual(new Date(now.getTime() + 120_000));
                return [];
              }
              throw new Error(`Unexpected tx SQL: ${sql}`);
            },
          });
        } finally {
          inTransaction = false;
          events.push('tx:commit');
        }
      },
      async query(sql: string, params: unknown[] = []) {
        expect(inTransaction).toBe(false);
        updates.push({ sql, params });
        events.push(`autocommit:${String(params[0])}`);
        return [];
      },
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
    expect(updates[0]!.sql).toContain(`SET status = 'sent'`);
    expect(updates[0]!.params).toEqual([rows[0]!.id, now, null]);
    expect(updates[1]!.sql).toContain('SET attempts = $2, status = $3');
    expect(updates[1]!.params[0]).toBe(rows[1]!.id);
    expect(updates[1]!.params[1]).toBe(5);
    expect(updates[1]!.params[2]).toBe('failed');
    expect(updates[1]!.params[4]).toBe('Zalo gateway unavailable');
  });
});
