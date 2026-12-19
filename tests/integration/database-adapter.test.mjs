import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { databaseOptions } from '../../apps/api/dist/database/options.js';
import { PostgresChangeFeed } from '../../apps/api/dist/database/dialect/postgres-change-feed.js';
import { PostgresDialect } from '../../apps/api/dist/database/dialect/postgres-dialect.js';
import { isolatedTestDatabase } from './helpers.mjs';

/**
 * Hai việc kiểm tra hạ tầng truy cập dữ liệu (NT-TEC-05): entity mô tả ĐÚNG schema do migration tạo,
 * và lớp cách ly CSDL (`database/dialect`) chạy được trên PostgreSQL thật.
 */
describe('entity và lớp cách ly CSDL trên PostgreSQL thật', () => {
  let isolated;
  let database;
  let dialect;
  let feed;

  beforeAll(async () => {
    isolated = await isolatedTestDatabase();
    database = await new DataSource(databaseOptions(isolated.url)).initialize();
    await database.runMigrations();
    dialect = new PostgresDialect(database);
    feed = new PostgresChangeFeed({ databaseUrl: isolated.url });
  });

  afterAll(async () => {
    if (database?.isInitialized) await database.destroy();
    await isolated?.close();
  });

  it('mọi bảng của migration đều có entity', async () => {
    const rows = await database.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT IN ('migrations', 'typeorm_metadata')`,
    );
    const mapped = new Set(database.entityMetadatas.map((metadata) => metadata.tableName));
    expect(rows.map((row) => row.table_name).filter((name) => !mapped.has(name))).toEqual([]);
  });

  it('schema builder của TypeORM không thấy khác biệt giữa entity và migration', async () => {
    // TypeORM đọc biểu thức của cột sinh (GENERATED ALWAYS) từ bảng typeorm_metadata, bảng này không tồn tại
    // vì schema do migration SQL tạo; dựng lại từ khai báo `asExpression` của entity để so sánh.
    await database.query(
      `CREATE TABLE IF NOT EXISTS typeorm_metadata (type varchar NOT NULL, database varchar, schema varchar, "table" varchar, name varchar, value text)`,
    );
    for (const metadata of database.entityMetadatas) {
      for (const column of metadata.columns.filter((item) => item.generatedType)) {
        await database.query(
          `INSERT INTO typeorm_metadata (type, database, schema, "table", name, value)
           VALUES ('GENERATED_COLUMN', current_database(), 'public', $1, $2, $3)`,
          [metadata.tableName, column.databaseName, column.asExpression],
        );
      }
    }
    const { upQueries } = await database.driver.createSchemaBuilder().log();
    expect(upQueries.map((query) => query.query)).toEqual([]);
  });

  it('isUniqueViolation nhận lỗi trùng khóa thật của PostgreSQL', async () => {
    const slug = `trung-${randomUUID().slice(0, 8)}`;
    const insert = () =>
      database.query('INSERT INTO flower_categories (slug, name) VALUES ($1, $2)', [slug, 'Trùng']);
    await insert();
    const error = await insert().catch((caught) => caught);
    expect(dialect.isUniqueViolation(error)).toBe(true);
    const other = await database.query('SELECT * FROM no_such_table').catch((caught) => caught);
    expect(dialect.isUniqueViolation(other)).toBe(false);
  });

  it('khóa tư vấn theo giao dịch loại trừ nhau và tự nhả khi giao dịch kết thúc', async () => {
    const key = `khoa-${randomUUID()}`;
    const first = database.createQueryRunner();
    const second = database.createQueryRunner();
    await first.startTransaction();
    await second.startTransaction();
    try {
      expect(await dialect.tryAcquireTransactionLock(first, key)).toBe(true);
      expect(await dialect.tryAcquireTransactionLock(second, key)).toBe(false);
      await first.rollbackTransaction();
      expect(await dialect.tryAcquireTransactionLock(second, key)).toBe(true);
    } finally {
      if (first.isTransactionActive) await first.rollbackTransaction();
      if (second.isTransactionActive) await second.rollbackTransaction();
      await first.release();
      await second.release();
    }
  });

  it('acquireTransactionLock chờ giao dịch đang giữ khóa commit', async () => {
    const key = `khoa-${randomUUID()}`;
    const holder = database.createQueryRunner();
    const waiter = database.createQueryRunner();
    await holder.startTransaction();
    await waiter.startTransaction();
    try {
      await dialect.acquireTransactionLock(holder, key);
      let acquired = false;
      const waiting = dialect.acquireTransactionLock(waiter, key).then(() => {
        acquired = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(acquired).toBe(false);
      await holder.commitTransaction();
      await waiting;
      expect(acquired).toBe(true);
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      if (waiter.isTransactionActive) await waiter.rollbackTransaction();
      await holder.release();
      await waiter.release();
    }
  });

  it('accentInsensitiveLike tìm không phân biệt dấu và hoa thường', async () => {
    const fragment = dialect.accentInsensitiveLike('name', 'q');
    const [row] = await database.query("SELECT vbloom_search('Hoa Đào Tây Tựu') AS folded");
    expect(row.folded).toBe('hoa dao tay tuu');
    expect(fragment).toContain('vbloom_search(name)');
  });

  it('ping chạy được trên kết nối thật', async () => {
    await expect(dialect.ping()).resolves.toBeUndefined();
  });

  it('ChangeFeed chỉ chuyển sự kiện sau khi giao dịch phát commit', async () => {
    const received = [];
    const subscription = await feed.subscribe('vbloom_inbox', {
      onEvent: (payload) => received.push(payload),
      onError: () => {},
    });
    try {
      const rolledBack = database.createQueryRunner();
      await rolledBack.startTransaction();
      await feed.publish(rolledBack, 'vbloom_inbox', 'bi-huy');
      await rolledBack.rollbackTransaction();
      await rolledBack.release();

      const committed = database.createQueryRunner();
      await committed.startTransaction();
      await feed.publish(committed, 'vbloom_inbox', 'da-commit');
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(received).toEqual([]);
      await committed.commitTransaction();
      await committed.release();

      await expect.poll(() => received).toEqual(['da-commit']);
    } finally {
      await subscription.close();
    }
  });
});
