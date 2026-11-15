import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/dist/app.js';
import { FixedClock } from '../../apps/api/dist/common/clock.js';
import { loadConfig } from '../../apps/api/dist/config.js';
import { databaseOptions } from '../../apps/api/dist/database/options.js';
import { seedBase } from '../../apps/api/dist/database/seed/base.js';
import { seedDemo } from '../../apps/api/dist/database/seed/demo.js';
import { enrichDemo } from '../../apps/api/dist/database/seed/enrich.js';
import { DemoImages } from '../../apps/api/dist/database/seed/generated-assets.js';
import { Client, formWith, jpeg } from './helpers.mjs';

describe('Bổ sung demo Sunburst trên PostgreSQL riêng', () => {
  let control;
  let database;
  let app;
  let directory;
  let databaseName;
  let url;
  let before;

  beforeAll(async () => {
    const source = new URL(process.env.TEST_DATABASE_URL);
    if (!source.pathname.endsWith('_test') || source.href === process.env.DATABASE_URL) {
      throw new Error('Cần TEST_DATABASE_URL riêng, tên kết thúc bằng _test.');
    }
    control = new pg.Client({ connectionString: source.href });
    await control.connect();
    databaseName = `vbloom_seed_${Date.now()}_test`;
    await control.query(`CREATE DATABASE "${databaseName}"`);
    source.pathname = `/${databaseName}`;
    database = await new DataSource(databaseOptions(source.href)).initialize();
    await database.runMigrations();
    await seedBase(database, { email: 'admin@demo.vbloom.example', password: 'Admin12345' });
    directory = await mkdtemp(join(tmpdir(), 'vbloom-seed-test-'));
    const clock = new FixedClock(new Date());
    app = await createApp(
      loadConfig({ DATABASE_URL: source.href, NODE_ENV: 'test', UPLOADS_DIR: directory }),
      { clock },
    );
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    await seedDemo(app, clock);
    before = await database.query('SELECT id, code FROM batches ORDER BY code');
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    if (database?.isInitialized) await database.destroy();
    if (databaseName)
      await control?.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    await control?.end();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it('đủ 11 nhóm, 344 sản phẩm, ảnh đúng dạng; giữ QR và đủ sáu trạng thái', async () => {
    await enrichDemo(app);
    const categories = await (await fetch(`${url}/api/categories`)).json();
    for (const category of categories) {
      const result = await (await fetch(`${url}/api/products?category=${category.slug}`)).json();
      expect(result.total, category.name).toBeGreaterThan(0);
    }
    expect(Number((await database.query('SELECT count(*) FROM products'))[0].count)).toBe(344);
    expect(Number((await database.query('SELECT count(*) FROM news_posts'))[0].count)).toBe(27);
    const after = await database.query('SELECT id, code FROM batches');
    expect(after).toEqual(expect.arrayContaining(before));
    const states = (await database.query('SELECT DISTINCT status FROM quotation_requests')).map(
      (r) => r.status,
    );
    expect(states).toEqual(
      expect.arrayContaining([
        'draft',
        'sent',
        'bidding',
        'accepted',
        'in_production',
        'delivered',
      ]),
    );
    const images = new DemoImages(app);
    expect(images.forProduct(1, 'cut', 'Hồng vàng cắt cành')[0].title).toBe('Hồng vàng');
    for (const form of ['pot', 'seedling', 'arrangement']) {
      expect(images.forProduct(2, form, 'Ly Sorbonne hồng')[0].role).toBe(form);
    }
    const orphan = await database.query(
      'SELECT b.code FROM batches b LEFT JOIN milestones m ON m."batchId" = b.id WHERE b.code LIKE \'TT-DEMO-%\' GROUP BY b.code HAVING count(m.id) < 7',
    );
    expect(orphan).toEqual([]);
    const media = await database.query(
      "SELECT id FROM media_files WHERE alt LIKE '%AI Sunburst%' LIMIT 1",
    );
    const response = await fetch(`${url}/api/media/${media[0].id}/thumb`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('image/webp');
  }, 180_000);

  it('chạy lại không nhân bản dữ liệu, không đổi UUID ảnh, không chạm sản phẩm người dùng', async () => {
    const owner = (
      await database.query("SELECT id FROM artisan_profiles WHERE slug = 'vuon-cuc-ong-lam'")
    )[0];
    const category = (
      await database.query("SELECT id FROM flower_categories WHERE slug = 'hoa-cuc'")
    )[0];
    const customId = randomUUID();
    await database.query(
      `INSERT INTO products (id, "artisanId", slug, name, "categoryId", form, description, unit, "referencePrice", "priceUpdatedAt") VALUES ($1,$2,'demo-nguoi-dung-123','Hoa người dùng',$3,'cut','Giữ nội dung của tôi','canh',9000,NOW())`,
      [customId, owner.id, category.id],
    );
    const seller = new Client(url);
    expect(
      (
        await seller.post('/api/auth/login', {
          email: 'vuoncuclam@demo.vbloom.example',
          password: 'Demo12345',
        })
      ).status,
    ).toBe(200);
    const hero = (
      await database.query(
        "SELECT id FROM products WHERE slug='cuc-pha-le-vang-cat-canh-vuon-cuc-ong-lam'",
      )
    )[0];
    const upload = await seller.request('POST', '/api/media', {
      form: formWith({ ownerType: 'product', ownerId: hero.id }, [
        await jpeg('anh-nguoi-dung.jpg'),
      ]),
    });
    expect(upload.status).toBe(201);
    const uploadedId = upload.body.saved[0].id;
    const snapshot = async () => ({
      media: await database.query('SELECT id, alt FROM media_files ORDER BY id'),
      counts: await database.query(
        'SELECT (SELECT count(*) FROM products) AS products, (SELECT count(*) FROM milestones) AS milestones, (SELECT count(*) FROM quotation_requests) AS requests, (SELECT count(*) FROM news_posts) AS news',
      ),
    });
    const previous = await snapshot();
    await enrichDemo(app);
    expect(await snapshot()).toEqual(previous);
    expect((await fetch(`${url}/api/media/${uploadedId}/thumb`)).status).toBe(200);
    expect(
      (await database.query('SELECT description FROM products WHERE id=$1', [customId]))[0]
        .description,
    ).toBe('Giữ nội dung của tôi');
  }, 120_000);
});
