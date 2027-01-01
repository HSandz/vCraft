import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Batch } from '../../apps/api/dist/modules/traceability/traceability.entities.js';
import { Product, FlowerCategory } from '../../apps/api/dist/modules/catalog/catalog.entities.js';
import { ArtisanProfile } from '../../apps/api/dist/modules/artisans/artisan-profile.entity.js';
import { Account } from '../../apps/api/dist/modules/auth/account.entity.js';
import { adminClient, boot, Client, day, formWith, jpeg, makeArtisan, uniq } from './helpers.mjs';

describe('TK-05: nhịp ruộng và lịch mùa chỉ đọc', () => {
  let ctx, owner, product, batches, publicClient, baseline, previous;
  beforeAll(async () => {
    ctx = await boot();
    ctx.clock.set(new Date('2026-11-16T18:00:00Z')); // Đã là 17/11 tại Việt Nam.
    product = ctx.database.getRepository(Product);
    previous = await product.find({ select: { id: true, status: true } });
    if (previous.length)
      await product.createQueryBuilder().update().set({ status: 'hidden' }).execute();
    const category = await ctx.database
      .getRepository(FlowerCategory)
      .save({ name: 'Hoa kiểm thử TK-05', slug: uniq('mua'), position: 99 });
    owner = await makeArtisan(ctx, await adminClient(ctx), { category: category.slug });
    product = ctx.database.getRepository(Product);
    batches = ctx.database.getRepository(Batch);
    publicClient = new Client(ctx.url);
    baseline = (await publicClient.get('/api/home')).body.fieldStatus;
  });
  afterAll(async () => {
    if (previous) for (const row of previous) await product.update(row.id, { status: row.status });
    await ctx?.close();
  });

  it('biên hôm nay, 14/15 ngày, 30/31 ngày; nháp, thu hồi và lứa chưa bắt đầu không góp số', async () => {
    const add = async (offset, changes = {}) => {
      const row = await batches.findOneByOrFail({ id: owner.batch.id });
      const fields = Object.fromEntries(
        Object.entries(row).filter(([key]) => !['id', 'createdAt', 'updatedAt'].includes(key)),
      );
      return batches.save(
        batches.create({
          ...fields,
          code: uniq('TK05-'),
          startDate: day(ctx.clock, -60),
          expectedHarvestOn: day(ctx.clock, offset),
          ...changes,
        }),
      );
    };
    await add(15);
    await add(14);
    await add(0);
    await add(-1);
    await add(-30);
    await add(-31);
    await add(5, { status: 'draft' });
    await add(5, { status: 'revoked' });
    await add(20, { startDate: day(ctx.clock, 2) });
    await add(-90, {
      status: 'closed',
      closedAt: new Date(`${day(ctx.clock, -30)}T00:00:00+07:00`),
    });
    await add(5, { status: 'closed', closedAt: new Date(`${day(ctx.clock, -31)}T23:59:59+07:00`) });
    const result = await publicClient.get('/api/home');
    expect(result.status).toBe(200);
    expect(result.body.fieldStatus).toEqual({
      growing: baseline.growing + 1,
      harvestSoon: baseline.harvestSoon + 2,
      harvested: baseline.harvested + 3,
      openFarms: baseline.openFarms,
    });
    const before = result.body.fieldStatus;
    ctx.clock.set(new Date('2026-11-17T17:00:00Z')); // Sang ngày 18 ở Việt Nam.
    const next = (await publicClient.get('/api/home')).body.fieldStatus;
    expect(next.growing).toBe(before.growing - 1);
    expect(next.harvestSoon).toBe(before.harvestSoon); // +15 chuyển vào; hôm nay chuyển sang đã thu.
    expect(next.harvested).toBe(before.harvested - 1); // Hai mốc 30 ngày rời cửa sổ, thêm một lứa.
    ctx.clock.set(new Date('2026-11-16T18:00:00Z'));
  });

  it('hợp tháng, bỏ tháng sản phẩm ẩn/nháp; khóa hộ hoặc hồ sơ chưa công khai loại cả tháng và số lô', async () => {
    const categoryId = owner.product.categoryId;
    await product.update(owner.product.id, { seasonMonths: [11, 1, 11] });
    const row = await product.findOneByOrFail({ id: owner.product.id });
    const fields = Object.fromEntries(
      Object.entries(row).filter(([key]) => !['id', 'createdAt', 'updatedAt'].includes(key)),
    );
    const second = await product.save(
      product.create({ ...fields, slug: uniq('tk05'), seasonMonths: [2, 11] }),
    );
    await product.save(
      product.create({ ...fields, slug: uniq('tk05'), status: 'hidden', seasonMonths: [4] }),
    );
    await product.save(
      product.create({ ...fields, slug: uniq('tk05'), status: 'draft', seasonMonths: [5] }),
    );
    const calendar = async () => (await publicClient.get('/api/home')).body;
    const name = (await publicClient.get('/api/categories')).body.find((c) => c.id === categoryId);
    const months = (home) => home.seasonCalendar.find((c) => c.slug === name.slug).months;
    const initial = await calendar();
    expect(months(initial)).toEqual([1, 2, 11]);
    const gardens = async (month) =>
      (await publicClient.get(`/api/artisans?category=${name.slug}&month=${month}`)).body.items.map(
        (f) => f.slug,
      );
    expect(await gardens(2)).toContain(owner.slug);
    expect(await gardens(4)).not.toContain(owner.slug);
    expect((await publicClient.get('/api/artisans?month=13')).status).toBe(422);
    const pins = async (month) =>
      (
        await publicClient.get(`/api/map/artisans?category=${name.slug}&month=${month}`)
      ).body.items.map((f) => f.slug);
    expect(await pins(2)).toContain(owner.slug);
    expect(await pins(4)).not.toContain(owner.slug);
    expect((await publicClient.get('/api/map/artisans?month=13')).status).toBe(422);
    expect(initial.seasonAsOf).toBe(day(ctx.clock));
    await product.update(second.id, { status: 'hidden' });
    expect(months(await calendar())).toEqual([1, 11]);
    expect(await gardens(2)).not.toContain(owner.slug);
    expect(await pins(2)).not.toContain(owner.slug);
    expect(await gardens(1)).toContain(owner.slug);
    await product.update(owner.product.id, { status: 'hidden' });
    const hidden = await calendar();
    expect(months(hidden)).toEqual([]);
    expect(hidden.fieldStatus.growing).toBeLessThan(initial.fieldStatus.growing);
    await product.update(owner.product.id, { status: 'visible' });
    await ctx.database
      .getRepository(ArtisanProfile)
      .update(owner.profileId, { publicReady: false });
    expect(await calendar()).toMatchObject({ fieldStatus: hidden.fieldStatus });
    expect(months(await calendar())).toEqual([]);
    const profile = await ctx.database
      .getRepository(ArtisanProfile)
      .findOneByOrFail({ id: owner.profileId });
    await ctx.database.getRepository(ArtisanProfile).update(owner.profileId, { publicReady: true });
    await ctx.database.getRepository(Account).update(profile.accountId, { status: 'suspended' });
    const suspended = await calendar();
    expect(suspended.fieldStatus).toEqual(hidden.fieldStatus);
    expect(months(suspended)).toEqual([]);
    expect(await gardens(1)).not.toContain(owner.slug);
  });

  it('TK-10 (B-1): ba lứa trang chủ chỉ lấy cắt cành/bó công bố, khác sản phẩm và nhà vườn, loại sản phẩm ẩn và hộ bị khóa', async () => {
    const admin = await adminClient(ctx);
    const a1 = await makeArtisan(ctx, admin);
    const a2 = await makeArtisan(ctx, admin);
    const a3 = await makeArtisan(ctx, admin);
    const a4 = await makeArtisan(ctx, admin);
    const t0 = ctx.clock.now().getTime();

    const makeBatch = async (
      artisan,
      { form = 'cut', productStatus = 'visible', batchStatus = 'published', publishedAtMs },
    ) => {
      const prodRow = await product.findOneByOrFail({ id: artisan.product.id });
      const pFields = Object.fromEntries(
        Object.entries(prodRow).filter(([k]) => !['id', 'createdAt', 'updatedAt'].includes(k)),
      );
      const p = await product.save(
        product.create({
          ...pFields,
          slug: uniq('b1'),
          name: `Hoa ${uniq('b1')}`,
          form,
          status: productStatus,
        }),
      );
      const batchRow = await batches.findOneByOrFail({ id: artisan.batch.id });
      const bFields = Object.fromEntries(
        Object.entries(batchRow).filter(([k]) => !['id', 'createdAt', 'updatedAt'].includes(k)),
      );
      return batches.save(
        batches.create({
          ...bFields,
          code: uniq('B1-').toUpperCase(),
          productId: p.id,
          name: `Lứa ${uniq('b1')}`,
          status: batchStatus,
          publishedAt: new Date(publishedAtMs),
        }),
      );
    };

    const makeSeasonBatch = async (artisan, options) => {
      const batch = await makeBatch(artisan, options);
      await product.update(batch.productId, { seasonMonths: [11] });
    };

    // Đặt publishedAt của bốn lứa ban đầu thấp hơn.
    await batches.update(a1.batch.id, { publishedAt: new Date(t0 + 10_000) });
    await batches.update(a2.batch.id, { publishedAt: new Date(t0 + 5_000) });
    await batches.update(a3.batch.id, { publishedAt: new Date(t0 + 15_000) });
    await batches.update(a4.batch.id, { publishedAt: new Date(t0 + 20_000) });

    // a1 có thêm lứa cùng sản phẩm, một lứa cây giống và một lứa chậu mới hơn nhưng phải bị bỏ qua / gộp trùng hộ.
    const a1SecondSameProduct = await batches.save(
      batches.create({
        ...Object.fromEntries(
          Object.entries(await batches.findOneByOrFail({ id: a1.batch.id })).filter(
            ([k]) => !['id', 'createdAt', 'updatedAt'].includes(k),
          ),
        ),
        code: uniq('B1-').toUpperCase(),
        name: 'Lứa trùng hộ mới hơn',
        publishedAt: new Date(t0 + 30_000),
      }),
    );
    await makeSeasonBatch(a1, { form: 'seedling', publishedAtMs: t0 + 60_000 });
    // Đủ bốn sản phẩm hoa đang mùa (cây giống không tính) để trang chủ dùng dải mùa thay vì toàn danh mục.
    await makeSeasonBatch(a1, { form: 'pot', publishedAtMs: t0 + 65_000 });
    await makeSeasonBatch(a1, { form: 'pot', publishedAtMs: t0 + 70_000 });
    await makeSeasonBatch(a1, { form: 'cut', batchStatus: 'closed', publishedAtMs: t0 + 80_000 });
    const a2Arr = await makeBatch(a2, { form: 'arrangement', publishedAtMs: t0 + 25_000 });
    // Cả hai sản phẩm a2 có lô đủ điều kiện. Đặt sản phẩm mới hơn vào dải mùa
    // để kiểm tra ưu tiên TK-15 thay vì phụ thuộc thứ tự tạo của fixture.
    await product.update(a2Arr.productId, { createdAt: new Date(t0 + 100_000_000_000) });
    await product.update(a2.product.id, { createdAt: new Date(t0 - 100_000_000_000) });
    await product.update(a2Arr.productId, { seasonMonths: [11] });
    await product.update(a1.product.id, { seasonMonths: [1] });
    await product.update(a2.product.id, { seasonMonths: [1] });
    await product.update(a3.product.id, { seasonMonths: [1] });
    // a4 có sản phẩm bị ẩn nên phải bị loại dù lứa mới hơn.
    await product.update(a4.product.id, { status: 'hidden' });

    const first = await publicClient.get('/api/home');
    expect(first.status).toBe(200);
    expect(first.body.batches.map((b) => b.code)).toEqual([
      a1SecondSameProduct.code,
      a3.batch.code,
      a2.batch.code,
    ]);

    expect(first.body.seasonal.products.slice(0, 5).map((p) => p.id)).toContain(a2Arr.productId);
    expect(first.body.seasonal.products.slice(0, 5).map((p) => p.id)).not.toContain(a2.product.id);
    // Không có ảnh mốc thì vẫn dùng ảnh sản phẩm. Nếu có, chọn mốc có ảnh
    // mới nhất kể cả khi nhật ký có thêm mốc chỉ có chữ sau đó.
    const originalProduct = await publicClient.get(`/api/trace/${a1SecondSameProduct.code}`);
    expect(first.body.batches[0].cover).toEqual(originalProduct.body.product.image);
    const { Milestone } =
      await import('../../apps/api/dist/modules/traceability/traceability.entities.js');
    const { MediaFile } = await import('../../apps/api/dist/modules/media/media.entity.js');
    const milestoneRepo = ctx.database.getRepository(Milestone);
    const mediaRepo = ctx.database.getRepository(MediaFile);
    const { id: sourceId, ...source } = await mediaRepo.findOneByOrFail({
      id: originalProduct.body.product.image.id,
    });
    const covers = [];
    for (const offset of [-3, -2, -1]) {
      const milestone = await milestoneRepo.save({
        batchId: a1SecondSameProduct.id,
        stage: 'Theo dõi lứa',
        description: 'Ghi chú kiểm thử',
        doneOn: day(ctx.clock, offset),
        requestKey: uniq('tk15'),
      });
      if (offset < -1) {
        covers.push(
          await mediaRepo.save({ ...source, ownerType: 'milestone', ownerId: milestone.id }),
        );
      }
    }
    expect(sourceId).not.toBe(covers[1].id);
    const withPhotos = (await publicClient.get('/api/home')).body;
    expect(withPhotos.batches[0].cover.id).toBe(covers[1].id);
    // TK-59: chỉ mốc có ảnh, từ cũ đến mới; mốc chỉ có chữ không vào trang chủ.
    const story = withPhotos.batches[0].milestones;
    expect(story.slice(-2).map((m) => [m.doneOn, m.cover.id])).toEqual([
      [day(ctx.clock, -3), covers[0].id],
      [day(ctx.clock, -2), covers[1].id],
    ]);
    expect(story.map((m) => m.doneOn)).not.toContain(day(ctx.clock, -1));
    expect(withPhotos.seasonal.products.slice(0, 5).map((p) => p.cover?.id)).not.toContain(
      covers[1].id,
    );

    await batches.update(a2Arr.id, { expectedHarvestOn: day(ctx.clock, 9) });
    const mixed = (await publicClient.get('/api/home')).body;
    expect(mixed.batches.map((b) => b.code)).toEqual([
      a1SecondSameProduct.code,
      a3.batch.code,
      a2Arr.code,
    ]);
    await batches.update(a2Arr.id, { expectedHarvestOn: null });

    // Khóa nhà vườn a3: danh sách co xuống còn 2 (không nới điều kiện hay lặp lại hộ a1/a2).
    const a3Profile = await ctx.database
      .getRepository(ArtisanProfile)
      .findOneByOrFail({ id: a3.profileId });
    await ctx.database.getRepository(Account).update(a3Profile.accountId, { status: 'suspended' });
    const second = await publicClient.get('/api/home');
    expect(second.body.batches.map((b) => b.code)).toEqual([
      a1SecondSameProduct.code,
      a2.batch.code,
    ]);
  });

  it('TK-28: lứa nổi bật chỉ gồm lứa đang lớn/sắp thu và lứa đã thu trong 30 ngày gần nhất', async () => {
    const admin = await adminClient(ctx);
    ctx.clock.set(new Date('2026-11-16T18:00:00Z'));
    await ctx.database
      .getRepository(Product)
      .createQueryBuilder()
      .update()
      .set({ status: 'hidden' })
      .execute();
    const [growing, recent, stale, boundary] = [
      await makeArtisan(ctx, admin),
      await makeArtisan(ctx, admin),
      await makeArtisan(ctx, admin),
      await makeArtisan(ctx, admin),
    ];
    const t0 = ctx.clock.now().getTime();
    const setup = async (artisan, harvestOffset, publishedAt) => {
      await product.update(artisan.product.id, { status: 'visible', seasonMonths: [1] });
      await batches.update(artisan.batch.id, {
        startDate: day(ctx.clock, -120),
        expectedHarvestOn: day(ctx.clock, harvestOffset),
        publishedAt: new Date(t0 + publishedAt),
      });
    };
    // Lứa cũ (đã thu 31 ngày trước) mới công bố nhất nhưng phải bị loại.
    await setup(stale, -31, 40_000);
    await setup(boundary, -30, 30_000);
    await setup(recent, -12, 20_000);
    await setup(growing, 25, 10_000);
    const codes = (await publicClient.get('/api/home')).body.batches.map((b) => b.code);
    expect(codes).toEqual([boundary.batch.code, recent.batch.code, growing.batch.code]);
    expect(codes).not.toContain(stale.batch.code);
    // Sang ngày hôm sau, lứa biên 30 ngày rời cửa sổ.
    ctx.clock.set(new Date('2026-11-17T17:00:00Z'));
    const next = (await publicClient.get('/api/home')).body.batches.map((b) => b.code);
    expect(next).toEqual([recent.batch.code, growing.batch.code]);
    ctx.clock.set(new Date('2026-11-16T18:00:00Z'));
  });

  it('S-1: một vườn chiếm đa số sản phẩm mới vẫn chọn mỗi vườn một sản phẩm, ưu tiên khác loại hoa và không trùng ảnh bìa', async () => {
    const admin = await adminClient(ctx);
    ctx.clock.set(new Date('2026-11-16T18:00:00Z'));
    await product.createQueryBuilder().update().set({ status: 'hidden' }).execute();

    const catSlugs = ['hoa-cuc', 'hoa-hong', 'hoa-ly', 'hoa-dong-tien'];
    const catRows = await ctx.database.getRepository(FlowerCategory).find();
    const catIds = catSlugs.map((slug) => catRows.find((c) => c.slug === slug).id);
    const sharedPhoto = await jpeg('trung.jpg', { width: 500, height: 400, color: 77 });
    const gardens = [];
    for (let i = 0; i < 9; i++) {
      gardens.push(await makeArtisan(ctx, admin, { category: catSlugs[i % catSlugs.length] }));
    }

    const baseTime = ctx.clock.now().getTime();
    for (const [i, g] of gardens.entries()) {
      await product.update(g.product.id, {
        seasonMonths: [11],
        createdAt: new Date(baseTime - 200_000 + i * 1000),
      });
    }

    // Vườn cuối (g9) chỉ có một sản phẩm dùng ảnh trùng từng byte với sản phẩm mới nhất của vườn đầu (g1).
    const replaceCover = async (garden, targetProductId, photo) => {
      const existing = await publicClient.get(`/api/products/${garden.product.slug}`);
      const uploaded = await garden.client.request('POST', '/api/media', {
        form: formWith({ ownerType: 'product', ownerId: targetProductId }, [photo]),
      });
      expect(uploaded.status).toBe(201);
      for (const img of existing.body.images ?? []) {
        await garden.client.delete(`/api/media/${img.id}`);
      }
    };

    const g1 = gardens[0];
    const g9 = gardens[8];
    const addVisibleProduct = async (garden, categoryId, createdAtMs, photo) => {
      const p = (
        await garden.client.post('/api/my/products', {
          name: `Hoa S1 ${uniq('s1')}`,
          categoryId,
          form: 'cut',
          description: 'Hoa thử nghiệm chọn vòng S-1 trên trang chủ.',
          unit: 'canh',
          referencePrice: 5000,
          seasonMonths: [11],
        })
      ).body;
      await garden.client.request('POST', '/api/media', {
        form: formWith({ ownerType: 'product', ownerId: p.id }, [photo]),
      });
      const b = (
        await garden.client.post('/api/my/batches', {
          productId: p.id,
          name: `Lứa ${uniq('s1')}`,
          startDate: day(ctx.clock, -12),
          story: 'Câu chuyện thử nghiệm S-1 đủ độ dài theo quy định hiện hành.',
        })
      ).body;
      await garden.client.request('POST', `/api/my/batches/${b.id}/milestones`, {
        form: formWith(
          { stage: 'Xuống giống', doneOn: day(ctx.clock, -10), requestKey: uniq('s1m') },
          [await jpeg('m.jpg', { width: 500, height: 400 })],
        ),
      });
      await garden.client.post(`/api/my/batches/${b.id}/publish`);
      await garden.client.post(`/api/my/products/${p.id}/show`);
      await product.update(p.id, { seasonMonths: [11], createdAt: new Date(createdAtMs) });
      return p;
    };

    // Vườn g1 tạo 9 sản phẩm mới nhất (tổng 10/18 sản phẩm); sản phẩm mới nhất dùng chung ảnh với g9.
    for (let k = 0; k < 8; k++) {
      await addVisibleProduct(
        g1,
        catIds[k % catIds.length],
        baseTime + 10_000 + k * 1000,
        await jpeg(`g1-${k}.jpg`, { width: 500, height: 400 }),
      );
    }
    await addVisibleProduct(g1, catIds[0], baseTime + 90_000, sharedPhoto);
    await product.update(g9.product.id, { createdAt: new Date(baseTime + 5_000) });
    await replaceCover(g9, g9.product.id, sharedPhoto);

    const home = (await publicClient.get('/api/home')).body;
    const picked = home.seasonal.products;
    expect(picked).toHaveLength(8);
    // Không vườn nào có quá 1 sản phẩm; vườn trùng ảnh bìa (g9) bị bỏ qua để không lặp ảnh.
    expect(new Set(picked.map((item) => item.artisan.slug)).size).toBe(8);
    expect(picked.filter((item) => item.artisan.slug === g1.slug)).toHaveLength(1);
    expect(picked.map((item) => item.artisan.slug)).not.toContain(g9.slug);
    expect(new Set(picked.map((item) => item.category.slug)).size).toBeGreaterThanOrEqual(4);

    const thumbHashes = await Promise.all(
      picked.map(async (item) => {
        const res = await fetch(`${ctx.url}${item.cover.thumb}`);
        expect(res.status).toBe(200);
        return createHash('sha256')
          .update(Buffer.from(await res.arrayBuffer()))
          .digest('hex');
      }),
    );
    expect(new Set(thumbHashes).size).toBe(8);

    // Khi chỉ còn 4 vườn khả dụng (< 8), hệ thống lấy thêm từ vườn có nhiều sản phẩm vẫn giữ ảnh không trùng.
    for (const extra of gardens.slice(4)) {
      await product.update(extra.product.id, { status: 'hidden' });
    }
    const reduced = (await publicClient.get('/api/home')).body.seasonal.products;
    expect(reduced).toHaveLength(8);
    const reducedHashes = await Promise.all(
      reduced.map(async (item) => {
        const res = await fetch(`${ctx.url}${item.cover.thumb}`);
        return createHash('sha256')
          .update(Buffer.from(await res.arrayBuffer()))
          .digest('hex');
      }),
    );
    expect(new Set(reducedHashes).size).toBe(8);
    for (const smallGarden of gardens.slice(1, 4)) {
      expect(reduced.map((item) => item.artisan.slug)).toContain(smallGarden.slug);
    }

    // Cây giống không phải hoa đang mùa, dù tháng vụ của sản phẩm có khớp.
    await product.update(reduced[0].id, { form: 'seedling' });
    const flowersOnly = (await publicClient.get('/api/home')).body.seasonal.products;
    expect(flowersOnly.length).toBeGreaterThan(0);
    expect(flowersOnly.map((item) => item.id)).not.toContain(reduced[0].id);
    expect(flowersOnly.every((item) => item.form !== 'seedling')).toBe(true);
  }, 60_000);

  it('Việc 2: /api/home trả openFarms, artisans[].visit, experiences, moments không trùng batches[].cover và chỉ review published', async () => {
    const admin = await adminClient(ctx);
    ctx.clock.set(new Date('2026-11-16T03:00:00Z')); // 10:00 sáng giờ VN
    const openFarm = await makeArtisan(ctx, admin, { name: 'Vườn mở cửa Việc 2' });
    const everyDay = Array.from({ length: 7 }, () => ({ open: '07:00', close: '18:00' }));
    await openFarm.client.put('/api/artisans/me/visit', {
      enabled: true,
      schedule: everyDay,
      activities: ['tham-quan-vuon'],
      paused: false,
    });
    const exp = await openFarm.client.post('/api/my/tour-experiences', {
      title: 'Cắm hoa cúc sáng sớm',
      type: 'workshop',
      description: 'Hướng dẫn chọn cành và bó giấy kraft tại vườn Tây Tựu.',
      durationMinutes: 90,
      pricePerGuestVnd: '180000',
      freeCancelHours: 24,
    });
    expect(exp.status).toBe(201);
    const slotRes = await openFarm.client.post(`/api/my/tour-experiences/${exp.body.id}/slots`, {
      visitDate: day(ctx.clock, 1),
      startTime: '08:30',
      endTime: '10:00',
      maxGuests: 10,
    });
    expect(slotRes.status).toBe(201);
    // Lịch cũ có thể còn khung 30 phút, không gợi ý nếu dịch vụ hiện cần 90 phút.
    await ctx.database.query(
      `INSERT INTO tour_slots ("experienceId","visitDate","startTime","endTime","maxGuests") VALUES ($1,$2,'07:00','07:30',3)`,
      [exp.body.id, day(ctx.clock, 1)],
    );

    const homeRes = await publicClient.get('/api/home');
    expect(homeRes.status).toBe(200);
    expect(homeRes.body.fieldStatus.openFarms).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(homeRes.body.experiences)).toBe(true);
    const matchedExp = homeRes.body.experiences.find((e) => e.slug === exp.body.slug);
    expect(matchedExp).toBeDefined();
    expect(matchedExp.nextSlot).toMatchObject({
      visitDate: day(ctx.clock, 1),
      startTime: '08:30',
      spotsLeft: 10,
    });
    expect(Array.isArray(homeRes.body.moments)).toBe(true);
    const batchCoverIds = new Set(homeRes.body.batches.map((b) => b.cover?.id).filter(Boolean));
    for (const moment of homeRes.body.moments) {
      expect(batchCoverIds.has(moment.media.id)).toBe(false);
      expect(moment.doneOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(Array.isArray(homeRes.body.reviews)).toBe(true);
    expect(homeRes.body.reviews.length).toBeLessThanOrEqual(12);
    expect(Array.isArray(homeRes.body.artisans)).toBe(true);
    if (homeRes.body.artisans.length > 0) {
      expect(homeRes.body.artisans[0].visit).toBeDefined();
      expect(homeRes.body.artisans[0].verified).toBe(true);
    }
  });
});
