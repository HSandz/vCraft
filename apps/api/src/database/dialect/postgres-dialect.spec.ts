import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { PostgresChangeFeed } from './postgres-change-feed.js';
import { PostgresDialect, isUniqueViolation } from './postgres-dialect.js';
import type { AppConfig } from '../../config.js';

describe('isUniqueViolation', () => {
  it('nhận SQLSTATE 23505 của PostgreSQL (lỗi gốc và QueryFailedError đã sao chép thuộc tính)', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isUniqueViolation({ driverError: { code: '23505' } })).toBe(true);
  });

  it('nhận ER_DUP_ENTRY / errno 1062 của MySQL và MariaDB', () => {
    expect(isUniqueViolation({ code: 'ER_DUP_ENTRY', errno: 1062 })).toBe(true);
    expect(isUniqueViolation({ errno: 1062 })).toBe(true);
    expect(isUniqueViolation({ driverError: { code: 'ER_DUP_ENTRY' } })).toBe(true);
  });

  it('không nhận các lỗi khác kể cả khóa ngoại 23503 hoặc giá trị lạ', () => {
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation({ code: '40001' })).toBe(false);
    expect(isUniqueViolation(new Error('duplicate key'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
    expect(isUniqueViolation('23505')).toBe(false);
  });

  it('không lặp vô hạn khi driverError tự trỏ về chính nó', () => {
    const cyclic: { driverError?: unknown } = {};
    cyclic.driverError = cyclic;
    expect(isUniqueViolation(cyclic)).toBe(false);
  });
});

describe('PostgresDialect', () => {
  const dialect = new PostgresDialect({ query: vi.fn() } as unknown as DataSource);

  it('khóa tư vấn theo giao dịch dùng hashtextextended của khóa logic', async () => {
    const query = vi.fn(async () => []);
    await dialect.acquireTransactionLock({ query } as never, 'khoa-1');
    expect(query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      'khoa-1',
    ]);
  });

  it('tryAcquireTransactionLock trả đúng kết quả của PostgreSQL', async () => {
    const statements: string[] = [];
    const executor = (acquired: boolean) => ({
      query: async (sql: string) => {
        statements.push(sql);
        return [{ acquired }];
      },
    });
    expect(await dialect.tryAcquireTransactionLock(executor(true) as never, 'k')).toBe(true);
    expect(await dialect.tryAcquireTransactionLock(executor(false) as never, 'k')).toBe(false);
    expect(statements[0]).toContain('pg_try_advisory_xact_lock(hashtextextended($1, 0))');
  });

  it('accentInsensitiveLike ghép cột và tham số có tên vào hàm vbloom_search', () => {
    expect(dialect.accentInsensitiveLike('p.name', 'q')).toBe(
      "vbloom_search(p.name) LIKE vbloom_search(:q) ESCAPE '\\'",
    );
  });

  it('jsonArrayContains dùng toán tử chứa của jsonb', () => {
    expect(dialect.jsonArrayContains('p.seasonMonths', 'month')).toBe(
      'CAST(p.seasonMonths AS jsonb) @> jsonb_build_array(CAST(:month AS integer))',
    );
  });

  it('ping chạy SELECT 1 qua DataSource', async () => {
    const query = vi.fn(async () => []);
    await new PostgresDialect({ query } as unknown as DataSource).ping();
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });
});

describe('PostgresChangeFeed', () => {
  const feed = new PostgresChangeFeed({ databaseUrl: 'postgres://127.0.0.1:1/x' } as AppConfig);

  it('publish dùng pg_notify trong giao dịch của executor', async () => {
    const query = vi.fn(async () => []);
    await feed.publish({ query } as never, 'vbloom_inbox', 'thread-1');
    expect(query).toHaveBeenCalledWith('SELECT pg_notify($1, $2)', ['vbloom_inbox', 'thread-1']);
  });

  it('subscribe từ chối tên kênh không an toàn trước khi mở kết nối', async () => {
    await expect(
      feed.subscribe('x; DROP TABLE accounts', { onEvent: () => {}, onError: () => {} }),
    ).rejects.toThrow('Tên kênh không hợp lệ');
  });

  it('subscribe báo lỗi khi không kết nối được CSDL', async () => {
    await expect(
      feed.subscribe('vbloom_inbox', { onEvent: () => {}, onError: () => {} }),
    ).rejects.toBeInstanceOf(Error);
  });
});
