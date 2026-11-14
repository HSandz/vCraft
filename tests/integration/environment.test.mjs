import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { createApp } from '../../apps/api/dist/app.js';
import { loadConfig } from '../../apps/api/dist/config.js';
import { databaseOptions } from '../../apps/api/dist/database/options.js';
import { ApplicationMetadata } from '../../apps/api/dist/database/metadata.entity.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.slice(1).endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL phải dùng CSDL riêng có tên kết thúc bằng _test.');
}
if (databaseUrl === process.env.DATABASE_URL) {
  throw new Error('Không được dùng chung CSDL phát triển cho kiểm thử tích hợp.');
}

describe('NestJS ESM + TypeORM + PostgreSQL thật', () => {
  let database;
  let app;
  let url;

  beforeAll(async () => {
    database = await new DataSource(databaseOptions(databaseUrl)).initialize();
    await database.runMigrations();
    app = await createApp(
      loadConfig({
        NODE_ENV: 'test',
        DATABASE_URL: databaseUrl,
        PORT: '3000',
      }),
    );
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
    if (database?.isInitialized) await database.destroy();
  });

  it('đọc schema qua repository và trả HTTP JSON', async () => {
    const response = await fetch(`${url}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', database: 'ready' });
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await database.runMigrations()).toEqual([]);
  });

  it('migration đảo ngược được; health báo 503 khi schema chưa sẵn sàng', async () => {
    try {
      // Đảo hết migration (nghiệp vụ rồi nền tảng) để kiểm tra health báo 503.
      const migrations = await database.query('SELECT id FROM migrations');
      for (let index = 0; index < migrations.length; index++) {
        await database.undoLastMigration();
      }
      const response = await fetch(`${url}/api/health`);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    } finally {
      await database.runMigrations();
    }
    expect((await fetch(`${url}/api/health`)).status).toBe(200);
  });

  it('giao dịch rollback không để lại dữ liệu dở dang', async () => {
    await expect(
      database.transaction(async (manager) => {
        await manager
          .getRepository(ApplicationMetadata)
          .save({ key: 'rollback-probe', value: 'temporary' });
        throw new Error('rollback probe');
      }),
    ).rejects.toThrow('rollback probe');
    expect(
      await database.getRepository(ApplicationMetadata).findOneBy({ key: 'rollback-probe' }),
    ).toBeNull();
  });

  it('URL API không tồn tại nhận JSON 404', async () => {
    const response = await fetch(`${url}/api/unknown`);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'NOT_FOUND' });
  });
});
