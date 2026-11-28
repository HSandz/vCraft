import { WidenOrderValuationBigint1795304800000 } from '../../apps/api/dist/database/migrations/1795304800000-widen-order-valuation-bigint.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { In } from 'typeorm';
import {
  Client,
  adminClient,
  boot,
  isolatedTestDatabase,
  makeArtisan,
  makeBuyer,
  openRequest,
  placeBid,
} from './helpers.mjs';
import { Allocation, Order } from '../../apps/api/dist/modules/orders/order.entities.js';
import { ReallocationProposal } from '../../apps/api/dist/modules/orders/reallocation.entity.js';
import { PG_INT32_MAX, PG_INT32_MIN } from '../../apps/api/dist/modules/orders/valuation.js';

describe('Định giá đơn hàng và migration bigint (KT-02, QT-BG-07, QT-PB-18)', () => {
  let ctx;
  let isolated;
  let admin;
  let buyer;
  let A;
  let B;
  let C;
  let categoryId;
  const ownedRequestIds = new Set();

  const openValuationRequest = async (fields) => {
    const request = await openRequest(ctx, buyer, categoryId, fields);
    ownedRequestIds.add(request.id);
    return request;
  };

  const cleanupValuations = async () => {
    if (!ctx?.database?.isInitialized || ownedRequestIds.size === 0) return;
    const requestId = In([...ownedRequestIds]);
    const orderRepo = ctx.database.getRepository(Order);
    const orders = await orderRepo.find({ where: { requestId }, select: { id: true } });
    await ctx.database.getRepository(ReallocationProposal).delete({ requestId });
    if (orders.length > 0) {
      const orderId = In(orders.map((order) => order.id));
      await ctx.database.transaction(async (manager) => {
        // Chỉ dọn chứng từ fixture của bộ định giá trên CSDL kiểm thử để thử hạ schema.
        await manager.query('ALTER TABLE invoices DISABLE TRIGGER invoice_append_only');
        await manager.query('DELETE FROM invoices WHERE "orderId" = ANY($1)', [
          orders.map((order) => order.id),
        ]);
        await manager.query('ALTER TABLE invoices ENABLE TRIGGER invoice_append_only');
        await manager.delete(Allocation, { orderId });
        await manager.delete(Order, { id: orderId });
      });
    }
    ownedRequestIds.clear();
  };

  beforeAll(async () => {
    isolated = await isolatedTestDatabase();
    ctx = await boot({ databaseUrl: isolated.url });
    admin = await adminClient(ctx);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    buyer = await makeBuyer(ctx, 'val');
    A = await makeArtisan(ctx, admin, { name: 'Vườn Định Giá A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn Định Giá B' });
    C = await makeArtisan(ctx, admin, { name: 'Vườn Định Giá C' });
  });

  afterAll(async () => {
    try {
      await cleanupValuations();
    } finally {
      await ctx?.close();
      await isolated?.close();
    }
  });

  it('tái hiện 30.000 bó × 80.000 đồng = 2.400.000.000 đồng qua cả chấp nhận chào giá trực tiếp và phương án', async () => {
    const colTypes = await ctx.database.query(
      `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE (table_name = 'orders' AND column_name = 'totalValue') OR (table_name = 'reallocation_proposals' AND column_name = 'valueDelta')`,
    );
    expect(colTypes).toEqual(
      expect.arrayContaining([
        { table_name: 'orders', column_name: 'totalValue', data_type: 'bigint' },
        { table_name: 'reallocation_proposals', column_name: 'valueDelta', data_type: 'bigint' },
      ]),
    );

    // 1. Chấp nhận chào giá trực tiếp
    const directReq = await openValuationRequest({
      scope: 'targeted',
      targetArtisanSlug: A.slug,
      quantity: 30_000,
      unit: 'bo',
    });
    const bidRes = await placeBid(ctx, A, directReq.id, { quantity: 30_000, unitPrice: 80_000 });
    expect(bidRes.status).toBe(200);
    expect(bidRes.body.myBid.total).toBe(2_400_000_000);

    const reqDetail = (await buyer.client.get(`/api/quotation-requests/${directReq.id}`)).body;
    const directBid = reqDetail.bids[0];
    const directOrderRes = await buyer.client.post(
      `/api/quotation-requests/${directReq.id}/accept-bid`,
      { bidId: directBid.id, bidVersion: directBid.version },
    );
    expect(directOrderRes.status).toBe(200);
    expect(typeof directOrderRes.body.totalValue).toBe('number');
    expect(directOrderRes.body.totalValue).toBe(2_400_000_000);
    expect(directOrderRes.body.allocations[0].total).toBe(2_400_000_000);

    const dbDirect = await ctx.database
      .getRepository(Order)
      .findOneByOrFail({ id: directOrderRes.body.id });
    expect(typeof dbDirect.totalValue).toBe('number');
    expect(dbDirect.totalValue).toBe(2_400_000_000);

    // 2. Chấp nhận phương án nhiều hộ tổng 30.000 bó × 80.000 đồng = 2.400.000.000 đồng
    const planReq = await openValuationRequest({
      scope: 'general',
      quantity: 30_000,
      unit: 'bo',
    });
    expect(
      (await placeBid(ctx, A, planReq.id, { quantity: 20_000, unitPrice: 80_000 })).status,
    ).toBe(200);
    expect(
      (await placeBid(ctx, B, planReq.id, { quantity: 10_000, unitPrice: 80_000 })).status,
    ).toBe(200);
    expect(
      (await buyer.client.post(`/api/quotation-requests/${planReq.id}/request-coordination`))
        .status,
    ).toBe(200);
    const planReqDetail = (await buyer.client.get(`/api/quotation-requests/${planReq.id}`)).body;
    const bidA = planReqDetail.bids.find((b) => b.artisan.slug === A.slug);
    const bidB = planReqDetail.bids.find((b) => b.artisan.slug === B.slug);
    const planRes = await admin.post(`/api/admin/quotation-requests/${planReq.id}/plans`, {
      lines: [
        { bidId: bidA.id, quantity: 20_000 },
        { bidId: bidB.id, quantity: 10_000 },
      ],
    });
    expect(planRes.status).toBe(201);
    expect(planRes.body.totalValue).toBe(2_400_000_000);
    const sentPlan = await admin.post(`/api/admin/plans/${planRes.body.id}/send`, {
      version: planRes.body.version,
    });
    expect(sentPlan.status).toBe(200);

    const planOrderRes = await buyer.client.post(
      `/api/quotation-requests/${planReq.id}/accept-plan`,
      { planId: sentPlan.body.id, planVersion: sentPlan.body.version },
    );
    expect(planOrderRes.status).toBe(200);
    expect(typeof planOrderRes.body.totalValue).toBe('number');
    expect(planOrderRes.body.totalValue).toBe(2_400_000_000);

    const listRes = await buyer.client.get('/api/orders?pageSize=20');
    expect(listRes.status).toBe(200);
    for (const id of [directOrderRes.body.id, planOrderRes.body.id]) {
      const item = listRes.body.items.find((o) => o.id === id);
      expect(typeof item.totalValue).toBe('number');
      expect(item.totalValue).toBe(2_400_000_000);
    }
  });

  it('xử lý quanh ngưỡng 32 bit, chênh lệch dương/âm vượt ngưỡng và tổng đơn vượt ngưỡng sau điều phối lại', async () => {
    // Khởi tạo đơn dưới ngưỡng 32 bit: 30.000 × 70.000 = 2.100.000.000 (< 2.147.483.647)
    // Nhà vườn B chào 90.000 (chênh lệch +20.000/bó), C chào 10.000 (chênh lệch -80.000/bó).
    const req = await openValuationRequest({
      scope: 'general',
      quantity: 30_000,
      unit: 'bo',
    });
    expect((await placeBid(ctx, A, req.id, { quantity: 30_000, unitPrice: 70_000 })).status).toBe(
      200,
    );
    expect((await placeBid(ctx, B, req.id, { quantity: 30_000, unitPrice: 90_000 })).status).toBe(
      200,
    );
    expect((await placeBid(ctx, C, req.id, { quantity: 30_000, unitPrice: 10_000 })).status).toBe(
      200,
    );

    const detail = (await buyer.client.get(`/api/quotation-requests/${req.id}`)).body;
    const bidA = detail.bids.find((b) => b.artisan.slug === A.slug);
    const bidB = detail.bids.find((b) => b.artisan.slug === B.slug);
    const bidC = detail.bids.find((b) => b.artisan.slug === C.slug);

    const accepted = await buyer.client.post(`/api/quotation-requests/${req.id}/accept-bid`, {
      bidId: bidA.id,
      bidVersion: bidA.version,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.totalValue).toBe(2_100_000_000);
    const orderId = accepted.body.id;

    // Chuyển 2.374.183 * 1? Dùng chuyển 30.000 bó sang 90.000 -> chênh lệch +600.000.000, tổng = 2.700.000.000 (> 32 bit).
    // Trước đó thử chênh lệch dương vượt > 2^31-1 không? Chuyển từ C (10.000) sang B (90.000) với 30.000 bó cho delta = +2.400.000.000!
    const sourceA = accepted.body.allocations[0];
    const pUp = await admin.post(`/api/admin/allocations/${sourceA.id}/reallocations`, {
      bidId: bidB.id,
      quantity: 30_000,
      reason: 'Điều phối tăng giá vượt ngưỡng 32 bit.',
    });
    expect(pUp.status).toBe(201);
    expect(pUp.body.valueDelta).toBe(600_000_000);
    expect(pUp.body.buyerRequired).toBe(true);

    expect(
      (
        await B.client.post(`/api/reallocations/${pUp.body.id}/accept`, {
          version: pUp.body.version,
        })
      ).status,
    ).toBe(200);
    const bView1 = (await buyer.client.get(`/api/orders/${orderId}`)).body.reallocations[0];
    const buyerAcc1 = await buyer.client.post(`/api/reallocations/${bView1.id}/accept`, {
      version: bView1.version,
    });
    expect(buyerAcc1.status).toBe(200);
    const orderAfterUp = (await buyer.client.get(`/api/orders/${orderId}`)).body;
    expect(orderAfterUp.totalValue).toBe(2_700_000_000);
    expect(orderAfterUp.totalValue).toBeGreaterThan(PG_INT32_MAX);

    // Chuyển toàn bộ 30.000 bó từ B (90.000) sang C (10.000) -> delta = -2.400.000.000 (< PG_INT32_MIN), tổng về 300.000.000
    const partB = orderAfterUp.allocations.find((a) => a.artisan.slug === B.slug);
    const pDownBig = await admin.post(`/api/admin/allocations/${partB.id}/reallocations`, {
      bidId: bidC.id,
      quantity: 30_000,
      reason: 'Điều phối giảm giá vượt ngưỡng âm 32 bit.',
    });
    expect(pDownBig.status).toBe(201);
    expect(typeof pDownBig.body.valueDelta).toBe('number');
    expect(pDownBig.body.valueDelta).toBe(-2_400_000_000);
    expect(pDownBig.body.valueDelta).toBeLessThan(PG_INT32_MIN);
    expect(pDownBig.body.buyerRequired).toBe(false);

    const cAcc = await C.client.post(`/api/reallocations/${pDownBig.body.id}/accept`, {
      version: pDownBig.body.version,
    });
    expect(cAcc.status).toBe(200);
    const orderAfterDown = (await buyer.client.get(`/api/orders/${orderId}`)).body;
    expect(orderAfterDown.totalValue).toBe(300_000_000);

    // Chuyển từ C (10.000) sang B (90.000) nhưng trước đó B cần chào mới? Không, bidB vẫn còn hiệu lực và B giữ 0 vì đã chuyển hết!
    // Vậy chuyển 30.000 bó từ C (10.000) sang B (90.000) -> delta = +2.400.000.000 (> PG_INT32_MAX)!
    const partC = orderAfterDown.allocations.find((a) => a.artisan.slug === C.slug);
    const pUpBig = await admin.post(`/api/admin/allocations/${partC.id}/reallocations`, {
      bidId: bidB.id,
      quantity: 30_000,
      reason: 'Điều phối tăng giá với chênh lệch dương vượt ngưỡng 32 bit.',
    });
    expect(pUpBig.status).toBe(201);
    expect(typeof pUpBig.body.valueDelta).toBe('number');
    expect(pUpBig.body.valueDelta).toBe(2_400_000_000);
    expect(pUpBig.body.valueDelta).toBeGreaterThan(PG_INT32_MAX);
    expect(pUpBig.body.buyerRequired).toBe(true);

    expect(
      (
        await B.client.post(`/api/reallocations/${pUpBig.body.id}/accept`, {
          version: pUpBig.body.version,
        })
      ).status,
    ).toBe(200);
    const bView2 = (await buyer.client.get(`/api/orders/${orderId}`)).body.reallocations.find(
      (r) => r.id === pUpBig.body.id,
    );
    expect(
      (
        await buyer.client.post(`/api/reallocations/${bView2.id}/accept`, {
          version: bView2.version,
        })
      ).status,
    ).toBe(200);
    const finalOrder = (await buyer.client.get(`/api/orders/${orderId}`)).body;
    expect(finalOrder.totalValue).toBe(2_700_000_000);
    expect(finalOrder.reallocations.find((r) => r.id === pUpBig.body.id).valueDelta).toBe(
      2_400_000_000,
    );
    expect(finalOrder.reallocations.find((r) => r.id === pDownBig.body.id).valueDelta).toBe(
      -2_400_000_000,
    );
  });

  it('migration giữ nguyên dữ liệu cũ và từ chối hoàn tác trước khi đổi schema nếu còn giá trị vượt 32 bit', async () => {
    await cleanupValuations();

    // Tạo đơn cũ hợp lệ trong phạm vi integer 32 bit (2.147.483.647) và đề nghị nhỏ
    const smallReq = await openValuationRequest({
      scope: 'general',
      quantity: 1,
      unit: 'chau',
    });
    expect(
      (await placeBid(ctx, A, smallReq.id, { quantity: 1, unitPrice: 100_000_000 })).status,
    ).toBe(200);
    expect(
      (await placeBid(ctx, B, smallReq.id, { quantity: 1, unitPrice: 90_000_000 })).status,
    ).toBe(200);
    const sDetail = (await buyer.client.get(`/api/quotation-requests/${smallReq.id}`)).body;
    const sBidA = sDetail.bids.find((b) => b.artisan.slug === A.slug);
    const sBidB = sDetail.bids.find((b) => b.artisan.slug === B.slug);
    const sOrder = (
      await buyer.client.post(`/api/quotation-requests/${smallReq.id}/accept-bid`, {
        bidId: sBidA.id,
        bidVersion: sBidA.version,
      })
    ).body;
    const sProp = (
      await admin.post(`/api/admin/allocations/${sOrder.allocations[0].id}/reallocations`, {
        bidId: sBidB.id,
        quantity: 1,
        reason: 'Kiểm tra bảo toàn dữ liệu cũ khi chạy migration.',
      })
    ).body;

    const migration = new WidenOrderValuationBigint1795304800000();
    const alterValuation = (direction) =>
      ctx.database.transaction((manager) => migration[direction](manager.queryRunner));

    // 1. Hoàn tác khi mọi dữ liệu nằm trong 32 bit -> thành công, về integer, chạy lại -> về bigint và giữ nguyên giá trị
    await alterValuation('down');
    const narrowed = await ctx.database.query(
      `SELECT table_name, data_type FROM information_schema.columns WHERE (table_name = 'orders' AND column_name = 'totalValue') OR (table_name = 'reallocation_proposals' AND column_name = 'valueDelta')`,
    );
    expect(narrowed).toEqual(
      expect.arrayContaining([
        { table_name: 'orders', data_type: 'integer' },
        { table_name: 'reallocation_proposals', data_type: 'integer' },
      ]),
    );
    await alterValuation('up');
    const orderAfterMigrate = await ctx.database
      .getRepository(Order)
      .findOneByOrFail({ id: sOrder.id });
    const propAfterMigrate = await ctx.database
      .getRepository(ReallocationProposal)
      .findOneByOrFail({ id: sProp.id });
    expect(orderAfterMigrate.totalValue).toBe(100_000_000);
    expect(propAfterMigrate.valueDelta).toBe(-10_000_000);

    // 2. Có đơn vượt PG_INT32_MAX -> undoLastMigration từ chối trước khi thu hẹp bất kỳ cột nào
    await ctx.database
      .getRepository(Order)
      .update({ id: sOrder.id }, { totalValue: PG_INT32_MAX + 1 });
    try {
      await expect(alterValuation('down')).rejects.toThrow(
        /Không thể hoàn tác thu hẹp cột định giá/,
      );
      const stillBigint = await ctx.database.query(
        `SELECT table_name, data_type FROM information_schema.columns WHERE (table_name = 'orders' AND column_name = 'totalValue') OR (table_name = 'reallocation_proposals' AND column_name = 'valueDelta')`,
      );
      expect(stillBigint).toEqual(
        expect.arrayContaining([
          { table_name: 'orders', data_type: 'bigint' },
          { table_name: 'reallocation_proposals', data_type: 'bigint' },
        ]),
      );
    } finally {
      await ctx.database
        .getRepository(Order)
        .update({ id: sOrder.id }, { totalValue: 100_000_000 });
    }

    // 3. Có valueDelta < PG_INT32_MIN -> undoLastMigration cũng từ chối trước khi thu hẹp bất kỳ cột nào
    await ctx.database
      .getRepository(ReallocationProposal)
      .update({ id: sProp.id }, { valueDelta: PG_INT32_MIN - 1 });
    try {
      await expect(alterValuation('down')).rejects.toThrow(
        /Không thể hoàn tác thu hẹp cột định giá/,
      );
      const stillBigint = await ctx.database.query(
        `SELECT table_name, data_type FROM information_schema.columns WHERE (table_name = 'orders' AND column_name = 'totalValue') OR (table_name = 'reallocation_proposals' AND column_name = 'valueDelta')`,
      );
      expect(stillBigint).toEqual(
        expect.arrayContaining([
          { table_name: 'orders', data_type: 'bigint' },
          { table_name: 'reallocation_proposals', data_type: 'bigint' },
        ]),
      );
    } finally {
      await ctx.database
        .getRepository(ReallocationProposal)
        .update({ id: sProp.id }, { valueDelta: -10_000_000 });
    }
  });
});
