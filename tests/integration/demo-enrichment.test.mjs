import { mkdtemp, readdir, rm } from 'node:fs/promises';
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

const FIXED_DATE = '2026-11-17';

describe('Bổ sung demo Sunburst trên PostgreSQL riêng', () => {
  let control;
  let database;
  let app;
  let clock;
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
    clock = new FixedClock(new Date(`${FIXED_DATE}T10:00:00Z`));
    app = await createApp(
      loadConfig({ DATABASE_URL: source.href, NODE_ENV: 'test', UPLOADS_DIR: directory }),
      { clock },
    );
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    await seedDemo(app, clock);
    clock.set(new Date(`${FIXED_DATE}T10:00:00Z`));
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

  it('đủ 11 nhóm, dữ liệu gọn theo vườn, mã theo tháng bắt đầu, ảnh theo dạng, ngày hợp mùa và bảo vệ mốc người dùng', async () => {
    // Tạo một mốc do người dùng ghi trên lô demo (bảo đảm ngày khớp đồng hồ cố định).
    const guardedCode = before.find((b) => b.code.endsWith('-0002')).code;
    await database.query(
      `UPDATE batches SET "startDate" = '2026-10-01', "expectedHarvestOn" = '2026-12-13' WHERE code = $1`,
      [guardedCode],
    );
    await database.query(
      `UPDATE milestones SET "doneOn" = '2026-10-02' WHERE "batchId" = (SELECT id FROM batches WHERE code = $1)`,
      [guardedCode],
    );
    const farmer = new Client(url);
    expect(
      (
        await farmer.post('/api/auth/login', {
          email: 'vuoncuclam@demo.vbloom.example',
          password: 'Demo12345',
        })
      ).status,
    ).toBe(200);
    const guardedRow = (
      await database.query('SELECT id FROM batches WHERE code = $1', [guardedCode])
    )[0];
    const added = await farmer.request('POST', `/api/my/batches/${guardedRow.id}/milestones`, {
      form: formWith(
        {
          stage: 'Ghi chú thực tế tại ruộng',
          doneOn: '2026-11-16',
          requestKey: `user-milestone-${Date.now()}`,
        },
        [await jpeg('moc-nguoi-dung.jpg')],
      ),
    });
    expect(added.status).toBe(201);
    const guardedBefore = {
      batch: (
        await database.query(
          `SELECT id, code, name, story, to_char("startDate", 'YYYY-MM-DD') AS "startDate", to_char("expectedHarvestOn", 'YYYY-MM-DD') AS "expectedHarvestOn" FROM batches WHERE code = $1`,
          [guardedCode],
        )
      )[0],
      milestones: await database.query(
        `SELECT id, stage, description, "authorId", to_char("doneOn", 'YYYY-MM-DD') AS "doneOn" FROM milestones WHERE "batchId" = $1 ORDER BY id`,
        [guardedRow.id],
      ),
    };

    await enrichDemo(app);
    const categories = await (await fetch(`${url}/api/categories`)).json();
    for (const category of categories) {
      const result = await (await fetch(`${url}/api/products?category=${category.slug}`)).json();
      expect(result.total, category.name).toBeGreaterThan(0);
    }
    const stock = await database.query(`
      SELECT a.slug, count(*)::int AS total,
        count(*) FILTER (WHERE p."categoryId" = a."mainCategoryId")::int AS main
      FROM artisan_profiles a JOIN products p ON p."artisanId" = a.id
      GROUP BY a.id
    `);
    expect(stock).toHaveLength(15);
    for (const garden of stock) {
      expect(garden.total, garden.slug).toBeGreaterThanOrEqual(8);
      expect(garden.total, garden.slug).toBeLessThanOrEqual(12);
      expect(garden.main / garden.total, garden.slug).toBeGreaterThanOrEqual(0.8);
    }
    const after = await database.query(
      `SELECT id, code, to_char("startDate", 'YYMM') AS stamp FROM batches`,
    );
    const codes = new Set(after.map((batch) => batch.code));
    expect(codes.size).toBe(after.length);
    for (const batch of after.filter((batch) => batch.code !== guardedCode)) {
      expect(batch.code).toMatch(new RegExp(`^TT-${batch.stamp}-[0-9]{4}$`));
    }
    const guardedAfter = {
      batch: (
        await database.query(
          `SELECT id, code, name, story, to_char("startDate", 'YYYY-MM-DD') AS "startDate", to_char("expectedHarvestOn", 'YYYY-MM-DD') AS "expectedHarvestOn" FROM batches WHERE code = $1`,
          [guardedCode],
        )
      )[0],
      milestones: await database.query(
        `SELECT id, stage, description, "authorId", to_char("doneOn", 'YYYY-MM-DD') AS "doneOn" FROM milestones WHERE "batchId" = $1 ORDER BY id`,
        [guardedRow.id],
      ),
    };
    expect(guardedAfter).toEqual(guardedBefore);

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
    const avatars = await database.query(
      'SELECT alt FROM media_files WHERE "ownerType"=\'artisan-avatar\'',
    );
    expect(avatars.length).toBeGreaterThan(0);
    expect(avatars.every((a) => a.alt.startsWith('Đôi tay chăm'))).toBe(true);
    expect(images.assets.some((a) => ['brand', 'still'].includes(a.role))).toBe(false);

    // D-1: cả bốn nhóm đều có lứa và không có mốc nào sau hôm nay.
    const dGroups = (
      await database.query(
        `SELECT
          count(*) FILTER (WHERE ("expectedHarvestOn" - $1::date) BETWEEN 15 AND 60) AS growing,
          count(*) FILTER (WHERE ("expectedHarvestOn" - $1::date) BETWEEN 0 AND 14) AS soon,
          count(*) FILTER (WHERE ("expectedHarvestOn" - $1::date) BETWEEN -30 AND -1) AS recent,
          count(*) FILTER (WHERE ("expectedHarvestOn" - $1::date) BETWEEN -120 AND -31) AS old
        FROM batches WHERE code != $2`,
        [FIXED_DATE, guardedCode],
      )
    )[0];
    expect(Number(dGroups.growing)).toBeGreaterThan(0);
    expect(Number(dGroups.soon)).toBeGreaterThan(0);
    expect(Number(dGroups.recent)).toBeGreaterThan(0);
    expect(Number(dGroups.old)).toBeGreaterThan(0);

    const futureMilestones = await database.query(
      `SELECT count(*) FROM milestones WHERE "doneOn" > $1::date`,
      [FIXED_DATE],
    );
    expect(Number(futureMilestones[0].count)).toBe(0);

    // D-2 / TK-08: không sản phẩm nào có "lứa tháng"; lứa cây giống giữ "cây giống".
    const productsWithMonth = await database.query(
      `SELECT count(*) FROM products WHERE name ILIKE '%lứa tháng%'`,
    );
    expect(Number(productsWithMonth[0].count)).toBe(0);

    const duplicates = await database.query(
      `SELECT "artisanId", name FROM products GROUP BY "artisanId", name HAVING count(*) > 1`,
    );
    expect(duplicates).toEqual([]);
    expect(
      await database.query(`SELECT name FROM products WHERE name ~ ' loại ([2-9]|[1-9][0-9]+)$'`),
    ).toEqual([]);
    const outOfSeason = await database.query(
      `SELECT b.code FROM batches b JOIN products p ON p.id = b."productId"
       WHERE b.code != $1 AND NOT (p."seasonMonths"::jsonb @> jsonb_build_array(extract(month FROM b."expectedHarvestOn")::int))`,
      [guardedCode],
    );
    expect(outOfSeason).toEqual([]);
    expect(
      await database.query(
        `SELECT "artisanId", name FROM batches WHERE code != $1
         GROUP BY "artisanId", name HAVING count(*) > 1`,
        [guardedCode],
      ),
    ).toEqual([]);

    const seedlingBatches = await database.query(
      `SELECT b.name, b.story FROM batches b JOIN products p ON p.id = b."productId" WHERE p.form = 'seedling'`,
    );
    expect(seedlingBatches.length).toBeGreaterThan(0);
    expect(seedlingBatches.every((b) => b.name.includes('cây giống'))).toBe(true);
    expect(seedlingBatches.every((b) => /lứa tháng \d{1,2}\/\d{4}$/.test(b.name))).toBe(true);
    expect(
      seedlingBatches.every(
        (b) => !b.story.includes('phân loại') && !b.story.includes('đóng thùng'),
      ),
    ).toBe(true);

    const renamed = await database.query(
      `SELECT b.name, extract(month FROM b."expectedHarvestOn")::int || '/' || extract(year FROM b."expectedHarvestOn")::int AS month
       FROM products p JOIN batches b ON b."productId"=p.id WHERE p.slug LIKE '%-violet-co-bich' AND b.name LIKE '% lứa tháng %' LIMIT 1`,
    );
    expect(renamed[0].name).toMatch(/lứa tháng \d{1,2}\/\d{4}$/);
    expect(renamed[0].name).toContain(renamed[0].month);

    // D-4: câu chuyện lứa dùng ngày Việt Nam, giữ chữ hoa giống hoa.
    const lyStory = (
      await database.query(
        `SELECT b.story FROM batches b JOIN products p ON p.id = b."productId" WHERE p.slug LIKE '%-ly-nha-luoi-huong' AND b.story LIKE '%Ly Sorbonne hồng%' LIMIT 1`,
      )
    )[0].story;
    expect(lyStory).toContain('Ly Sorbonne hồng');
    expect(lyStory).not.toMatch(/\d{4}-\d{2}-\d{2}/);

    // D-5: không lứa seed nào gắn cùng một ảnh nguồn cho hai mốc.
    const dupMilestoneImages = await database.query(
      `SELECT b.code, mf.alt, count(*)
       FROM batches b
       JOIN milestones m ON m."batchId" = b.id
       JOIN media_files mf ON mf."ownerType" = 'milestone' AND mf."ownerId" = m.id
       WHERE b.code != $1
       GROUP BY b.code, mf.alt
       HAVING count(*) > 1`,
      [guardedCode],
    );
    expect(dupMilestoneImages).toEqual([]);

    // Kiểm tra một lứa đã thu đầy đủ có 7 mô tả khác nhau; mọi lứa seed đều có ít nhất một mốc.
    const journal = await database.query(
      `SELECT m.description FROM milestones m JOIN batches b ON b.id=m."batchId"
       WHERE b.id = (SELECT id FROM batches WHERE status = 'published'
          AND code <> $2 AND "expectedHarvestOn" <= ($1::date - 5)
          AND "expectedUnit" = 'canh' ORDER BY code LIMIT 1)
       ORDER BY m."doneOn"`,
      [FIXED_DATE, guardedCode],
    );
    expect(new Set(journal.map((m) => m.description)).size).toBe(7);
    expect(journal.every((m) => !m.description.includes('phục vụ demo'))).toBe(true);
    const orphan = await database.query(
      'SELECT b.code FROM batches b LEFT JOIN milestones m ON m."batchId" = b.id WHERE b.name LIKE \'% lứa tháng %\' GROUP BY b.code HAVING count(m.id) < 1',
    );
    expect(orphan).toEqual([]);

    // Không còn tệp ảnh mồ côi trên đĩa sau khi xóa mốc tương lai.
    const mediaCount = Number((await database.query('SELECT count(*) FROM media_files'))[0].count);
    const diskFiles = await readdir(directory);
    expect(diskFiles.length).toBe(mediaCount * 3);

    // D-3 & B-1: mùa hoa rõ trên /api/home, ba số fieldStatus > 0, tin đèn nụ cúc.
    const home = await (await fetch(`${url}/api/home`)).json();
    expect(home.fieldStatus.growing).toBeGreaterThan(0);
    expect(home.fieldStatus.harvestSoon).toBeGreaterThan(0);
    expect(home.fieldStatus.harvested).toBeGreaterThan(0);
    expect(home.seasonal.products.length).toBeGreaterThanOrEqual(4);
    expect(home.batches).toHaveLength(3);
    const seasonCards = home.seasonal.products.slice(0, 5);
    for (const item of home.batches) {
      expect(item.cover?.id).toBeTruthy();
      expect(seasonCards.map((p) => p.cover?.id)).not.toContain(item.cover.id);
    }
    expect(home.seasonCalendar.find((c) => c.slug === 'violet').months).toEqual([1, 2, 3, 11, 12]);
    expect(home.seasonCalendar.find((c) => c.slug === 'loa-ken').months).toEqual([3, 4, 5]);
    expect(home.seasonCalendar.find((c) => c.slug === 'cuc-hoa-mi').months).toEqual([10, 11, 12]);
    const pinnedNews = await (await fetch(`${url}/api/news/${home.news[0].slug}`)).json();
    expect(pinnedNews.images[0]?.alt).toContain('Đèn và nụ cúc');

    const alwaysOpen = await database.query(
      `SELECT id FROM artisan_profiles WHERE "visitSchedule"::text LIKE '%23:59%'`,
    );
    expect(alwaysOpen).toEqual([]);
    const media = await database.query(
      "SELECT id FROM media_files WHERE alt LIKE 'Đôi tay chăm%' LIMIT 1",
    );
    const response = await fetch(`${url}/api/media/${media[0].id}/thumb`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('image/webp');
    const created = await farmer.post('/api/my/batches', {
      productId: (
        await database.query('SELECT "productId" FROM batches WHERE id = $1', [guardedRow.id])
      )[0].productId,
      name: 'Lứa nhập từ vườn',
      startDate: FIXED_DATE,
    });
    expect(created.status).toBe(201);
    expect(created.body.code).toMatch(/^TT-2611-[0-9]{4}$/);
    expect(codes.has(created.body.code)).toBe(false);
  }, 180_000);

  it('không lộ nhãn seed trong API công khai và có tin mới ở đủ năm chuyên mục', async () => {
    const read = async (path) => {
      const response = await fetch(url + path);
      expect(response.status, path).toBe(200);
      const body = await response.json();
      expect(JSON.stringify(body), path).not.toMatch(/minh họa|demo|ví dụ/i);
      return body;
    };
    const scan = async (resource, detail) => {
      for (let page = 1; ; page++) {
        const data = await read(`/api/${resource}?page=${page}&pageSize=10`);
        for (const item of data.items) await detail(item);
        if (page * 10 >= data.total) break;
      }
    };
    await read('/api/home');
    await scan('products', async (item) => {
      const product = await read(`/api/products/${item.slug}`);
      for (const batch of product.batches) await read(`/api/trace/${batch.code}`);
    });
    await scan('artisans', async (item) => {
      const artisan = await read(`/api/artisans/${item.slug}`);
      if (artisan.phone) expect(artisan.phone).toMatch(/^09xx xxx [0-9]{3}$/);
    });
    for (const category of [
      'gia-vat-tu',
      'lich-cup-dien-nuoc',
      'chinh-sach-ho-tro',
      'thoi-tiet-sau-benh',
      'thong-bao-chung',
    ]) {
      const data = await read(`/api/news?category=${category}`);
      expect(data.total, category).toBeGreaterThanOrEqual(2);
      for (const item of data.items) {
        const post = await read(`/api/news/${item.slug}`);
        const age =
          (Date.parse(`${FIXED_DATE}T10:00:00Z`) - Date.parse(post.publishedAt)) / 86_400_000;
        expect(age).toBeGreaterThanOrEqual(0);
        expect(age).toBeLessThan(56);
      }
    }
  }, 60_000);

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
      products: await database.query(
        'SELECT id, slug, name, description, "seasonMonths" FROM products ORDER BY id',
      ),
      batches: await database.query(
        'SELECT id, code, name, story, "startDate", "expectedHarvestOn" FROM batches ORDER BY id',
      ),
      journals: await database.query(
        'SELECT id, description, "doneOn" FROM milestones ORDER BY id',
      ),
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
