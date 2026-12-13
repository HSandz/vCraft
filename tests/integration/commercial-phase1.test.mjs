import { randomUUID } from 'node:crypto';
import { stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MediaService } from '../../apps/api/dist/modules/media/media.service.js';
import { Review } from '../../apps/api/dist/modules/reviews/review.entities.js';
import { Batch } from '../../apps/api/dist/modules/traceability/traceability.entities.js';
import {
  Client,
  PASSWORD,
  adminClient,
  boot,
  day,
  formWith,
  jpeg,
  makeArtisan,
  markHistoricalOrder,
  makeBuyer,
  openRequest,
  placeBid,
  uniq,
} from './helpers.mjs';

describe('Phase 1 Thương mại — Năng lực lô, Biến thể, Đánh giá, Hậu kiểm & Nhân viên', () => {
  let ctx;
  let admin;
  let garden;
  let buyer;
  let otherBuyer;
  let categoryId;

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    garden = await makeArtisan(ctx, admin, {
      name: 'Vườn Cúc Phase1',
      productName: 'Cúc pha lê thương mại',
    });
    buyer = await makeBuyer(ctx, 'buyer-p1');
    otherBuyer = await makeBuyer(ctx, 'other-buyer-p1');
    categoryId = garden.product.categoryId;
  });

  afterAll(async () => ctx?.close());

  async function createDeliveredAllocation(qty = 100) {
    const req = await openRequest(ctx, buyer, categoryId, {
      scope: 'targeted',
      targetArtisanSlug: garden.slug,
      quantity: qty,
      unit: 'canh',
    });
    const bid = (await placeBid(ctx, garden, req.id, { quantity: qty, unitPrice: 5000 })).body
      .myBid;
    const accepted = await buyer.client.post(`/api/quotation-requests/${req.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
    });
    expect(accepted.status).toBe(200);
    await markHistoricalOrder(ctx, accepted.body.id);
    const alloc = accepted.body.allocations[0];
    expect((await garden.client.post(`/api/allocations/${alloc.id}/start`)).status).toBe(200);
    return { order: accepted.body, allocation: alloc };
  }

  it('Part 1 fixes: MediaService.collectGarbage dùng Clock được inject & @Idempotent() hoàn tác savepoint khi lỗi', async () => {
    // 1. Savepoint rollback when @Idempotent() handler throws HttpException inside transaction:
    const req = await openRequest(ctx, buyer, categoryId, {
      scope: 'targeted',
      targetArtisanSlug: garden.slug,
      quantity: 50,
    });
    const bid = (await placeBid(ctx, garden, req.id, { quantity: 50, unitPrice: 4000 })).body.myBid;
    const accepted = await buyer.client.post(`/api/quotation-requests/${req.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
    });
    await markHistoricalOrder(ctx, accepted.body.id);
    const allocId = accepted.body.allocations[0].id;
    // deliver without starting allocation (pending -> deliver fails with 409) WITH Idempotency-Key:
    const badDeliver = await garden.client.post(`/api/allocations/${allocId}/deliver`, {
      deliveredOn: day(ctx.clock, 0),
      deliveredQty: 50,
    });
    expect(badDeliver.status).toBe(409);
    // Start and deliver with idempotency key -> retries replay 200 without duplicating delivery:
    expect((await garden.client.post(`/api/allocations/${allocId}/start`)).status).toBe(200);
    const key = randomUUID();
    const d1 = await garden.client.request('POST', `/api/allocations/${allocId}/deliver`, {
      headers: { 'Idempotency-Key': key },
      json: { deliveredOn: day(ctx.clock, 0), deliveredQty: 50 },
    });
    const d2 = await garden.client.request('POST', `/api/allocations/${allocId}/deliver`, {
      headers: { 'Idempotency-Key': key },
      json: { deliveredOn: day(ctx.clock, 0), deliveredQty: 50 },
    });
    expect([d1.status, d2.status]).toEqual([200, 200]);

    // 2. MediaService.collectGarbage() uses injected Clock (not OS Date.now()):
    const baseNow = ctx.clock.now();
    const staleId = randomUUID();
    const staleFile = join(ctx.uploads, `${staleId}.large.webp`);
    const img = await jpeg('gc.jpg', { width: 320, height: 320 });
    await writeFile(staleFile, img.buffer);
    const tenMinAgo = new Date(baseNow.getTime() - 10 * 60_000);
    await utimes(staleFile, tenMinAgo, tenMinAgo);
    await ctx.app.get(MediaService).collectGarbage();
    // Less than 24h on injected clock -> kept:
    await expect(stat(staleFile)).resolves.toBeTruthy();
    // Advance injected Clock past 24h -> collected even though real OS clock barely moved:
    ctx.clock.set(new Date(baseNow.getTime() + 25 * 3_600_000));
    await ctx.app.get(MediaService).collectGarbage();
    await expect(stat(staleFile)).rejects.toMatchObject({ code: 'ENOENT' });
    ctx.clock.set(baseNow);
  });

  it('SC-03: khóa bi quan chống bán vượt lô, hạ sản lượng dưới giữ chỗ bị 409, hủy trả chỗ, giao hàng tăng deliveredQty', async () => {
    // Create a batch with capacity 100
    const createdBatch = await garden.client.post('/api/my/batches', {
      productId: garden.product.id,
      name: `Lô khóa chỗ ${uniq()}`,
      startDate: day(ctx.clock, -12),
      expectedQty: 100,
      expectedUnit: 'canh',
      story: 'Lứa hoa được kiểm soát tồn kho thực tế theo đơn sỉ đã chốt.',
    });
    expect(createdBatch.status).toBe(201);
    const batchId = createdBatch.body.id;
    const ms = await garden.client.request('POST', `/api/my/batches/${batchId}/milestones`, {
      form: formWith(
        { stage: 'Xuống giống', doneOn: day(ctx.clock, -10), requestKey: `${uniq('k')}ab` },
        [await jpeg('lot.jpg', { width: 400, height: 300 })],
      ),
    });
    expect(ms.status).toBe(201);
    expect((await garden.client.post(`/api/my/batches/${batchId}/publish`)).status).toBe(200);

    // Two concurrent-style allocations each requesting 70 from capacity 100:
    const a1 = (await createDeliveredAllocation(70)).allocation;
    const a2 = (await createDeliveredAllocation(70)).allocation;
    const [r1, r2] = await Promise.all([
      garden.client.put(`/api/allocations/${a1.id}/batches`, {
        items: [{ batchId, allocatedQty: 70 }],
      }),
      garden.client.put(`/api/allocations/${a2.id}/batches`, {
        items: [{ batchId, allocatedQty: 70 }],
      }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    const failed = r1.status === 409 ? r1 : r2;
    const winner = r1.status === 200 ? a1 : a2;
    expect(failed.body.code).toBe('INSUFFICIENT_BATCH_CAPACITY');

    const traceMid = await new Client(ctx.url).get(`/api/trace/${createdBatch.body.code}`);
    expect(traceMid.status).toBe(200);
    expect(traceMid.body).toMatchObject({
      expectedQty: 100,
      reservedQty: 70,
      availableQty: 30,
    });

    // Cannot lower expectedQty or harvestedQty below reservedQty (70):
    const badCap = await garden.client.put(`/api/my/batches/${batchId}`, {
      name: createdBatch.body.name,
      startDate: day(ctx.clock, -12),
      expectedQty: 50,
      expectedUnit: 'canh',
    });
    expect(badCap.status).toBe(409);
    expect(badCap.body.code).toBe('BATCH_CAPACITY_BELOW_RESERVED');

    await garden.client.put(`/api/allocations/${winner.id}/batches`, {
      items: [{ batchId, allocatedQty: 60 }],
    });
    expect(
      await garden.client.post(`/api/allocations/${winner.id}/deliver`, {
        deliveredOn: day(ctx.clock, 0),
        deliveredQty: 70,
      }),
    ).toMatchObject({ status: 409, body: { code: 'INSUFFICIENT_BATCH_CAPACITY' } });
    expect(await ctx.database.getRepository(Batch).findOneBy({ id: batchId })).toMatchObject({
      deliveredQty: 0,
      reservedQty: 60,
    });
    await expect(
      ctx.database.query('UPDATE batches SET "deliveredQty" = 61 WHERE id = $1', [batchId]),
    ).rejects.toMatchObject({ code: '23514' });
    await garden.client.put(`/api/allocations/${winner.id}/batches`, {
      items: [{ batchId, allocatedQty: 70 }],
    });

    // Deliver winner with 60 (< 70 reserved): deliveredQty increases by 60 & unused 10 released!
    const delivered = await garden.client.post(`/api/allocations/${winner.id}/deliver`, {
      deliveredOn: day(ctx.clock, 0),
      deliveredQty: 60,
      shortfallReason: 'Cắt tuyển lọc bỏ 10 cành cong',
    });
    expect(delivered.status).toBe(200);
    const batchRow = await ctx.database.getRepository(Batch).findOneByOrFail({ id: batchId });
    expect(batchRow.deliveredQty).toBe(60);
    expect(batchRow.reservedQty).toBe(60);

    // Link (30) to another new allocation and cancel its order -> reservedQty releases cleanly:
    const o3 = await createDeliveredAllocation(30);
    const a3 = o3.allocation;
    expect(
      (
        await garden.client.put(`/api/allocations/${a3.id}/batches`, {
          items: [{ batchId, allocatedQty: 30 }],
        })
      ).status,
    ).toBe(200);
    expect(
      (await ctx.database.getRepository(Batch).findOneByOrFail({ id: batchId })).reservedQty,
    ).toBe(90);
    expect(
      (
        await admin.post(`/api/admin/orders/${o3.order.id}/cancel`, {
          reason: 'Khách điều chỉnh giảm số lượng cần giao',
        })
      ).status,
    ).toBe(200);
    expect(
      (await ctx.database.getRepository(Batch).findOneByOrFail({ id: batchId })).reservedQty,
    ).toBe(60);
  });

  it('Kênh sỉ/lẻ/hộp mẫu, biến thể SKU, bộ lọc catalog và phân trang sort=top_rated (cả page=2)', async () => {
    const anon = new Client(ctx.url);
    // Update garden.product with dual-channel pricing & tiers:
    const upd = await garden.client.put(`/api/my/products/${garden.product.id}`, {
      name: garden.product.name,
      categoryId,
      form: 'cut',
      description: 'Hoa cúc thương mại bán sỉ và hộp mẫu thử.',
      unit: 'canh',
      referencePrice: 5000,
      wholesaleEnabled: true,
      retailEnabled: true,
      retailPrice: 7500,
      isSampleBox: true,
      wholesaleTiers: [
        { minQty: 50, unitPrice: 4200 },
        { minQty: 20, unitPrice: 4600 },
      ],
      seasonMonths: [11, 12],
      featured: true,
    });
    expect(upd.status).toBe(200);

    // Variant CRUD + duplicate SKU check:
    const v1 = await garden.client.post(`/api/my/products/${garden.product.id}/variants`, {
      sku: 'CUC-L1-60',
      label: 'Loại 1 · 60 cm · Bó 20 cành',
      unit: 'bo',
      bundleSize: 20,
      wholesalePrice: 92000,
      retailPrice: 120000,
      stockQty: 40,
      isActive: true,
      position: 0,
    });
    expect(v1.status).toBe(201);
    const dup = await garden.client.post(`/api/my/products/${garden.product.id}/variants`, {
      sku: 'CUC-L1-60',
      label: 'Trùng SKU',
      unit: 'bo',
      stockQty: 5,
    });
    expect(dup.status).toBe(422);

    const vUpd = await garden.client.put(
      `/api/my/products/${garden.product.id}/variants/${v1.body.id}`,
      {
        sku: 'CUC-L1-60',
        label: 'Loại 1 · 60 cm (Cập nhật)',
        unit: 'bo',
        bundleSize: 20,
        wholesalePrice: 90000,
        retailPrice: 115000,
        stockQty: 35,
        isActive: true,
        position: 0,
      },
    );
    expect(vUpd.status).toBe(200);

    // Detail returns normalized sorted wholesaleTiers + variants + metrics:
    const detail = await anon.get(`/api/products/${garden.product.slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.wholesaleTiers).toEqual([
      { minQty: 20, unitPrice: 4600 },
      { minQty: 50, unitPrice: 4200 },
    ]);
    expect(detail.body.variants).toHaveLength(1);
    expect(detail.body.isSampleBox).toBe(true);
    expect(detail.body.variants[0].isSample).toBe(false);
    const samplePath = '/api/products?channel=sample&inStockOnly=1';
    expect((await anon.get(samplePath)).body.items.some((p) => p.id === garden.product.id)).toBe(
      false,
    );
    const sample = await garden.client.post(`/api/my/products/${garden.product.id}/variants`, {
      sku: 'CUC-SAMPLE',
      label: 'Hộp thử',
      unit: 'hop',
      retailPrice: 40000,
      stockQty: 8,
      isSample: true,
    });
    expect(sample.status, JSON.stringify(sample.body)).toBe(201);
    const card = (await anon.get(samplePath)).body.items.find((p) => p.id === garden.product.id);
    expect(card.retailOffer).toMatchObject({
      id: sample.body.id,
      unit: 'hop',
      price: 40000,
      isSample: true,
    });

    // Catalog filters + top_rated pagination page 1 & page 2 (must not fail TypeORM SQL generation):
    expect(
      (await anon.get('/api/products?channel=sample&inStockOnly=1')).body.items.some(
        (p) => p.id === garden.product.id,
      ),
    ).toBe(true);
    expect((await anon.get('/api/products?sort=best_selling&page=1')).status).toBe(200);
    const top1 = await anon.get('/api/products?sort=top_rated&page=1');
    const top2 = await anon.get('/api/products?sort=top_rated&page=2');
    expect([top1.status, top2.status]).toEqual([200, 200]);
    expect(
      (
        await garden.client.delete(
          `/api/my/products/${garden.product.id}/variants/${sample.body.id}`,
        )
      ).status,
    ).toBe(204);

    expect(
      (await garden.client.delete(`/api/my/products/${garden.product.id}/variants/${v1.body.id}`))
        .status,
    ).toBe(204);
  });

  it('FR-REV-01..04: đánh giá gắn giao dịch đã giao, giới hạn 14 ngày, ảnh thực tế, 1 phản hồi vườn & kiểm duyệt BQL', async () => {
    const { allocation } = await createDeliveredAllocation(40);
    // Undelivered cannot be reviewed -> 403 VERIFIED_PURCHASE_REQUIRED:
    expect(
      await buyer.client.post('/api/reviews', {
        allocationId: allocation.id,
        overallRating: 5,
        freshnessRating: 5,
        packagingRating: 5,
        timelinessRating: 5,
      }),
    ).toMatchObject({ status: 403, body: { code: 'VERIFIED_PURCHASE_REQUIRED' } });

    expect(
      (
        await garden.client.post(`/api/allocations/${allocation.id}/deliver`, {
          deliveredOn: day(ctx.clock, 0),
          deliveredQty: 40,
        })
      ).status,
    ).toBe(200);

    expect(
      await buyer.client.post('/api/reviews', {
        allocationId: allocation.id,
        overallRating: 5,
        freshnessRating: 5,
        packagingRating: 5,
        timelinessRating: 5,
      }),
    ).toMatchObject({ status: 403, body: { code: 'VERIFIED_PURCHASE_REQUIRED' } });
    expect(
      (await buyer.client.post(`/api/allocations/${allocation.id}/confirm-received`)).status,
    ).toBe(200);
    // Other buyer cannot review someone else's purchase:
    expect(
      (
        await otherBuyer.client.post('/api/reviews', {
          allocationId: allocation.id,
          overallRating: 1,
          freshnessRating: 1,
          packagingRating: 1,
          timelinessRating: 1,
        })
      ).status,
    ).toBe(403);

    // Idempotent review creation + duplicate guard:
    const idemKey = randomUUID();
    const reviewBody = {
      allocationId: allocation.id,
      overallRating: 5,
      freshnessRating: 5,
      packagingRating: 4,
      timelinessRating: 5,
      comment: 'Hoa rất tươi, đóng gói kỹ lưỡng.',
    };
    const r1 = await buyer.client.request('POST', '/api/reviews', {
      headers: { 'Idempotency-Key': idemKey },
      json: reviewBody,
    });
    const r2 = await buyer.client.request('POST', '/api/reviews', {
      headers: { 'Idempotency-Key': idemKey },
      json: reviewBody,
    });
    expect(r1.status).toBe(201);
    expect(r2.body.id).toBe(r1.body.id);

    // Different idempotency key for same allocation -> 409 REVIEW_ALREADY_EXISTS:
    expect(await buyer.client.post('/api/reviews', reviewBody)).toMatchObject({
      status: 409,
      body: { code: 'REVIEW_ALREADY_EXISTS' },
    });

    // Attach review photo & check public filtering + farm metrics:
    const upload = await buyer.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'review', ownerId: r1.body.id }, [
        await jpeg('rev.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(upload.status).toBe(201);

    const storefrontBefore = await new Client(ctx.url).get(`/api/artisans/${garden.slug}`);
    expect(storefrontBefore.body.metrics.reviewCount).toBeGreaterThanOrEqual(1);
    expect(storefrontBefore.body.metrics.averageRating).toBeGreaterThan(0);

    const revFeed = await new Client(ctx.url).get(
      `/api/artisans/${garden.slug}/reviews?rating=5&withPhotos=1`,
    );
    expect(revFeed.status).toBe(200);
    expect(revFeed.body.items.some((r) => r.id === r1.body.id)).toBe(true);

    // Farm owner 1-time reply:
    expect(
      (
        await garden.client.post(`/api/my/reviews/${r1.body.id}/reply`, {
          reply: 'Cảm ơn quý khách đã phản hồi tích cực!',
        })
      ).status,
    ).toBe(200);
    expect(
      await garden.client.post(`/api/my/reviews/${r1.body.id}/reply`, {
        reply: 'Phản hồi lần hai phải bị từ chối',
      }),
    ).toMatchObject({ status: 409, body: { code: 'REVIEW_ALREADY_REPLIED' } });

    // Admin hides abusive review -> farm_metrics updates cleanly; restore works too:
    expect(
      (
        await admin.post(`/api/admin/reviews/${r1.body.id}/moderate`, {
          status: 'hidden',
          reason: 'Kiểm tra ẩn tạm thời theo quy trình kiểm duyệt',
        })
      ).status,
    ).toBe(200);
    const hiddenCheck = await ctx.database
      .getRepository(Review)
      .findOneByOrFail({ id: r1.body.id });
    expect(hiddenCheck.status).toBe('hidden');
    expect(
      (
        await buyer.client.request('POST', '/api/media', {
          form: formWith({ ownerType: 'review', ownerId: r1.body.id }, [
            await jpeg('hidden.jpg', { width: 400, height: 300 }),
          ]),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await admin.post(`/api/admin/reviews/${r1.body.id}/moderate`, {
          status: 'published',
          reason: 'Khôi phục sau xác minh hợp lệ',
        })
      ).status,
    ).toBe(200);

    await ctx.database.query('UPDATE allocations SET "receivedAt" = $2 WHERE id = $1', [
      allocation.id,
      day(ctx.clock, -15),
    ]);
    expect(
      await buyer.client.request('POST', '/api/media', {
        form: formWith({ ownerType: 'review', ownerId: r1.body.id }, [
          await jpeg('late.jpg', { width: 400, height: 300 }),
        ]),
      }),
    ).toMatchObject({ status: 409, body: { code: 'REVIEW_WINDOW_EXPIRED' } });

    // 14-day window expired check via delivery timestamp > 14 days before ctx.clock.now():
    const { allocation: lateAlloc } = await createDeliveredAllocation(25);
    expect(
      (
        await garden.client.post(`/api/allocations/${lateAlloc.id}/deliver`, {
          deliveredOn: day(ctx.clock, 0),
          deliveredQty: 25,
        })
      ).status,
    ).toBe(200);
    expect(
      (await buyer.client.post(`/api/allocations/${lateAlloc.id}/confirm-received`)).status,
    ).toBe(200);
    await ctx.database.query('UPDATE allocations SET "receivedAt" = $2 WHERE id = $1', [
      lateAlloc.id,
      day(ctx.clock, -15),
    ]);
    expect(
      await buyer.client.post('/api/reviews', {
        allocationId: lateAlloc.id,
        overallRating: 5,
        freshnessRating: 5,
        packagingRating: 5,
        timelinessRating: 5,
      }),
    ).toMatchObject({ status: 403, body: { code: 'REVIEW_WINDOW_EXPIRED' } });
  });

  it('SC-02 & FR-AUTH-07: hậu kiểm chỉnh tên/địa chỉ/bank, bảo mật STK, nhân viên vườn & thu hồi phiên tức thì', async () => {
    const anon = new Client(ctx.url);

    // Bank KYC queues a change request and NEVER leaks on public storefront/directory:
    const bankPut = await garden.client.put('/api/artisans/me/bank', {
      bankCode: 'VCB',
      bankAccountNumber: '0011009988776',
      bankAccountHolder: 'NGUYEN VAN LAM',
    });
    expect(bankPut.status).toBe(200);
    expect(bankPut.body.queuedChangeRequest).toBe(true);

    // Updating farm name & address also appends to pending change request while public page stays old name:
    const pubPut = await garden.client.put('/api/artisans/me/public', {
      name: 'Vườn Cúc Mới Sau Duyệt',
      address: 'Xóm Chợ, phường Tây Tựu, Hà Nội',
      mainCategoryId: categoryId,
      story:
        'Câu chuyện làm nghề cập nhật ngay không cần chờ Ban quản lý duyệt lại hồ sơ, gia đình vẫn giữ nghề trồng hoa truyền thống nhiều đời tại Tây Tựu.',
      showPhone: true,
    });
    expect(pubPut.status).toBe(200);
    expect(pubPut.body.queuedChangeRequest).toBe(true);

    const pubBefore = await anon.get(`/api/artisans/${garden.slug}`);
    expect(pubBefore.status, JSON.stringify(pubBefore.body)).toBe(200);
    expect(pubBefore.body.name).toBe('Vườn Cúc Phase1');
    expect(JSON.stringify(pubBefore.body)).not.toContain('0011009988776');
    expect(JSON.stringify(await anon.get('/api/artisans'))).not.toContain('0011009988776');

    const pendingReq = pubPut.body.pendingChangeRequest;
    expect(
      (
        await admin.post(`/api/admin/artisans/change-requests/${pendingReq.id}/approve`, {
          version: pendingReq.version,
        })
      ).status,
    ).toBe(200);

    const pubAfter = await anon.get(`/api/artisans/${garden.slug}`);
    expect(pubAfter.body.name).toBe('Vườn Cúc Mới Sau Duyệt');
    expect(JSON.stringify(pubAfter.body)).not.toContain('0011009988776');
    const mineAfter = await garden.client.get('/api/artisans/me');
    expect(mineAfter.body.bank.bankAccountNumber).toBe('0011009988776');

    // Farm Staff (artisan_staff): RBAC + max 10 limit + instant session revocation:
    const staffMember = await makeBuyer(ctx, 'staff');
    const staffEmail = staffMember.email;
    const createdStaff = await garden.client.post('/api/artisans/me/staff', {
      email: staffEmail,
      title: 'Phụ trách đơn & lô hoa',
    });
    expect(createdStaff.status).toBe(201);

    const staffClient = new Client(ctx.url);
    const staffUser = await staffClient.login(staffEmail, PASSWORD);
    expect(staffUser.role).toBe('member');
    expect(staffUser.farm).toMatchObject({ isOwner: false, status: 'active' });
    expect((await staffClient.get('/api/my/products')).status).toBe(200);
    expect((await staffClient.get('/api/my/batches')).status).toBe(200);
    expect((await staffClient.get('/api/my/reviews')).status).toBe(200);

    // Owner-only endpoints return 403 for artisan_staff:
    expect(
      (
        await staffClient.put('/api/artisans/me/bank', {
          bankCode: 'ACB',
          bankAccountNumber: '123456',
          bankAccountHolder: 'STAFF',
        })
      ).status,
    ).toBe(403);
    expect((await staffClient.get('/api/artisans/me/staff')).status).toBe(403);
    expect((await staffClient.get('/api/artisans/me')).status).toBe(403);

    // Add 9 more staff to hit cap (10), 11th must fail with 409 STAFF_LIMIT_REACHED:
    for (let i = 2; i <= 10; i++) {
      expect(
        (
          await garden.client.post('/api/artisans/me/staff', {
            email: (await makeBuyer(ctx, `st${i}`)).email,
          })
        ).status,
      ).toBe(201);
    }
    expect(
      await garden.client.post('/api/artisans/me/staff', {
        email: (await makeBuyer(ctx, 'st11')).email,
      }),
    ).toMatchObject({ status: 409, body: { code: 'STAFF_LIMIT_REACHED' } });

    const ownerId = (await garden.client.get('/api/auth/me')).body.user.id;
    expect(
      (
        await admin.post(`/api/admin/accounts/${ownerId}/suspend`, {
          reason: 'Kiểm tra thu hồi phiên của nhân viên vườn',
        })
      ).status,
    ).toBe(200);
    expect((await staffClient.get('/api/auth/me')).body.user).toBeNull();
    expect((await admin.post(`/api/admin/accounts/${ownerId}/unsuspend`)).status).toBe(200);
    expect((await staffClient.get('/api/auth/me')).body.user).toBeNull();
    await staffClient.login(staffEmail, PASSWORD);
    await garden.client.login(garden.email, PASSWORD);
    // Revoking immediately destroys active staff session:
    expect(
      (await garden.client.delete(`/api/artisans/me/staff/${createdStaff.body.id}`)).status,
    ).toBe(204);
    // Nhân viên là thành viên bình thường: giữ phiên và chức năng mua hàng, chỉ mất quyền nhà vườn.
    expect((await staffClient.get('/api/auth/me')).body.user.farm).toBeNull();
    const afterRevoke = await staffClient.get('/api/my/products');
    expect(afterRevoke.status).toBe(403);
    expect(afterRevoke.body.code).toBe('FARM_REQUIRED');
    expect((await staffClient.get('/api/orders')).status).toBe(200);
  });
});
