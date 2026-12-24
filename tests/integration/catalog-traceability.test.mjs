import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MediaService } from '../../apps/api/dist/modules/media/media.service.js';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { Client, adminClient, boot, day, formWith, jpeg, makeArtisan, uniq } from './helpers.mjs';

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
});
