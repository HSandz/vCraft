import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MediaService } from '../../apps/api/dist/modules/media/media.service.js';
import QRCode from 'qrcode';
import sharp from 'sharp';
import {
  Client,
  addStaff,
  adminClient,
  boot,
  day,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  uniq,
} from './helpers.mjs';

/** ART-02, BUY-01, MED-01, TRC-01, TRC-02 trên PostgreSQL thật. */
describe('Sản phẩm, ảnh, nhật ký theo lô và QR', () => {
  let ctx;
  let admin;
  let a;
  let b;
  let category;

  const upload = (client, ownerType, ownerId, files) =>
    client.request('POST', '/api/media', { form: formWith({ ownerType, ownerId }, files) });

  const addMilestone = async (client, batchId, fields, files) =>
    client.request('POST', `/api/my/batches/${batchId}/milestones`, {
      form: formWith(fields, files ?? [await jpeg('mo.jpg', { width: 600, height: 400 })]),
    });

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    a = await makeArtisan(ctx, admin);
    b = await makeArtisan(ctx, admin);
    category = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    );
  });
  afterAll(async () => ctx?.close());

  it('NT-ART-02-1/2, NT-TEC-03-2/4: tạo sản phẩm Nháp với giá nhập "3.200"; chưa lô công bố thì không hiển thị được', async () => {
    const created = await a.client.post('/api/my/products', {
      name: 'Cúc mâm xôi thử nghiệm',
      categoryId: category.id,
      form: 'cut',
      description: 'Cúc mâm xôi cắt cành, nụ vừa hé, dài 60 cm.',
      unit: 'canh',
      referencePrice: '3.200',
      seasonMonths: [10, 11],
    });
    expect(created.status).toBe(201);
    expect(created.body.referencePrice).toBe(3200);
    expect(created.body.status).toBe('draft');
    const id = created.body.id;
    const files = await Promise.all(
      [1, 2, 3, 4, 5].map((n) => jpeg(`a${n}.jpg`, { width: 640, height: 480 })),
    );
    const uploaded = await upload(a.client, 'product', id, files);
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.saved).toHaveLength(5);
    expect((await new Client(ctx.url).get(`/api/products/${created.body.slug}`)).status).toBe(404);

    const refused = await a.client.post(`/api/my/products/${id}/show`);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('PRODUCT_NOT_READY');
    expect(refused.body.message).toMatch(/lô hoa/i);

    const batch = (
      await a.client.post('/api/my/batches', {
        productId: id,
        name: 'Lứa mâm xôi',
        startDate: day(ctx.clock, -5),
        story: 'Lứa hoa mâm xôi trồng trong nhà lưới, chăm sóc theo quy trình sạch.',
      })
    ).body;
    // Lô còn Nháp chưa đủ điều kiện hiển thị.
    expect((await a.client.post(`/api/my/products/${id}/show`)).status).toBe(409);
    expect(
      (await addMilestone(a.client, batch.id, { stage: 'Xuống giống', doneOn: day(ctx.clock, -4) }))
        .status,
    ).toBe(201);
    expect((await a.client.post(`/api/my/batches/${batch.id}/publish`)).status).toBe(200);
    expect((await a.client.post(`/api/my/products/${id}/show`)).status).toBe(200);
    expect((await new Client(ctx.url).get(`/api/products/${created.body.slug}`)).status).toBe(200);
    const listed = await new Client(ctx.url).get(`/api/products?artisan=${a.slug}`);
    expect(listed.status).toBe(200);
    const listedItem = listed.body.items.find((item) => item.id === id);
    expect(listedItem.seasonMonths).toEqual([10, 11]);
    expect(listedItem.hasBatch).toBe(true);
    expect(listedItem.hoverCover).not.toBeNull();

    const bad = await a.client.post('/api/my/products', {
      name: 'Cú',
      categoryId: category.id,
      form: 'cut',
      description: 'ngắn',
      unit: 'bo',
      referencePrice: 'abc',
    });
    expect(bad.status).toBe(422);
    expect(Object.keys(bad.body.fields)).toEqual(
      expect.arrayContaining(['name', 'description', 'referencePrice']),
    );
    const negative = await a.client.post('/api/my/products', {
      name: 'Cúc giá âm',
      categoryId: category.id,
      form: 'cut',
      description: 'Mô tả đủ dài để hợp lệ.',
      unit: 'canh',
      referencePrice: -5,
    });
    expect(negative.body.fields.referencePrice).toBeDefined();
    const noBundle = await a.client.post('/api/my/products', {
      name: 'Cúc bó thiếu quy cách',
      categoryId: category.id,
      form: 'cut',
      description: 'Mô tả đủ dài để hợp lệ.',
      unit: 'bo',
      referencePrice: 50000,
    });
    expect(noBundle.body.fields.bundleSize).toBeDefined();
  });

  it('sắp toàn vườn trước khi chia trang, tính biến thể hoạt động và chọn đúng sản phẩm cho lô', async () => {
    const marker = uniq('xep');
    const ids = [];
    for (let i = 0; i < 21; i++) {
      const made = await a.client.post('/api/my/products', {
        categoryId: category.id,
        form: 'cut',
        description: 'Mô tả lứa hoa dùng kiểm tra thứ tự.',
        unit: 'canh',
        name: (i === 0 ? 'Cúc vàng' : 'Zinnia ' + String(i).padStart(2, '0')) + ' ' + marker,
        referencePrice: i === 0 ? 300000 : 8000 + i,
        wholesaleEnabled: i > 0,
        retailEnabled: true,
        retailPrice: 5000 + i,
      });
      expect(made.status).toBe(201);
      ids.push(made.body.id);
    }
    for (const [i, qty, isActive] of [
      [0, 5, true],
      [0, 4, true],
      [20, 7, true],
      [20, 100, false],
    ]) {
      const res = await a.client.post(`/api/my/products/${ids[i]}/variants`, {
        label: 'Cành dài',
        sku: 'TEST-' + qty,
        unit: 'canh',
        stockQty: qty,
        isActive,
      });
      expect(res.status).toBe(201);
    }
    const sorted = async (sort, dir, page) => {
      const response = await a.client.get(
        `/api/my/products?q=${marker}&sort=${sort}&dir=${dir}&page=${page}`,
      );
      expect(response.status).toBe(200);
      expect(response.body.total).toBe(21);
      return response.body.items.map((p) => p.id);
    };
    for (const field of ['name', 'price', 'status', 'stock']) {
      const asc = [...(await sorted(field, 'asc', 1)), ...(await sorted(field, 'asc', 2))];
      const desc = [...(await sorted(field, 'desc', 1)), ...(await sorted(field, 'desc', 2))];
      expect(desc).toEqual([...asc].reverse());
      expect(new Set(asc)).toEqual(new Set(ids));
      if (field === 'stock') expect(desc.slice(0, 2)).toEqual([ids[0], ids[20]]);
      else expect(asc).toEqual(ids);
    }
    expect((await a.client.get('/api/my/products?sort=unknown')).status).toBe(422);
    expect((await a.client.get('/api/my/products?dir=invalid')).status).toBe(422);
    expect((await b.client.get(`/api/my/products/${ids[0]}`)).status).toBe(403);
    const data = {
      productId: ids[0],
      name: 'Lứa vàng ' + marker,
      startDate: day(ctx.clock, -2),
      expectedHarvestOn: day(ctx.clock, 5),
    };
    expect((await b.client.post('/api/my/batches', data)).status).toBe(422);
    expect(
      (await a.client.post('/api/my/batches', { ...data, saleEndsOn: day(ctx.clock, -3) })).status,
    ).toBe(422);
    const lot = await a.client.post('/api/my/batches', { ...data, saleEndsOn: day(ctx.clock, 3) });
    expect(lot.body).toMatchObject({
      productId: ids[0],
      productUnit: 'canh',
      saleEndsOn: day(ctx.clock, 3),
    });
    await a.client.post('/api/my/batches', {
      ...data,
      name: 'Lứa tím ' + marker,
      expectedHarvestOn: day(ctx.clock, 2),
    });
    for (const path of ['/api/my/batches', '/api/my/batches/board']) {
      const lots = async (sort) =>
        (await a.client.get(`${path}?q=${marker}&sort=${sort}`)).body.items.map((l) => l.id);
      expect((await lots('harvest'))[1]).toBe(lot.body.id);
      expect((await lots('sale'))[0]).toBe(lot.body.id);
      expect((await lots('name'))[1]).toBe(lot.body.id);
    }
  });

  it('sửa ngày bắt đầu phải giữ đúng thứ tự ngày nhận đơn, ngày thu và mốc đã lưu', async () => {
    const body = { name: 'Lứa giữ mốc lịch', startDate: day(ctx.clock, -8) };
    const lot = await a.client.post('/api/my/batches', {
      ...body,
      productId: a.product.id,
      expectedHarvestOn: day(ctx.clock, -4),
      saleEndsOn: day(ctx.clock, -5),
    });
    expect(lot.status).toBe(201);
    const path = '/api/my/batches/' + lot.body.id;
    const update = (fields) => a.client.put(path, { ...body, ...fields });
    const invalidSale = await update({ startDate: day(ctx.clock, -4) });
    expect(invalidSale.status).toBe(422);
    expect(invalidSale.body.fields.saleEndsOn).toBeDefined();
    const invalidHarvest = await update({ startDate: day(ctx.clock, -3), saleEndsOn: null });
    expect(invalidHarvest.status).toBe(422);
    expect(invalidHarvest.body.fields.expectedHarvestOn).toBeDefined();
    const first = day(ctx.clock, -7);
    expect(
      (await addMilestone(a.client, lot.body.id, { stage: 'Xuống giống', doneOn: first })).status,
    ).toBe(201);
    const invalidStart = await update({ startDate: day(ctx.clock, -6) });
    expect(invalidStart.status).toBe(422);
    expect(invalidStart.body.fields.startDate[0]).toContain(first);
    expect((await update({ startDate: first })).body).toMatchObject({
      startDate: first,
      expectedHarvestOn: day(ctx.clock, -4),
      saleEndsOn: day(ctx.clock, -5),
    });
  });

  it('NT-ART-02-4, NT-SEC-01-4, NT-TRC-01-4: nhà vườn A không sửa được sản phẩm, lô, mốc hay ảnh của B', async () => {
    const attempts = [
      a.client.put(`/api/my/products/${b.product.id}`, {
        name: 'Bị sửa trái phép',
        categoryId: category.id,
        form: 'cut',
        description: 'Mô tả đủ dài để hợp lệ.',
        unit: 'canh',
        referencePrice: 1,
      }),
      a.client.post(`/api/my/products/${b.product.id}/hide`),
      a.client.delete(`/api/my/products/${b.product.id}`),
      upload(a.client, 'product', b.product.id, [await jpeg('x.jpg', { width: 100, height: 100 })]),
      a.client.get(`/api/my/batches/${b.batch.id}`),
      addMilestone(a.client, b.batch.id, { stage: 'Xâm nhập', doneOn: day(ctx.clock, -1) }),
      a.client.post(`/api/my/batches/${b.batch.id}/close`),
      a.client.get(`/api/my/batches/${b.batch.id}/qr.png`),
    ];
    for (const result of await Promise.all(attempts)) expect(result.status).toBe(403);
    const unchanged = (await b.client.get(`/api/my/products/${b.product.id}`)).body;
    expect(unchanged.name).toBe(b.product.name);
    expect(unchanged.images).toHaveLength(1);
    expect((await b.client.get(`/api/my/batches/${b.batch.id}`)).body.milestones).toHaveLength(1);
    const image = unchanged.images[0];
    expect((await a.client.delete(`/api/media/${image.id}`)).status).toBe(403);
    expect((await a.client.patch(`/api/media/${image.id}`, { alt: 'x' })).status).toBe(403);
  });

  it('giữ ảnh cuối của sản phẩm đang hiển thị khi hai người xóa cùng lúc', async () => {
    const { product, client } = await makeArtisan(ctx, admin);
    const detail = async () => (await client.get('/api/my/products/' + product.id)).body;
    const uploadResult = await upload(client, 'product', product.id, [
      await jpeg('goc-thu-hai.jpg', { width: 400, height: 300 }),
    ]);
    expect(uploadResult.status).toBe(201);
    const { images } = await detail();
    expect(images).toHaveLength(2);
    const removed = await Promise.all(
      images.map((image) => client.delete('/api/media/' + image.id)),
    );
    expect(removed.map((r) => r.status).sort()).toEqual([204, 422]);
    const after = await detail();
    expect(after.status).toBe('visible');
    expect(after.images).toHaveLength(1);
    expect((await client.post('/api/my/products/' + product.id + '/hide')).status).toBe(200);
    expect((await client.delete('/api/media/' + after.images[0].id)).status).toBe(204);
    const show = await client.post('/api/my/products/' + product.id + '/show');
    expect(show.body.code).toBe('PRODUCT_NOT_READY');
  });

  it('NT-MED-01-1/2: tải 10 ảnh một lần và sắp xếp lại; ảnh lớn được thu nhỏ ở backend', async () => {
    const product = (
      await a.client.post('/api/my/products', {
        name: 'Sản phẩm nhiều ảnh',
        categoryId: category.id,
        form: 'cut',
        description: 'Sản phẩm dùng để thử tải nhiều ảnh.',
        unit: 'canh',
        referencePrice: 4000,
      })
    ).body;
    const files = await Promise.all(
      Array.from({ length: 10 }, (_, i) => jpeg(`anh-${i}.jpg`, { width: 700, height: 500 })),
    );
    const result = await upload(a.client, 'product', product.id, files);
    expect(result.status).toBe(201);
    expect(result.body.saved).toHaveLength(10);
    const eleventh = await upload(a.client, 'product', product.id, [
      await jpeg('thua.jpg', { width: 200, height: 200 }),
    ]);
    expect(eleventh.status).toBe(422);
    expect(JSON.stringify(eleventh.body)).toMatch(/tối đa/);

    const ids = result.body.saved.map((s) => s.id);
    const reversed = [...ids].reverse();
    const reordered = await a.client.put('/api/media/order', {
      ownerType: 'product',
      ownerId: product.id,
      ids: reversed,
    });
    expect(reordered.status).toBe(200);
    const reloaded = (await a.client.get(`/api/my/products/${product.id}`)).body.images.map(
      (i) => i.id,
    );
    expect(reloaded).toEqual(reversed);

    // Ảnh nguồn lớn (4.200 × 3.000, nhiễu nên nặng): lưới ≤ 480 px và ≤ 100 KB, chi tiết ≤ 1.600 px.
    const big = await jpeg('lon.jpg', { width: 4200, height: 3000 });
    expect(big.buffer.length).toBeGreaterThan(1_000_000);
    const another = (
      await a.client.post('/api/my/products', {
        name: 'Sản phẩm ảnh lớn',
        categoryId: category.id,
        form: 'cut',
        description: 'Sản phẩm dùng để thử ảnh rất lớn.',
        unit: 'canh',
        referencePrice: 4000,
      })
    ).body;
    const one = await upload(a.client, 'product', another.id, [big]);
    expect(one.status).toBe(201);
    const view = one.body.saved[0];
    const thumb = await new Client(ctx.url).get(view.thumb);
    const medium = await new Client(ctx.url).get(view.medium);
    const large = await new Client(ctx.url).get(view.large);
    const thumbMeta = await sharp(thumb.body).metadata();
    const mediumMeta = await sharp(medium.body).metadata();
    const largeMeta = await sharp(large.body).metadata();
    expect(medium.status).toBe(200);
    expect(mediumMeta.format).toBe('webp');
    expect(Math.max(mediumMeta.width, mediumMeta.height)).toBe(960);
    expect(Math.max(thumbMeta.width, thumbMeta.height)).toBeLessThanOrEqual(480);
    expect(thumb.body.length).toBeLessThanOrEqual(100 * 1024);
    expect(Math.max(largeMeta.width, largeMeta.height)).toBeLessThanOrEqual(1600);
    expect(thumbMeta.format).toBe('webp');
    expect(thumb.headers.get('cache-control')).toContain('immutable');
  });

  it('NT-MED-01-4/5: tệp giả đuôi .jpg, tệp quá lớn và định dạng không hỗ trợ bị từ chối riêng; ảnh hợp lệ vẫn được lưu', async () => {
    const product = (
      await a.client.post('/api/my/products', {
        name: 'Sản phẩm thử ảnh lỗi',
        categoryId: category.id,
        form: 'cut',
        description: 'Sản phẩm dùng để thử ảnh lỗi.',
        unit: 'canh',
        referencePrice: 4000,
      })
    ).body;
    const fake = {
      buffer: Buffer.from('chữ, không phải ảnh'),
      name: 'gia.jpg',
      type: 'image/jpeg',
    };
    const huge = {
      buffer: Buffer.alloc(9 * 1024 * 1024, 7),
      name: 'lon-9mb.jpg',
      type: 'image/jpeg',
    };
    const enormous = {
      buffer: Buffer.alloc(20 * 1024 * 1024, 7),
      name: 'lon-20mb.jpg',
      type: 'image/jpeg',
    };
    const gif = {
      buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
      name: 'dong.gif',
      type: 'image/gif',
    };
    const refused = await upload(a.client, 'product', product.id, [fake]);
    expect(refused.status).toBe(422);
    const hugeResult = await upload(a.client, 'product', product.id, [huge]);
    expect(hugeResult.status).toBe(422);
    expect(JSON.stringify(hugeResult.body)).toMatch(/8 MB/);
    // Vượt giới hạn bộ nhớ của multer (10 MB): bị cắt sớm bằng 413 tiếng Việt, không phải 500.
    const enormousResult = await upload(a.client, 'product', product.id, [enormous]);
    expect(enormousResult.status).toBe(413);
    expect(enormousResult.body.code).toBe('PAYLOAD_TOO_LARGE');
    expect(enormousResult.body.message).toMatch(/8 MB/);
    const gifResult = await upload(a.client, 'product', product.id, [gif]);
    expect(gifResult.status).toBe(422);
    expect(JSON.stringify(gifResult.body)).toMatch(/JPEG, PNG, WebP/);
    expect((await a.client.get(`/api/my/products/${product.id}`)).body.images).toHaveLength(0);

    const mixed = await upload(a.client, 'product', product.id, [
      await jpeg('ok-1.jpg', { width: 300, height: 300 }),
      await jpeg('ok-2.jpg', { width: 300, height: 300 }),
      fake,
      await jpeg('ok-3.jpg', { width: 300, height: 300 }),
      await jpeg('ok-4.jpg', { width: 300, height: 300 }),
    ]);
    expect(mixed.status).toBe(201);
    expect(mixed.body.saved).toHaveLength(4);
    expect(mixed.body.failed).toEqual([
      { name: 'gia.jpg', reason: expect.stringContaining('không phải ảnh') },
    ]);
  });

  it('NT-TRC-01-1/2/3: mốc xếp theo ngày; từ chối mốc không ảnh, ngày tương lai, ngày trước ngày bắt đầu', async () => {
    const product = (
      await a.client.post('/api/my/products', {
        name: 'Sản phẩm thử nhật ký',
        categoryId: category.id,
        form: 'cut',
        description: 'Sản phẩm dùng để thử nhật ký theo lô.',
        unit: 'canh',
        referencePrice: 4000,
      })
    ).body;
    const batch = (
      await a.client.post('/api/my/batches', {
        productId: product.id,
        name: 'Lứa thử mốc',
        startDate: day(ctx.clock, -20),
      })
    ).body;
    const after = day(ctx.clock, -10);
    const before = day(ctx.clock, -15);
    const middle = day(ctx.clock, -12);
    for (const [stage, doneOn] of [
      ['Thu hoạch', after],
      ['Làm đất', before],
      ['Chăm sóc', middle],
    ]) {
      expect(
        (await addMilestone(a.client, batch.id, { stage, doneOn, description: `Mốc ${stage}` }))
          .status,
      ).toBe(201);
    }
    const loaded = (await a.client.get(`/api/my/batches/${batch.id}`)).body;
    expect(loaded.milestones.map((m) => m.doneOn)).toEqual([before, middle, after]);
    expect(loaded.milestones.every((m) => m.images.length === 1)).toBe(true);

    const noImage = await addMilestone(
      a.client,
      batch.id,
      { stage: 'Không ảnh', doneOn: after },
      [],
    );
    expect(noImage.status).toBe(422);
    expect(noImage.body.fields.files).toBeDefined();
    const future = await addMilestone(a.client, batch.id, {
      stage: 'Tương lai',
      doneOn: day(ctx.clock, 2),
    });
    expect(future.status).toBe(422);
    expect(future.body.fields.doneOn).toBeDefined();
    const tooEarly = await addMilestone(a.client, batch.id, {
      stage: 'Quá sớm',
      doneOn: day(ctx.clock, -30),
    });
    expect(tooEarly.status).toBe(422);
    expect(tooEarly.body.fields.doneOn).toBeDefined();
    expect((await a.client.get(`/api/my/batches/${batch.id}`)).body.milestones).toHaveLength(3);

    // Gửi lại cùng khóa yêu cầu (mất mạng) không tạo mốc trùng.
    const key = `${uniq('k')}12345678`;
    const first = await addMilestone(a.client, batch.id, {
      stage: 'Gửi lặp',
      doneOn: after,
      requestKey: key,
    });
    const second = await addMilestone(a.client, batch.id, {
      stage: 'Gửi lặp',
      doneOn: after,
      requestKey: key,
    });
    expect(first.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    expect((await a.client.get(`/api/my/batches/${batch.id}`)).body.milestones).toHaveLength(4);
  });

  it('khóa cùng lô: upload đang xử lý không được ghi sau khi đóng hoặc thu hồi; xóa ảnh đồng thời giữ ít nhất một ảnh', async () => {
    const who = await makeArtisan(ctx, admin);
    const initial = (await who.client.get(`/api/my/batches/${who.batch.id}`)).body;
    const milestone = initial.milestones[0];
    await upload(who.client, 'milestone', milestone.id, [
      await jpeg('them.jpg', { width: 200, height: 200 }),
    ]);
    const images = (await who.client.get(`/api/my/batches/${who.batch.id}`)).body.milestones[0]
      .images;
    const removed = await Promise.all(
      images.map((image) => who.client.delete(`/api/media/${image.id}`)),
    );
    expect(removed.map((r) => r.status).sort()).toEqual([204, 422]);
    expect(
      (await who.client.get(`/api/my/batches/${who.batch.id}`)).body.milestones[0].images,
    ).toHaveLength(1);

    for (const mode of ['close', 'revoke', 'media']) {
      const gardener = await makeArtisan(ctx, admin);
      const media = ctx.app.get(MediaService);
      const original = media.prepare.bind(media);
      let entered;
      let release;
      const preparing = new Promise((resolve) => {
        entered = resolve;
      });
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      media.prepare = async (...args) => {
        const result = await original(...args);
        entered();
        await gate;
        return result;
      };
      let pending;
      try {
        const file = await jpeg('dang-xu-ly.jpg', { width: 200, height: 200 });
        const prior = (await gardener.client.get(`/api/my/batches/${gardener.batch.id}`)).body;
        pending =
          mode === 'media'
            ? upload(gardener.client, 'milestone', prior.milestones[0].id, [file])
            : addMilestone(
                gardener.client,
                gardener.batch.id,
                { stage: 'Mốc bị chặn', doneOn: day(ctx.clock, -1) },
                [file],
              );
        await preparing;
        const closed =
          mode === 'revoke'
            ? await admin.post(`/api/admin/batches/${gardener.batch.id}/revoke`, {
                reason: 'Kiểm tra khóa đồng thời',
              })
            : await gardener.client.post(`/api/my/batches/${gardener.batch.id}/close`);
        expect(closed.status).toBe(200);
        release();
        const rejected = await pending;
        expect(rejected.status).toBe(409);
        const after = (await gardener.client.get(`/api/my/batches/${gardener.batch.id}`)).body;
        expect(after.milestones).toHaveLength(1);
        expect(after.milestones[0].images).toHaveLength(1);
        expect(
          (
            await gardener.client.put(`/api/my/batches/${gardener.batch.id}`, {
              name: 'Không được sửa',
              startDate: prior.startDate,
            })
          ).status,
        ).toBe(409);
      } finally {
        release();
        if (pending) await pending;
        media.prepare = original;
      }
    }
  });
  it('NT-TRC-02: QR của lô sinh sẵn, bền theo mã lô; mỗi lô một trang riêng, không lẫn dữ liệu', async () => {
    const anon = new Client(ctx.url);
    const qr = await a.client.get(`/api/my/batches/${a.batch.id}/qr.png`);
    expect(qr.status).toBe(200);
    expect(qr.headers.get('content-type')).toBe('image/png');
    const expected = await QRCode.toBuffer(`https://vbloom.example/lo/${a.batch.code}`, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
    expect(Buffer.compare(qr.body, expected)).toBe(0);
    // Hai lần tải (hai tem của cùng lô) cho đúng một ảnh; lô khác cho ảnh khác.
    const again = await a.client.get(`/api/my/batches/${a.batch.id}/qr.png`);
    expect(Buffer.compare(qr.body, again.body)).toBe(0);
    const otherQr = await b.client.get(`/api/my/batches/${b.batch.id}/qr.png`);
    expect(Buffer.compare(qr.body, otherQr.body)).not.toBe(0);

    const pageA = (await anon.get(`/api/trace/${a.batch.code}`)).body;
    const pageB = (await anon.get(`/api/trace/${b.batch.code}`)).body;
    expect(pageA.code).toBe(a.batch.code);
    expect(pageB.code).toBe(b.batch.code);
    const idsA = new Set(pageA.milestones.flatMap((m) => m.images.map((i) => i.id)));
    expect(
      pageB.milestones.flatMap((m) => m.images.map((i) => i.id)).some((id) => idsA.has(id)),
    ).toBe(false);
    expect(pageA.artisan.name).not.toBe(pageB.artisan.name);

    // Đổi tên lứa và sản phẩm: mã lô, địa chỉ QR không đổi, trang hiển thị tên mới.
    const detail = (await a.client.get(`/api/my/batches/${a.batch.id}`)).body;
    await a.client.put(`/api/my/batches/${a.batch.id}`, {
      name: 'Lứa đã đổi tên',
      startDate: detail.startDate,
      story: detail.story,
    });
    const renamed = (await anon.get(`/api/trace/${a.batch.code}`)).body;
    expect(renamed.name).toBe('Lứa đã đổi tên');
    expect(renamed.code).toBe(a.batch.code);
    const qrAfter = await a.client.get(`/api/my/batches/${a.batch.id}/qr.png`);
    expect(Buffer.compare(qr.body, qrAfter.body)).toBe(0);
    expect(detail.traceUrl).toBe(`https://vbloom.example/lo/${a.batch.code}`);
  });

  it('NT-TRC-02-6, NT-TRC-01-5: mã không tồn tại, lô Nháp, lô bị thu hồi mỗi loại một thông báo; đóng lô thì chỉ đọc', async () => {
    const anon = new Client(ctx.url);
    expect((await anon.get('/api/trace/TT-0000-9999')).body.code).toBe('BATCH_NOT_FOUND');
    const product = (
      await b.client.post('/api/my/products', {
        name: 'Sản phẩm thử trạng thái lô',
        categoryId: category.id,
        form: 'cut',
        description: 'Sản phẩm dùng để thử trạng thái của lô.',
        unit: 'canh',
        referencePrice: 4000,
      })
    ).body;
    const draft = (
      await b.client.post('/api/my/batches', {
        productId: product.id,
        name: 'Lứa nháp',
        startDate: day(ctx.clock, -3),
      })
    ).body;
    const notPublished = await anon.get(`/api/trace/${draft.code}`);
    expect(notPublished.status).toBe(404);
    expect(notPublished.body.code).toBe('BATCH_NOT_PUBLISHED');
    expect(JSON.stringify(notPublished.body)).not.toContain('Lứa nháp');
    // Công bố thiếu điều kiện bị từ chối kèm nội dung còn thiếu.
    const early = await b.client.post(`/api/my/batches/${draft.id}/publish`);
    expect(early.status).toBe(409);
    expect(early.body.current.missing.length).toBeGreaterThan(0);
    // Lô Nháp xóa được; lô đã công bố thì không.
    expect((await b.client.delete(`/api/my/batches/${draft.id}`)).status).toBe(204);
    expect((await b.client.delete(`/api/my/batches/${b.batch.id}`)).status).toBe(409);

    // Đóng lô: thêm hoặc sửa mốc bị từ chối, trang vẫn mở.
    expect((await b.client.post(`/api/my/batches/${b.batch.id}/close`)).status).toBe(200);
    const add = await addMilestone(b.client, b.batch.id, {
      stage: 'Sau khi đóng',
      doneOn: day(ctx.clock, -1),
    });
    expect(add.status).toBe(409);
    const closed = (await anon.get(`/api/trace/${b.batch.code}`)).body;
    expect(closed.status).toBe('closed');
    expect((await b.client.post(`/api/my/batches/${b.batch.id}/publish`)).status).toBe(409);

    // BQL thu hồi: trang báo đã gỡ, sản phẩm không còn lô công khai tự Tạm ẩn; khôi phục lại được.
    expect(
      (await a.client.post(`/api/admin/batches/${b.batch.id}/revoke`, { reason: 'x' })).status,
    ).toBe(403);
    const revoked = await admin.post(`/api/admin/batches/${b.batch.id}/revoke`, {
      reason: 'Ảnh không đúng lô',
    });
    expect(revoked.status).toBe(200);
    expect((await anon.get(`/api/trace/${b.batch.code}`)).body.code).toBe('BATCH_REVOKED');
    expect((await b.client.get(`/api/my/products/${b.product.id}`)).body.status).toBe('hidden');
    expect((await anon.get(`/api/products/${b.product.slug}`)).status).toBe(404);
    expect((await admin.post(`/api/admin/batches/${b.batch.id}/restore`)).status).toBe(200);
    expect((await anon.get(`/api/trace/${b.batch.code}`)).body.status).toBe('closed');
    expect((await anon.get(`/api/products/${b.product.slug}`)).status).toBe(404);
    const notices = (await b.client.get('/api/notifications')).body.items;
    expect(notices).toContainEqual(
      expect.objectContaining({
        type: 'batch.restored',
        link: `/quan-ly/san-pham?id=${b.product.id}`,
        body: expect.stringContaining('vẫn tạm ẩn'),
      }),
    );
  });

  it('NT-BUY-01-1/5, QT-SP-05/07: lọc theo phân loại và nhà vườn kết hợp; sản phẩm Nháp và Tạm ẩn không lộ; tối đa 24 mỗi trang', async () => {
    const anon = new Client(ctx.url);
    const all = await anon.get('/api/products?pageSize=24');
    expect(all.body.items.length).toBeLessThanOrEqual(24);
    const onlyCuc = await anon.get('/api/products?category=hoa-cuc&pageSize=24');
    expect(onlyCuc.body.items.every((i) => i.category.slug === 'hoa-cuc')).toBe(true);
    const byArtisan = await anon.get(`/api/products?artisan=${a.slug}&pageSize=24`);
    expect(byArtisan.body.items.length).toBeGreaterThan(0);
    expect(byArtisan.body.items.every((i) => i.artisan.slug === a.slug)).toBe(true);
    expect(byArtisan.body.items.find((item) => item.id === a.product.id).seasonMonths).toEqual([]);
    const both = await anon.get(`/api/products?artisan=${a.slug}&category=hoa-hong`);
    expect(both.body.total).toBe(0);
    expect((await anon.get('/api/products?pageSize=100')).status).toBe(422);
    // Ảnh thu nhỏ ở danh sách, không phải ảnh lớn.
    expect(all.body.items.every((i) => !i.cover || i.cover.thumb.endsWith('/thumb'))).toBe(true);
    const draft = (
      await a.client.post('/api/my/products', {
        name: 'Sản phẩm nháp ẩn',
        categoryId: category.id,
        form: 'cut',
        description: 'Sản phẩm nháp không được lộ ra ngoài.',
        unit: 'canh',
        referencePrice: 4000,
      })
    ).body;
    expect((await anon.get(`/api/products/${draft.slug}`)).status).toBe(404);
    const search = await anon.get('/api/products?q=sản phẩm nháp ẩn');
    expect(search.body.total).toBe(0);
    // Sản phẩm đã có lô công bố không xóa được, chỉ ẩn.
    expect((await a.client.post(`/api/my/products/${a.product.id}/hide`)).status).toBe(200);
    expect((await a.client.delete(`/api/my/products/${a.product.id}`)).status).toBe(409);
    expect((await anon.get(`/api/products/${a.product.slug}`)).status).toBe(404);
  });

  it('thứ tự mặc định đưa cây giống xuống sau hoa; sort=newest vẫn thuần theo ngày tạo', async () => {
    const anon = new Client(ctx.url);
    // Đọc hết các trang: CSDL kiểm thử dùng chung có thể có nhiều hơn một trang sản phẩm.
    const slugs = async (query) => {
      const all = [];
      for (let page = 1; ; page += 1) {
        const { items, total } = (await anon.get(`/api/products?pageSize=24&page=${page}${query}`))
          .body;
        all.push(...items.map((item) => item.slug));
        if (!items.length || all.length >= total) return all;
      }
    };
    const newest = await slugs('&sort=newest');
    expect(newest.length).toBeGreaterThan(1);
    const setForm = (form) =>
      ctx.database.query('UPDATE products SET form = $1 WHERE slug = $2', [form, newest[0]]);
    await setForm('seedling');
    try {
      // CSDL dùng chung có thể đã có cây giống từ ca khác: tách theo dữ liệu thật, không giả định chỉ có một.
      const rows = await ctx.database.query("SELECT slug FROM products WHERE form = 'seedling'");
      const nursery = new Set(rows.map((row) => row.slug));
      expect(nursery.has(newest[0])).toBe(true);
      expect(await slugs('')).toEqual([
        ...newest.filter((slug) => !nursery.has(slug)),
        ...newest.filter((slug) => nursery.has(slug)),
      ]);
      expect(await slugs('&sort=newest')).toEqual(newest);
    } finally {
      await setForm('cut');
    }
  });

  it('lọc /api/my/batches?status=public trả cả lô đã đóng và qr.png hỗ trợ tham số thử lại ?t=', async () => {
    const extraDraft = (
      await b.client.post('/api/my/batches', {
        productId: b.product.id,
        name: 'Lứa nháp ẩn khỏi public',
        startDate: day(ctx.clock, -1),
      })
    ).body;
    const publicRes = await b.client.get('/api/my/batches?status=public');
    expect(publicRes.status).toBe(200);
    const ids = publicRes.body.items.map((item) => item.id);
    expect(ids).toContain(b.batch.id);
    expect(ids).not.toContain(extraDraft.id);
    const pubItem = publicRes.body.items.find((item) => item.id === b.batch.id);
    expect(pubItem).toMatchObject({
      expectedHarvestOn: null,
      latestStage: expect.any(String),
      latestMilestoneOn: expect.any(String),
      latestPhoto: expect.objectContaining({ thumb: expect.any(String) }),
    });

    const qrRes = await a.client.request(
      'GET',
      `/api/my/batches/${a.batch.id}/qr.png?size=512&t=1`,
    );
    expect(qrRes.status).toBe(200);
    expect(qrRes.headers.get('content-type')).toContain('image/png');
  });

  it('FARM-04: GET /api/my/batches/board đếm đúng toàn vườn vượt phân trang, kiểm quyền, không lộ vườn khác, tách lô thu hồi và không suy luận đã bán từ đóng gói', async () => {
    const anon = new Client(ctx.url);
    expect((await anon.get('/api/my/batches/board')).status).toBe(401);

    const outsider = await makeBuyer(ctx, 'board-buyer');
    expect((await outsider.client.get('/api/my/batches/board')).status).toBe(403);

    // Dựng hai vườn độc lập để chứng minh không lộ lô giữa các vườn và kiểm tra vượt trang 20 lô.
    const farm = await makeArtisan(ctx, admin, { name: 'Vườn bảng toàn vườn' });
    const otherFarm = await makeArtisan(ctx, admin, { name: 'Vườn khác tách biệt' });
    const staffUser = await makeBuyer(ctx, 'board-staff');
    await addStaff(farm, staffUser.email, 'Nhân viên ghi nhật ký');

    const startDate = day(ctx.clock, -12);
    const doneOn = day(ctx.clock, -5);
    const story = 'Lứa hoa dùng để kiểm tra tổng hợp bảng giai đoạn toàn vườn.';

    // 1) Lô đã công bố có mốc "Phân loại, bó, đóng gói" nhưng chưa giao (deliveredQty = 0): KHÔNG suy luận là Đã bán.
    const packedBatch = (
      await farm.client.post('/api/my/batches', {
        productId: farm.product.id,
        name: 'Lứa mới đóng gói chưa giao',
        startDate,
        story,
      })
    ).body;
    expect(
      (
        await addMilestone(farm.client, packedBatch.id, {
          stage: 'Phân loại, bó, đóng gói',
          doneOn,
        })
      ).status,
    ).toBe(201);
    expect((await farm.client.post(`/api/my/batches/${packedBatch.id}/publish`)).status).toBe(200);

    // 2) Lô đã đóng -> Đã bán.
    const closedBatch = (
      await farm.client.post('/api/my/batches', {
        productId: farm.product.id,
        name: 'Lứa đã bán đóng sổ',
        startDate,
        story,
      })
    ).body;
    expect(
      (await addMilestone(farm.client, closedBatch.id, { stage: 'Thu hoạch', doneOn })).status,
    ).toBe(201);
    expect((await farm.client.post(`/api/my/batches/${closedBatch.id}/publish`)).status).toBe(200);
    expect((await farm.client.post(`/api/my/batches/${closedBatch.id}/close`)).status).toBe(200);

    // 3) Lô bị BQL thu hồi -> phải tách riêng vào nhóm thu-hoi, không nằm trong chăm sóc hay đã bán.
    const revokedBatch = (
      await farm.client.post('/api/my/batches', {
        productId: farm.product.id,
        name: 'Lứa bị thu hồi',
        startDate,
        story,
      })
    ).body;
    expect(
      (
        await addMilestone(farm.client, revokedBatch.id, {
          stage: 'Chăm sóc: tưới, bón phân, làm cỏ',
          doneOn,
        })
      ).status,
    ).toBe(201);
    expect((await farm.client.post(`/api/my/batches/${revokedBatch.id}/publish`)).status).toBe(200);
    expect(
      (
        await admin.post(`/api/admin/batches/${revokedBatch.id}/revoke`, {
          reason: 'Kiểm thử tách lô thu hồi trên bảng giai đoạn',
        })
      ).status,
    ).toBe(200);

    // 4) Thêm 18 lô nháp để tổng toàn vườn là 22 lô (> 20 lô/trang của danh sách phân trang).
    for (let i = 1; i <= 18; i += 1) {
      const created = await farm.client.post('/api/my/batches', {
        productId: farm.product.id,
        name: `Lứa nháp vượt trang ${i}`,
        startDate: day(ctx.clock, -2),
      });
      expect(created.status).toBe(201);
    }

    // Xác nhận danh sách phân trang chỉ trả 20 lô ở trang 1 trong tổng 22 lô.
    const page1 = await farm.client.get('/api/my/batches?page=1');
    expect(page1.status).toBe(200);
    expect(page1.body.total).toBe(22);
    expect(page1.body.items).toHaveLength(20);

    // Bảng tổng hợp phải trả đủ 22 lô toàn vườn, không chứa lô vườn khác và không trả cột text nặng `story`.
    const board = await farm.client.get('/api/my/batches/board');
    expect(board.status).toBe(200);
    expect(board.body.total).toBe(22);
    expect(board.body.truncated).toBe(false);
    expect(board.body.items).toHaveLength(22);
    expect(board.body.stageCounts).toEqual({
      'lam-dat': 18,
      'xuong-giong': 1,
      'cham-soc': 1,
      no: 0,
      'thu-hoach': 0,
      'da-ban': 1,
      'thu-hoi': 1,
    });
    const sumStages = Object.values(board.body.stageCounts).reduce((acc, n) => acc + n, 0);
    expect(sumStages).toBe(board.body.total);
    const returnedIds = new Set(board.body.items.map((item) => item.id));
    expect(returnedIds.has(otherFarm.batch.id)).toBe(false);
    expect(returnedIds.has(packedBatch.id)).toBe(true);
    expect(returnedIds.has(revokedBatch.id)).toBe(true);
    expect(board.body.items.every((item) => !('story' in item))).toBe(true);

    // Lọc riêng theo trạng thái thu hồi chỉ đếm lô thu hồi, không đếm vào đang chăm sóc.
    const revokedOnly = await farm.client.get('/api/my/batches/board?status=revoked');
    expect(revokedOnly.status).toBe(200);
    expect(revokedOnly.body.total).toBe(1);
    expect(revokedOnly.body.stageCounts['thu-hoi']).toBe(1);
    expect(revokedOnly.body.stageCounts['cham-soc']).toBe(0);
    expect(revokedOnly.body.stageCounts['da-ban']).toBe(0);

    // Thẻ lô đóng gói chưa giao giữ nguyên dữ kiện thật (deliveredQty = 0) và không kèm cột văn bản lớn.
    const packedCard = board.body.items.find((item) => item.id === packedBatch.id);
    expect(packedCard).toMatchObject({
      status: 'published',
      deliveredQty: 0,
      latestStage: 'Phân loại, bó, đóng gói',
    });
    for (const heavy of ['story', 'description', 'variety', 'area', 'revokeReason']) {
      expect(board.body.items.every((item) => !(heavy in item))).toBe(true);
    }

    // Bộ lọc không mở đường sang vườn khác: productId của vườn khác không trả lô nào, kể cả khi hợp lệ.
    const crossProduct = await farm.client.get(
      `/api/my/batches/board?productId=${otherFarm.product.id}`,
    );
    expect(crossProduct.status).toBe(200);
    expect(crossProduct.body.total).toBe(0);
    expect(crossProduct.body.items).toEqual([]);
    expect(Object.values(crossProduct.body.stageCounts).every((n) => n === 0)).toBe(true);
    // Trạng thái lạ bị từ chối thay vì lọt xuống truy vấn.
    expect((await farm.client.get('/api/my/batches/board?status=bogus')).status).toBe(422);
    // Lọc công khai chỉ gồm lô đã công bố và đã đóng của chính vườn (lô vườn mới + đóng gói + đã đóng).
    const publicOnly = await farm.client.get('/api/my/batches/board?status=public');
    expect(publicOnly.body.total).toBe(3);
    expect(publicOnly.body.stageCounts['da-ban']).toBe(1);
    expect(publicOnly.body.stageCounts['thu-hoi']).toBe(0);
    // Vườn khác chỉ thấy đúng lô của mình.
    const otherBoard = await otherFarm.client.get('/api/my/batches/board');
    expect(otherBoard.status).toBe(200);
    expect(otherBoard.body.total).toBe(1);
    expect(otherBoard.body.items.map((item) => item.id)).toEqual([otherFarm.batch.id]);

    // Nhân viên vườn đang hoạt động xem được đúng bảng của vườn mình.
    const staffBoard = await staffUser.client.get('/api/my/batches/board');
    expect(staffBoard.status).toBe(200);
    expect(staffBoard.body.total).toBe(22);
    expect(staffBoard.body.stageCounts).toEqual(board.body.stageCounts);

    // Khi nhà vườn bị tạm ngưng, cả chủ vườn lẫn nhân viên đều bị chặn quyền truy cập bảng.
    const suspended = await admin.post(`/api/admin/artisans/${farm.profileId}/suspend`, {
      reason: 'Tạm ngưng kiểm thử quyền /api/my/batches/board',
    });
    expect(suspended.status).toBe(200);
    expect((await farm.client.get('/api/my/batches/board')).status).toBe(403);
    expect((await staffUser.client.get('/api/my/batches/board')).status).toBe(403);
  });

  it('FARM-04: bảng giai đoạn đếm đúng 721 lô thật vượt mốc 500 và ngoài 200 thẻ đầu, kể cả lô đã giao có mốc Chăm sóc', async () => {
    const farm = await makeArtisan(ctx, admin, { name: 'Vườn bảng trên 500 lô' });
    const tag = Math.random().toString(36).slice(2, 8);
    // Dữ liệu nhẹ dựng bằng SQL theo tập hợp (720 lô + 1 lô của makeArtisan), cũ hơn lô vừa tạo để thứ tự
    // `createdAt DESC` của bảng là: lô makeArtisan, rồi vị trí i = 1..720. 200 thẻ đầu gồm i = 1..199.
    //  1..100 closed | 101..130 published đã giao, mốc Chăm sóc | 131..199 revoked
    //  200..350 closed | 351..400 published đã giao, mốc Chăm sóc | 401..500 published chưa giao, mốc đóng gói
    //  501..600 draft, mốc Xuống giống | 601..700 draft chưa có mốc | 701..720 revoked
    await ctx.database.query(
      `INSERT INTO batches (id, code, "productId", "artisanId", name, "startDate", "expectedQty", "reservedQty",
         "deliveredQty", "expectedUnit", status, "statusBeforeRevoke", "contentUpdatedAt", "createdAt", "updatedAt")
       SELECT gen_random_uuid(), 'TB-' || $3::text || '-' || g.i, $1::uuid, $2::uuid, 'Lô dữ liệu nhẹ ' || g.i, now()::date - 30,
         10,
         CASE WHEN g.i BETWEEN 101 AND 130 OR g.i BETWEEN 351 AND 400 THEN 5 ELSE 0 END,
         CASE WHEN g.i BETWEEN 101 AND 130 OR g.i BETWEEN 351 AND 400 THEN 5 ELSE 0 END,
         'canh',
         CASE WHEN g.i <= 100 OR g.i BETWEEN 200 AND 350 THEN 'closed'
              WHEN g.i BETWEEN 101 AND 130 OR g.i BETWEEN 351 AND 500 THEN 'published'
              WHEN g.i BETWEEN 501 AND 700 THEN 'draft'
              ELSE 'revoked' END,
         CASE WHEN g.i BETWEEN 131 AND 199 OR g.i >= 701 THEN 'published' END,
         now(), now() - interval '1 hour' - g.i * interval '1 second', now()
       FROM generate_series(1, 720) AS g(i)`,
      [farm.product.id, farm.profileId, tag],
    );
    await ctx.database.query(
      `INSERT INTO milestones (id, "batchId", stage, "doneOn", "createdAt", "updatedAt")
       SELECT gen_random_uuid(), b.id,
         CASE WHEN n.i BETWEEN 101 AND 130 OR n.i BETWEEN 351 AND 400 THEN 'Chăm sóc: tưới, bón phân, làm cỏ'
              WHEN n.i BETWEEN 401 AND 500 THEN 'Phân loại, bó, đóng gói'
              ELSE 'Xuống giống' END,
         now()::date - 5, now(), now()
       FROM batches b
       CROSS JOIN LATERAL (SELECT split_part(b.code, '-', 3)::int AS i) AS n
       WHERE b."artisanId" = $1::uuid AND b.code LIKE 'TB-' || $2::text || '-%'
         AND ((n.i BETWEEN 101 AND 130) OR (n.i BETWEEN 351 AND 600))`,
      [farm.profileId, tag],
    );

    const expectedCounts = {
      'lam-dat': 100,
      'xuong-giong': 101,
      'cham-soc': 100,
      no: 0,
      'thu-hoach': 80,
      'da-ban': 251,
      'thu-hoi': 89,
    };
    const board = await farm.client.get('/api/my/batches/board');
    expect(board.status).toBe(200);
    expect(board.body.total).toBe(721);
    expect(board.body.truncated).toBe(true);
    expect(board.body.items).toHaveLength(200);
    expect(board.body.stageCounts).toEqual(expectedCounts);
    expect(Object.values(board.body.stageCounts).reduce((a, n) => a + n, 0)).toBe(721);
    // 200 thẻ đầu gồm 1 lô makeArtisan + 100 closed + 30 published đã giao + 69 revoked.
    const tally = {};
    for (const item of board.body.items) tally[item.status] = (tally[item.status] ?? 0) + 1;
    expect(tally).toEqual({ published: 31, closed: 100, revoked: 69 });
    // Payload bị chặn: không đọc cột văn bản lớn và không vượt vài trăm KB dù vườn có 721 lô.
    expect(board.body.items.every((item) => !('story' in item))).toBe(true);
    expect(JSON.stringify(board.body).length).toBeLessThan(250_000);
    // Lô giao 5/10 ở cả trong và ngoài 200 thẻ đầu vẫn thuộc nhóm Thu hoạch.
    const deliveredInCards = board.body.items.filter(
      (item) => item.status === 'published' && item.deliveredQty > 0,
    );
    expect(deliveredInCards).toHaveLength(30);
    expect(deliveredInCards.every((item) => item.latestStage?.startsWith('Chăm sóc'))).toBe(true);

    // Lọc theo trạng thái: mỗi nhóm đếm đúng cả khi phải quét ngoài 200 thẻ.
    const closed = await farm.client.get('/api/my/batches/board?status=closed');
    expect(closed.body.total).toBe(251);
    expect(closed.body.truncated).toBe(true);
    expect(closed.body.stageCounts['da-ban']).toBe(251);
    const draft = await farm.client.get('/api/my/batches/board?status=draft');
    expect(draft.body.total).toBe(200);
    expect(draft.body.truncated).toBe(false);
    expect(draft.body.stageCounts['lam-dat']).toBe(100);
    expect(draft.body.stageCounts['xuong-giong']).toBe(100);
    const revoked = await farm.client.get('/api/my/batches/board?status=revoked');
    expect(revoked.body.total).toBe(89);
    expect(revoked.body.stageCounts['thu-hoi']).toBe(89);
    const published = await farm.client.get('/api/my/batches/board?status=published');
    expect(published.body.total).toBe(181);
    expect(published.body.stageCounts['da-ban']).toBe(0);
    expect(published.body.stageCounts['thu-hoach']).toBe(80);
    const matching = await farm.client.get(
      '/api/my/batches?status=available&unit=canh&q=' + encodeURIComponent('du lieu nhe 351'),
    );
    expect(matching.status, JSON.stringify(matching.body)).toBe(200);
    expect(matching.body.total).toBe(1);
    expect(matching.body.items[0]).toMatchObject({
      availableQty: 5,
      acceptsNewOrders: true,
      deliveredQty: 5,
    });
    expect(published.body.stageCounts['cham-soc']).toBe(100);
    expect(published.body.stageCounts['xuong-giong']).toBe(1);
  });
});
