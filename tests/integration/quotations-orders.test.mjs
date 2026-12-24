import { SupplyPlanService } from '../../apps/api/dist/modules/orders/supply-plan.service.js';
import { markHistoricalOrder } from './helpers.mjs';
import { resetRfqLimit } from './helpers.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Client, adminClient, boot, day, makeArtisan, makeBuyer } from './helpers.mjs';
import {
  Order,
  Allocation,
  SupplyPlan,
} from '../../apps/api/dist/modules/orders/order.entities.js';
import {
  Bid,
  QuotationRequest,
} from '../../apps/api/dist/modules/quotations/quotation.entities.js';
import { HistoryService, StatusHistory } from '../../apps/api/dist/common/history.js';
import { Notification } from '../../apps/api/dist/modules/notifications/notification.entity.js';

/** BUY-02, QUO-01/02/03, ORD-01, OVR-02: luồng báo giá, phương án, đơn nhiều hộ và xử lý đồng thời. */
describe('Yêu cầu báo giá, chào giá, phương án và đơn hàng', () => {
  let ctx;
  let admin;
  let x;
  let y;
  let A;
  let B;
  let C;
  let D;
  let categories;
  const cat = (slug) => categories.find((c) => c.slug === slug).id;

  const draftBody = (overrides = {}) => ({
    categoryId: cat('hoa-cuc'),
    title: 'Hoa cúc cho lễ 20/11',
    specification: 'Cúc vàng cắt cành, dài 60–70 cm, nụ vừa hé, bó 20 cành.',
    quantity: 5000,
    unit: 'canh',
    neededOn: day(ctx.clock, 30),
    receiveMethod: 'pickup',
    scope: 'general',
    contactName: 'Khách mua thử',
    contactPhone: '0987654321',
    contactEmail: 'khach@test.example',
    ...overrides,
  });

  const openRequest = async (buyer = x, overrides = {}) => {
    const draft = await buyer.client.post('/api/quotation-requests', draftBody(overrides));
    if (draft.status !== 201) throw new Error(JSON.stringify(draft.body));
    const sent = await buyer.client.post(`/api/quotation-requests/${draft.body.id}/send`);
    if (sent.status !== 200) throw new Error(JSON.stringify(sent.body));
    return sent.body;
  };

  const bidBody = (overrides = {}) => ({
    unitPrice: 3200,
    quantity: 2000,
    deliverableOn: day(ctx.clock, 20),
    validUntil: day(ctx.clock, 25),
    note: 'Giá đã gồm bó',
    ...overrides,
  });
  const bid = async (artisan, requestId, overrides = {}) => {
    const current = await artisan.client.get(`/api/my/invitations/${requestId}`);
    return artisan.client.put(
      `/api/my/invitations/${requestId}/bid`,
      bidBody({ version: current.body.myBid?.version, ...overrides }),
    );
  };

  /** Dựng yêu cầu 5.000 cành với ba chào giá 2.000/2.500/1.500 như ví dụ của SRS. */
  const threeBids = async (buyer = x) => {
    const request = await openRequest(buyer);
    await bid(A, request.id, { unitPrice: 3200, quantity: 2000 });
    await bid(B, request.id, { unitPrice: 3300, quantity: 2500 });
    await bid(C, request.id, { unitPrice: 3500, quantity: 1500 });
    return request;
  };
  const bidIds = async (requestId) => {
    const rows = await ctx.database.getRepository(Bid).findBy({ requestId });
    const byArtisan = Object.fromEntries(rows.map((r) => [r.artisanId, r]));
    return { A: byArtisan[A.profileId], B: byArtisan[B.profileId], C: byArtisan[C.profileId] };
  };
  const detail = async (buyer, id) =>
    (await buyer.client.get(`/api/quotation-requests/${id}`)).body;
  /** Chuyển đồng hồ giả tới thời điểm mới và đăng nhập lại, vì phiên hết hạn sau 24 giờ không hoạt động. */
  const warp = async (target) => {
    ctx.clock.set(target);
    await ctx.sweep();
    for (const who of [x, y, A, B, C, D]) await who.client.login(who.email);
    await admin.login('quantri-test@vbloom.example', 'Admin12345');
  };
  const orderCount = (requestId) => ctx.database.getRepository(Order).countBy({ requestId });

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    categories = (await new Client(ctx.url).get('/api/categories')).body;
    x = await makeBuyer(ctx, 'x');
    y = await makeBuyer(ctx, 'y');
    A = await makeArtisan(ctx, admin, { name: 'Vườn A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn B' });
    C = await makeArtisan(ctx, admin, { name: 'Vườn C' });
    D = await makeArtisan(ctx, admin, { name: 'Vườn D chỉ hoa hồng', category: 'hoa-hong' });
  });
  beforeEach(() => resetRfqLimit(ctx, x, y));

  afterAll(async () => ctx?.close());

  it('lưu nháp thiếu trường, sửa từng phần, xóa giá trị và chỉ kiểm tra đầy đủ lúc gửi', async () => {
    const created = await x.client.post('/api/quotation-requests', { title: 'Nháp đang soạn' });
    expect(created.status).toBe(201);
    const id = created.body.id;
    try {
      expect(created.body.quantity).toBeNull();
      expect(created.body.bidDeadline).toBeNull();
      const refused = await x.client.post(`/api/quotation-requests/${id}/send`);
      expect(refused.status).toBe(422);
      expect(refused.body.fields.quantity).toBeDefined();
      expect((await detail(x, id)).status).toBe('draft');
      expect((await detail(x, id)).invitedCount).toBe(0);
      expect((await x.client.put(`/api/quotation-requests/${id}`, { quantity: -2 })).status).toBe(
        422,
      );
      const updated = await x.client.put(`/api/quotation-requests/${id}`, { quantity: 100 });
      expect(updated.body).toMatchObject({ title: 'Nháp đang soạn', quantity: 100 });
      expect(
        (await x.client.put(`/api/quotation-requests/${id}`, { quantity: null })).body.quantity,
      ).toBeNull();
      expect(
        (await x.client.get('/api/quotation-requests?pageSize=100')).body.items.some(
          (r) => r.id === id,
        ),
      ).toBe(true);
      const copy = await x.client.post(`/api/quotation-requests/${id}/duplicate`);
      expect(copy.status).toBe(201);
      expect(copy.body.quantity).toBeNull();
      await x.client.delete(`/api/quotation-requests/${copy.body.id}`);
      expect(
        (
          await x.client.put(
            `/api/quotation-requests/${id}`,
            draftBody({ receiveMethod: 'delivery' }),
          )
        ).status,
      ).toBe(200);
      expect(
        (await x.client.post(`/api/quotation-requests/${id}/send`)).body.fields.deliveryAddress,
      ).toBeDefined();
      await x.client.put(`/api/quotation-requests/${id}`, { receiveMethod: 'pickup' });
      const sent = await x.client.post(`/api/quotation-requests/${id}/send`);
      expect(sent.status).toBe(200);
      expect(sent.body.status).toBe('sent');
    } finally {
      await x.client.delete(`/api/quotation-requests/${id}`);
    }
  });

  it('bắt buộc phiên bản khi sửa chào giá/phương án; phương án chưa gửi vẫn kín sau khi bị thay', async () => {
    const request = await threeBids();
    const ids = await bidIds(request.id);
    const missing = await A.client.put(
      `/api/my/invitations/${request.id}/bid`,
      bidBody({ unitPrice: 1 }),
    );
    expect(missing.status).toBe(409);
    expect(missing.body.code).toBe('BID_CHANGED');
    expect((await bidIds(request.id)).A.unitPrice).toBe(3200);
    await x.client.post(`/api/quotation-requests/${request.id}/request-coordination`);
    const body = { lines: [{ bidId: ids.A.id, quantity: 2000 }], note: 'Ghi chú nội bộ chưa gửi' };
    const first = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, body);
    const omitted = await admin.put(`/api/admin/plans/${first.body.id}`, body);
    expect(omitted.status).toBe(409);
    const edited = await admin.put(`/api/admin/plans/${first.body.id}`, {
      ...body,
      version: first.body.version,
    });
    expect(edited.status).toBe(200);
    expect(
      (
        await admin.put(`/api/admin/plans/${first.body.id}`, {
          ...body,
          version: first.body.version,
        })
      ).status,
    ).toBe(409);
    const second = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, body);
    expect(second.status).toBe(201);
    expect(
      (await ctx.database.getRepository(SupplyPlan).findOneByOrFail({ id: first.body.id })).status,
    ).toBe('superseded');
    expect((await x.client.get(`/api/quotation-requests/${request.id}/plans`)).body).toEqual([]);
    await expect(
      ctx.app.get(SupplyPlanService).getPlan({ id: x.id, role: 'buyer' }, first.body.id),
    ).rejects.toMatchObject({ status: 403 });
    await admin.post(`/api/admin/plans/${second.body.id}/send`, { version: second.body.version });
    const visible = (await x.client.get(`/api/quotation-requests/${request.id}/plans`)).body;
    expect(visible.map((p) => p.id)).toEqual([second.body.id]);
  });
  it('NT-BUY-02-1/4: yêu cầu chung chỉ tới nhà vườn có sản phẩm cùng phân loại; phân loại chưa ai bán không gửi được', async () => {
    const count = await x.client.get(
      `/api/quotation-requests/suitable-artisans?categoryId=${cat('hoa-cuc')}`,
    );
    expect(count.body.count).toBeGreaterThanOrEqual(3);
    const request = await openRequest();
    expect(request.status).toBe('sent');
    for (const artisan of [A, B, C]) {
      expect((await artisan.client.get(`/api/my/invitations/${request.id}`)).status).toBe(200);
      const list = await artisan.client.get('/api/my/invitations');
      expect(list.body.items.some((i) => i.id === request.id)).toBe(true);
    }
    expect((await D.client.get(`/api/my/invitations/${request.id}`)).status).toBe(403);
    expect(
      (await D.client.get('/api/my/invitations')).body.items.some((i) => i.id === request.id),
    ).toBe(false);

    const empty = await x.client.post(
      '/api/quotation-requests',
      draftBody({ categoryId: cat('loa-ken') }),
    );
    expect(empty.status).toBe(201);
    const refused = await x.client.post(`/api/quotation-requests/${empty.body.id}/send`);
    expect(refused.status).toBe(422);
    expect(refused.body.fields.categoryId).toBeDefined();
    expect((await detail(x, empty.body.id)).status).toBe('draft');
  });

  it('NT-BUY-02-2/3/5: gửi chỉ định; kiểm tra dữ liệu theo trường; nội dung bị khóa sau khi gửi', async () => {
    const targeted = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: A.slug,
      quantity: 300,
      unit: 'bo',
    });
    expect((await A.client.get(`/api/my/invitations/${targeted.id}`)).status).toBe(200);
    expect((await B.client.get(`/api/my/invitations/${targeted.id}`)).status).toBe(403);

    const cases = [
      [{ quantity: 0 }, 'quantity'],
      [{ neededOn: day(ctx.clock, -1) }, 'neededOn'],
      [
        { bidDeadline: new Date(ctx.clock.now().getTime() + 40 * 86_400_000).toISOString() },
        'bidDeadline',
      ],
      [{ contactPhone: '12' }, 'contactPhone'],
    ];
    for (const [overrides, field] of cases) {
      const result = await x.client.post('/api/quotation-requests', draftBody(overrides));
      expect(result.status, field).toBe(422);
      expect(result.body.fields[field], field).toBeDefined();
    }
    const edited = await x.client.put(
      `/api/quotation-requests/${targeted.id}`,
      draftBody({ quantity: 10 }),
    );
    expect(edited.status).toBe(409);
    expect(edited.body.code).toBe('REQUEST_LOCKED');
    expect((await detail(x, targeted.id)).quantity).toBe(300);
    // Gửi chỉ định tới nhà vườn không công khai thì bị từ chối.
    const ghost = await x.client.post(
      '/api/quotation-requests',
      draftBody({ scope: 'targeted', targetArtisanSlug: 'khong-ton-tai' }),
    );
    expect(ghost.body.fields.targetArtisanSlug).toBeDefined();
  });

  it('NT-QUO-01-1/2/3/5: chào giá có thành tiền; sửa vẫn một bản; chào giá kín giữa các nhà vườn; từ chối tham gia', async () => {
    const request = await openRequest();
    const created = await bid(A, request.id, { unitPrice: '3.200', quantity: 2000 });
    expect(created.status).toBe(200);
    expect(created.body.myBid).toMatchObject({
      unitPrice: 3200,
      quantity: 2000,
      total: 6_400_000,
      status: 'submitted',
    });
    expect((await detail(x, request.id)).status).toBe('bidding');
    await bid(B, request.id, { unitPrice: 3333, quantity: 1000 });

    const edited = await bid(A, request.id, {
      unitPrice: 3100,
      quantity: 2100,
      version: created.body.myBid.version,
    });
    expect(edited.body.myBid.version).toBe(created.body.myBid.version + 1);
    const stale = await bid(A, request.id, {
      unitPrice: 3000,
      version: created.body.myBid.version,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('BID_CHANGED');
    expect(
      await ctx.database
        .getRepository(Bid)
        .countBy({ requestId: request.id, artisanId: A.profileId }),
    ).toBe(1);

    const buyerView = await detail(x, request.id);
    expect(buyerView.bids).toHaveLength(2);
    expect(buyerView.bids.find((b) => b.artisan.name === 'Vườn A')).toMatchObject({
      unitPrice: 3100,
      total: 3100 * 2100,
    });
    // Điểm đánh giá để so sánh: chưa có đánh giá thì trống, có thì lấy đúng số đã tổng hợp.
    expect(buyerView.bids.map((b) => b.rating)).toEqual([null, null]);
    await ctx.database.query(
      `INSERT INTO farm_metrics ("artisanId","averageRating","reviewCount") VALUES ($1,4.5,2)
       ON CONFLICT ("artisanId") DO UPDATE SET "averageRating" = 4.5, "reviewCount" = 2`,
      [A.profileId],
    );
    expect(
      (await detail(x, request.id)).bids.find((b) => b.artisan.name === 'Vườn A').rating,
    ).toEqual({ average: 4.5, count: 2 });
    // Nhà vườn A không thấy tên, giá hay số lượng của B, kể cả trong dữ liệu phản hồi.
    const aView = await A.client.get(`/api/my/invitations/${request.id}`);
    const raw = JSON.stringify(aView.body);
    expect(raw).not.toContain('Vườn B');
    expect(raw).not.toContain('3333');
    expect(aView.body.myBid.unitPrice).toBe(3100);
    expect(aView.body.contact.phone).toBe('0987654321');

    const overQuantity = await bid(C, request.id, { quantity: 5001 });
    expect(overQuantity.status).toBe(422);
    expect(overQuantity.body.fields.quantity).toBeDefined();
    expect((await bid(C, request.id, { unitPrice: 0 })).body.fields.unitPrice).toBeDefined();
    expect(
      (await bid(C, request.id, { deliverableOn: day(ctx.clock, -2) })).body.fields.deliverableOn,
    ).toBeDefined();

    const declined = await C.client.post(`/api/my/invitations/${request.id}/decline`, {
      reason: 'Hết hoa',
    });
    expect(declined.status).toBe(200);
    expect((await detail(x, request.id)).declined.map((d) => d.artisan.name)).toEqual(['Vườn C']);
    // Đổi ý vẫn chào giá được khi còn nhận.
    expect((await bid(C, request.id)).status).toBe(200);
    expect((await detail(x, request.id)).declined).toHaveLength(0);

    // Rút chào giá rồi nộp lại.
    expect(
      (await A.client.post(`/api/my/invitations/${request.id}/withdraw`)).body.myBid.status,
    ).toBe('withdrawn');
    expect((await bid(A, request.id)).body.myBid.status).toBe('submitted');
  });

  it('NT-SEC-01-6: khách mua khác không mở được yêu cầu hoặc đơn hàng của người khác', async () => {
    const request = await threeBids();
    expect((await y.client.get(`/api/quotation-requests/${request.id}`)).status).toBe(403);
    expect((await y.client.post(`/api/quotation-requests/${request.id}/cancel`, {})).status).toBe(
      403,
    );
    expect(
      (await y.client.post(`/api/quotation-requests/${request.id}/request-coordination`)).status,
    ).toBe(403);
    const ids = await bidIds(request.id);
    expect(
      (
        await y.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
          bidId: ids.A.id,
          bidVersion: 1,
        })
      ).status,
    ).toBe(403);
    expect((await detail(x, request.id)).status).toBe('bidding');
  });

  it('NT-QUO-02-2: các chuyển tiếp sai đều bị từ chối và trạng thái không đổi', async () => {
    const draft = await x.client.post('/api/quotation-requests', draftBody());
    // Nộp chào giá vào yêu cầu Draft.
    expect((await bid(A, draft.body.id)).status).toBe(403);
    const sent = await openRequest();
    // Chấp nhận khi chưa có chào giá; đóng sớm hoặc nhờ điều phối khi chưa có chào giá.
    const fakeBid = '00000000-0000-4000-8000-000000000000';
    expect(
      (
        await x.client.post(`/api/quotation-requests/${sent.id}/accept-bid`, {
          bidId: fakeBid,
          bidVersion: 1,
        })
      ).status,
    ).toBe(409);
    expect((await x.client.post(`/api/quotation-requests/${sent.id}/close-bidding`)).status).toBe(
      409,
    );
    expect(
      (await x.client.post(`/api/quotation-requests/${sent.id}/request-coordination`)).status,
    ).toBe(409);
    expect((await x.client.post(`/api/quotation-requests/${sent.id}/send`)).status).toBe(409);
    expect((await detail(x, sent.id)).status).toBe('sent');
  });

  it('NT-ORD-01-1…8, NT-OVR-02: đơn 5.000 cành chia cho ba hộ đi trọn từ nhờ điều phối tới Delivered', async () => {
    const request = await threeBids();
    const ids = await bidIds(request.id);
    // Trước khi khách nhờ điều phối, BQL chưa lập được phương án (NT-ORD-01-12).
    const early = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: [{ bidId: ids.A.id, quantity: 2000 }],
    });
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('COORDINATION_NOT_REQUESTED');
    expect(
      (await admin.get('/api/admin/quotation-requests?coordination=1')).body.items.some(
        (i) => i.id === request.id,
      ),
    ).toBe(false);

    // Chấp nhận trực tiếp chào giá chưa đủ số lượng bị từ chối.
    const notEnough = await x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: ids.A.id,
      bidVersion: ids.A.version,
    });
    expect(notEnough.status).toBe(409);
    expect(notEnough.body.code).toBe('BID_NOT_ENOUGH');

    expect(
      (await x.client.post(`/api/quotation-requests/${request.id}/request-coordination`)).status,
    ).toBe(200);
    expect(
      (await admin.get('/api/admin/quotation-requests?coordination=1')).body.items.some(
        (i) => i.id === request.id,
      ),
    ).toBe(true);
    // Sau khi nhờ điều phối, nhà vườn không nộp hay sửa chào giá được nữa.
    const closed = await bid(A, request.id, { unitPrice: 1 });
    expect(closed.status).toBe(409);
    expect(closed.body.code).toBe('BIDDING_CLOSED');
    expect(
      (await x.client.post(`/api/quotation-requests/${request.id}/request-coordination`)).status,
    ).toBe(409);

    const suggestion = await admin.get(
      `/api/admin/quotation-requests/${request.id}/plan-suggestion`,
    );
    expect(suggestion.body.lines.map((l) => l.quantity)).toEqual([2000, 2500, 500]);

    // Phân quyền: khách mua và nhà vườn không lập được phương án.
    for (const who of [x.client, A.client]) {
      expect(
        (await who.post(`/api/admin/quotation-requests/${request.id}/plans`, { lines: [] })).status,
      ).toBe(403);
    }
    // Số lượng vượt chào giá, tổng vượt yêu cầu: bị từ chối ở đúng dòng.
    const tooMuch = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: [
        { bidId: ids.A.id, quantity: 2200 },
        { bidId: ids.B.id, quantity: 2500 },
      ],
    });
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.fields['lines.0.quantity']).toBeDefined();
    const overTotal = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: [
        { bidId: ids.A.id, quantity: 2000 },
        { bidId: ids.B.id, quantity: 2500 },
        { bidId: ids.C.id, quantity: 1500 },
      ],
    });
    expect(overTotal.status).toBe(422);
    expect(overTotal.body.fields.lines[0]).toMatch(/vượt/);

    const plan = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: [
        { bidId: ids.A.id, quantity: 2000 },
        { bidId: ids.B.id, quantity: 2500 },
        { bidId: ids.C.id, quantity: 500 },
      ],
    });
    expect(plan.status).toBe(201);
    expect(plan.body).toMatchObject({ status: 'draft', totalQuantity: 5000, partial: false });
    // Khách mua chưa thấy bản nháp.
    expect((await x.client.get(`/api/quotation-requests/${request.id}/plans`)).body).toHaveLength(
      0,
    );
    const sentPlan = await admin.post(`/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    expect(sentPlan.status).toBe(200);
    expect(sentPlan.body.totalValue).toBe(2000 * 3200 + 2500 * 3300 + 500 * 3500);
    const seen = (await x.client.get(`/api/quotation-requests/${request.id}/plans`)).body;
    expect(seen).toHaveLength(1);
    expect(seen[0].lines).toHaveLength(3);

    const accepted = await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
      planId: sentPlan.body.id,
      planVersion: sentPlan.body.version,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('awaiting_deposit');
    await markHistoricalOrder(ctx, accepted.body.id);
    expect(accepted.body.allocations).toHaveLength(3);
    expect(accepted.body.totalValue).toBe(sentPlan.body.totalValue);
    const quantities = accepted.body.allocations.map((a) => a.quantity).sort((p, q) => p - q);
    expect(quantities).toEqual([500, 2000, 2500]);
    const bidsAfter = await ctx.database.getRepository(Bid).findBy({ requestId: request.id });
    expect(bidsAfter.every((b) => b.status === 'chosen')).toBe(true);

    // Nhà vườn A chỉ thấy phần của mình, không thấy giá hay số lượng của B và C (NT-ORD-01-7).
    const aOrder = await A.client.get(`/api/orders/${accepted.body.id}`);
    expect(aOrder.status).toBe(200);
    expect(aOrder.body.allocations).toHaveLength(1);
    const rawA = JSON.stringify(aOrder.body);
    expect(rawA).not.toContain('Vườn B');
    expect(rawA).not.toContain('"unitPrice":3300');
    expect(aOrder.body.totalValue).toBeUndefined();
    const aList = await A.client.get('/api/orders?as=farm&pageSize=100');
    const listed = aList.body.items.find((o) => o.id === accepted.body.id);
    expect(listed).toMatchObject({ quantity: 2000, partsTotal: 1, partsDelivered: 0 });
    expect(listed.totalValue).toBeUndefined();
    // Tên người mua chỉ có trong danh sách của BQL, không có (kể cả null) với nhà vườn và khách mua.
    expect(JSON.stringify(aList.body)).not.toContain('buyerName');
    const buyerList = await x.client.get('/api/orders?pageSize=100');
    expect(JSON.stringify(buyerList.body)).not.toContain('buyerName');
    const adminList = await admin.get('/api/orders?pageSize=100');
    const adminRow = adminList.body.items.find((o) => o.id === accepted.body.id);
    expect(adminRow.buyerName).toBeTypeOf('string');
    expect(adminRow.buyerName.length).toBeGreaterThan(0);
    expect(
      (await x.client.get('/api/orders?pageSize=100')).body.items.find(
        (o) => o.id === accepted.body.id,
      ).totalValue,
    ).toBe(sentPlan.body.totalValue);
    const aAllocation = aOrder.body.allocations[0];
    const bAllocation = (await B.client.get(`/api/orders/${accepted.body.id}`)).body.allocations[0];
    expect((await A.client.post(`/api/allocations/${bAllocation.id}/start`)).status).toBe(403);
    expect((await D.client.get(`/api/orders/${accepted.body.id}`)).status).toBe(403);

    // Giao khi còn Chờ bắt đầu bị từ chối (NT-ORD-01-8).
    const today = day(ctx.clock, 0);
    const early2 = await A.client.post(`/api/allocations/${aAllocation.id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 2000,
    });
    expect(early2.status).toBe(409);
    const started = await A.client.post(`/api/allocations/${aAllocation.id}/start`);
    expect(started.status).toBe(200);
    expect(await detailStatus(request.id)).toBe('in_production');
    expect((await detail(x, request.id)).status).toBe('in_production');
    const bOrder = (await B.client.get(`/api/orders/${accepted.body.id}`)).body;
    expect(bOrder.allocations[0].status).toBe('pending');

    // Giao quá số lượng, số lượng 0, ngày tương lai, giao thiếu không lý do: bị từ chối theo trường.
    const tooMany = await A.client.post(`/api/allocations/${aAllocation.id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 2001,
    });
    expect(tooMany.body.fields.deliveredQty).toBeDefined();
    expect(
      (
        await A.client.post(`/api/allocations/${aAllocation.id}/deliver`, {
          deliveredOn: today,
          deliveredQty: 0,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await A.client.post(`/api/allocations/${aAllocation.id}/deliver`, {
          deliveredOn: day(ctx.clock, 3),
          deliveredQty: 2000,
        })
      ).body.fields.deliveredOn,
    ).toBeDefined();
    expect(
      (
        await A.client.post(`/api/allocations/${aAllocation.id}/deliver`, {
          deliveredOn: today,
          deliveredQty: 1900,
        })
      ).body.fields.shortfallReason,
    ).toBeDefined();

    expect(
      (
        await A.client.post(`/api/allocations/${aAllocation.id}/deliver`, {
          deliveredOn: today,
          deliveredQty: 2000,
        })
      ).status,
    ).toBe(200);
    const partial = (await x.client.get(`/api/orders/${accepted.body.id}`)).body;
    expect(partial.status).toBe('in_production');
    expect(`${partial.partsDelivered}/${partial.partsTotal}`).toBe('1/3');
    // Phần đã giao không ghi lại lần hai.
    expect(
      (
        await A.client.post(`/api/allocations/${aAllocation.id}/deliver`, {
          deliveredOn: today,
          deliveredQty: 2000,
        })
      ).status,
    ).toBe(409);

    for (const artisan of [B, C]) {
      const mine = (await artisan.client.get(`/api/orders/${accepted.body.id}`)).body
        .allocations[0];
      expect((await artisan.client.post(`/api/allocations/${mine.id}/start`)).status).toBe(200);
      expect(
        (
          await artisan.client.put(`/api/allocations/${mine.id}/batches`, {
            batchIds: [artisan.batch.id],
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await artisan.client.post(`/api/allocations/${mine.id}/progress`, {
            note: 'Đang thu hoạch',
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await artisan.client.post(`/api/allocations/${mine.id}/deliver`, {
            deliveredOn: today,
            deliveredQty: mine.quantity,
          })
        ).status,
      ).toBe(200);
    }
    const final = (await x.client.get(`/api/orders/${accepted.body.id}`)).body;
    expect(final.status).toBe('delivered');
    expect(final.partsDelivered).toBe(3);
    expect(final.deliveredQty).toBe(5000);
    // Khách mua thấy lô hoa dùng để giao và liên hệ của từng nhà vườn (QĐ-24); nhà vườn khác không liên kết lô của người khác.
    expect(final.allocations.every((a) => a.contact?.phone)).toBe(true);
    const linked = final.allocations.filter((a) => a.batches.length > 0);
    expect(linked.length).toBe(2);
    expect(
      (await A.client.put(`/api/allocations/${aAllocation.id}/batches`, { batchIds: [B.batch.id] }))
        .status,
    ).toBe(409);
    // Bất biến số lượng (QT-DT-06).
    const rows = await ctx.database.getRepository(Allocation).findBy({ orderId: accepted.body.id });
    expect(rows.reduce((s, r) => s + r.quantity, 0)).toBe(5000);
    expect(rows.every((r) => r.deliveredQty <= r.quantity)).toBe(true);
    // Sau Delivered, hủy đơn bị từ chối.
    expect(
      (await admin.post(`/api/admin/orders/${accepted.body.id}/cancel`, { reason: 'Hủy muộn' }))
        .status,
    ).toBe(409);

    async function detailStatus(id) {
      return (await ctx.database.getRepository(QuotationRequest).findOneByOrFail({ id })).status;
    }
  });

  it('NT-ORD-01-9/10, QT-PB-06: phương án một phần cần khách xác nhận riêng; từ chối kèm lý do; phương án cũ không chấp nhận được', async () => {
    const request = await threeBids();
    const ids = await bidIds(request.id);
    await x.client.post(`/api/quotation-requests/${request.id}/request-coordination`);
    const body = (lines, note) => ({ lines, note });
    const noNote = await admin.post(
      `/api/admin/quotation-requests/${request.id}/plans`,
      body([
        { bidId: ids.A.id, quantity: 2000 },
        { bidId: ids.B.id, quantity: 2000 },
      ]),
    );
    expect(noNote.status).toBe(201);
    expect(noNote.body).toMatchObject({ partial: true, shortfall: 1000 });
    const missingNote = await admin.post(`/api/admin/plans/${noNote.body.id}/send`, {
      version: noNote.body.version,
    });
    expect(missingNote.status).toBe(422);
    expect(missingNote.body.fields.note).toBeDefined();
    const withNote = await admin.put(`/api/admin/plans/${noNote.body.id}`, {
      ...body(
        [
          { bidId: ids.A.id, quantity: 2000 },
          { bidId: ids.B.id, quantity: 2000 },
        ],
        'Thiếu 1.000 vì hộ C giao muộn.',
      ),
      version: noNote.body.version,
    });
    expect(withNote.status).toBe(200);
    const first = await admin.post(`/api/admin/plans/${noNote.body.id}/send`, {
      version: withNote.body.version,
    });
    expect(first.status).toBe(200);

    // Khách mua từ chối kèm lý do; BQL thấy lý do.
    const rejected = await x.client.post(`/api/plans/${noNote.body.id}/reject`, {
      version: first.body.version,
      reason: 'Cần đủ 5.000 cành',
    });
    expect(rejected.status).toBe(200);
    expect(
      (await admin.get(`/api/quotation-requests/${request.id}/plans`)).body[0].rejectReason,
    ).toBe('Cần đủ 5.000 cành');
    expect((await detail(x, request.id)).status).toBe('bidding');
    // Phương án bị từ chối không chấp nhận được nữa.
    const reuse = await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
      planId: noNote.body.id,
      planVersion: rejected.body.version,
    });
    expect(reuse.status).toBe(409);

    // BQL lập phương án mới (partial 4.000); gửi bản mới thay bản cũ.
    const second = await admin.post(
      `/api/admin/quotation-requests/${request.id}/plans`,
      body(
        [
          { bidId: ids.A.id, quantity: 2000 },
          { bidId: ids.B.id, quantity: 2000 },
        ],
        'Cung ứng một phần 4.000',
      ),
    );
    const secondSent = await admin.post(`/api/admin/plans/${second.body.id}/send`, {
      version: second.body.version,
    });
    const third = await admin.post(
      `/api/admin/quotation-requests/${request.id}/plans`,
      body(
        [
          { bidId: ids.A.id, quantity: 2000 },
          { bidId: ids.B.id, quantity: 1500 },
          { bidId: ids.C.id, quantity: 1000 },
        ],
        'Bản thay thế',
      ),
    );
    const thirdSent = await admin.post(`/api/admin/plans/${third.body.id}/send`, {
      version: third.body.version,
    });
    // TC-09: khách không bao giờ chấp nhận nhầm phương án đã bị thay.
    const stale = await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
      planId: second.body.id,
      planVersion: secondSent.body.version,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('PLAN_CHANGED');
    // Phương án một phần: phải xác nhận riêng.
    const noConfirm = await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
      planId: third.body.id,
      planVersion: thirdSent.body.version,
    });
    expect(noConfirm.status).toBe(422);
    expect(noConfirm.body.fields.confirmPartial).toBeDefined();
    const ok = await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
      planId: third.body.id,
      planVersion: thirdSent.body.version,
      confirmPartial: true,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.orderQuantity).toBe(4500);
    expect(ok.body.missingQty).toBe(0);
    expect(ok.body.requestQuantity).toBe(5000);
  });

  it('QT-PB-20, CT-09: BQL hủy riêng một phần; hủy phần cuối bị từ chối; đơn vẫn Delivered khi các phần còn lại giao xong', async () => {
    const request = await threeBids();
    const ids = await bidIds(request.id);
    await x.client.post(`/api/quotation-requests/${request.id}/request-coordination`);
    const plan = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: [
        { bidId: ids.A.id, quantity: 2000 },
        { bidId: ids.B.id, quantity: 2500 },
        { bidId: ids.C.id, quantity: 500 },
      ],
    });
    const sent = await admin.post(`/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    const order = (
      await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
        planId: sent.body.id,
        planVersion: sent.body.version,
      })
    ).body;
    await markHistoricalOrder(ctx, order.id);
    const mine = async (artisan) =>
      (await artisan.client.get(`/api/orders/${order.id}`)).body.allocations[0];
    const today = day(ctx.clock, 0);
    const a = await mine(A);
    const b = await mine(B);
    const c = await mine(C);
    await A.client.post(`/api/allocations/${a.id}/start`);
    await A.client.post(`/api/allocations/${a.id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 2000,
    });
    // Có phần đã giao thì không hủy cả đơn được.
    expect(
      (await admin.post(`/api/admin/orders/${order.id}/cancel`, { reason: 'Muốn hủy' })).status,
    ).toBe(409);
    expect(
      (await x.client.post(`/api/admin/allocations/${b.id}/cancel`, { reason: 'x' })).status,
    ).toBe(403);
    expect((await admin.post(`/api/admin/allocations/${b.id}/cancel`, {})).status).toBe(422);
    const cancelled = await admin.post(`/api/admin/allocations/${b.id}/cancel`, {
      reason: 'Hộ B không thể thực hiện',
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('in_production');
    await C.client.post(`/api/allocations/${c.id}/start`);
    await C.client.post(`/api/allocations/${c.id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 500,
    });
    const final = (await x.client.get(`/api/orders/${order.id}`)).body;
    expect(final.status).toBe('delivered');
    expect(final.missingQty).toBe(2500);
    expect(final.cancelledParts).toBe(1);
    expect(final.orderQuantity).toBe(5000);
  });

  it('QT-PB-20: không hủy riêng được phần cuối cùng chưa bị hủy của đơn', async () => {
    const request = await threeBids();
    const ids = await bidIds(request.id);
    await x.client.post(`/api/quotation-requests/${request.id}/request-coordination`);
    const plan = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: [
        { bidId: ids.A.id, quantity: 2000 },
        { bidId: ids.B.id, quantity: 2500 },
        { bidId: ids.C.id, quantity: 500 },
      ],
    });
    const sent = await admin.post(`/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    const order = (
      await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
        planId: sent.body.id,
        planVersion: sent.body.version,
      })
    ).body;
    await markHistoricalOrder(ctx, order.id);
    const [a, b, c] = await Promise.all(
      [A, B, C].map(
        async (who) => (await who.client.get(`/api/orders/${order.id}`)).body.allocations[0],
      ),
    );
    expect(
      (await admin.post(`/api/admin/allocations/${b.id}/cancel`, { reason: 'B không làm được' }))
        .status,
    ).toBe(200);
    expect(
      (await admin.post(`/api/admin/allocations/${c.id}/cancel`, { reason: 'C không làm được' }))
        .status,
    ).toBe(200);
    // Chưa phần nào từng bắt đầu nên đơn vẫn ở Buyer Accepted (trạng thái tổng hợp từ các phần chưa hủy).
    expect((await x.client.get(`/api/orders/${order.id}`)).body.status).toBe('accepted');
    const last = await admin.post(`/api/admin/allocations/${a.id}/cancel`, { reason: 'Hủy nốt' });
    expect(last.status).toBe(409);
    expect(last.body.code).toBe('LAST_ALLOCATION');
    await A.client.post(`/api/allocations/${a.id}/start`);
    await A.client.post(`/api/allocations/${a.id}/deliver`, {
      deliveredOn: day(ctx.clock, 0),
      deliveredQty: 2000,
    });
    const done = (await x.client.get(`/api/orders/${order.id}`)).body;
    expect(done.status).toBe('delivered');
    expect(done.missingQty).toBe(3000);
  });

  it('CT-09: BQL hủy đơn khi chưa phần nào giao; yêu cầu Đã hủy và nhà vườn nhận thông báo', async () => {
    const request = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: A.slug,
      quantity: 1000,
    });
    await bid(A, request.id, { quantity: 1000 });
    const ids = await bidIds(request.id);
    const order = (
      await x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: ids.A.id,
        bidVersion: ids.A.version,
      })
    ).body;
    expect(order.allocations).toHaveLength(1);
    expect(order.allocations[0].quantity).toBe(1000);
    // Khách mua không tự hủy đơn đã chấp nhận.
    const buyerCancel = await x.client.post(`/api/quotation-requests/${request.id}/cancel`, {});
    expect(buyerCancel.status).toBe(409);
    expect(
      (await admin.post(`/api/quotation-requests/${request.id}/cancel`, { reason: 'x' })).status,
    ).toBe(403);
    const cancelled = await admin.post(`/api/admin/orders/${order.id}/cancel`, {
      reason: 'Khách đổi ý, BQL xử lý',
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
    expect(cancelled.body.allocations[0].status).toBe('cancelled');
    const notes = (await A.client.get('/api/notifications')).body.items;
    expect(notes.some((n) => n.type === 'request.cancelled')).toBe(true);
  });

  it('TC-01, TC-03 (NT-QUO-03-1): hai lệnh chấp nhận đồng thời chỉ tạo đúng một đơn hàng', async () => {
    const request = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: A.slug,
      quantity: 800,
    });
    await bid(A, request.id, { quantity: 800 });
    const ids = await bidIds(request.id);
    const second = new Client(ctx.url);
    second.cookie = x.client.cookie;
    const results = await Promise.all([
      x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: ids.A.id,
        bidVersion: ids.A.version,
      }),
      second.post(`/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: ids.A.id,
        bidVersion: ids.A.version,
      }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409).body.code).toBe('ALREADY_ACCEPTED');
    expect(results.find((r) => r.status === 409).body.current.orderId).toBe(
      results.find((r) => r.status === 200).body.id,
    );
    expect(await orderCount(request.id)).toBe(1);
    const rows = await ctx.database
      .getRepository(Allocation)
      .findBy({ orderId: results.find((r) => r.status === 200).body.id });
    expect(rows).toHaveLength(1);
    expect(rows[0].quantity).toBe(800);

    // TC-03: chấp nhận trực tiếp một chào giá đồng thời với chấp nhận phương án của BQL.
    const general = await openRequest(x, { quantity: 2000 });
    await bid(A, general.id, { quantity: 2000 });
    await bid(B, general.id, { quantity: 2000, unitPrice: 3400 });
    await x.client.post(`/api/quotation-requests/${general.id}/request-coordination`);
    const ids2 = await bidIds(general.id);
    const plan = await admin.post(`/api/admin/quotation-requests/${general.id}/plans`, {
      lines: [{ bidId: ids2.B.id, quantity: 2000 }],
    });
    const planSent = await admin.post(`/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    const race = await Promise.all([
      x.client.post(`/api/quotation-requests/${general.id}/accept-bid`, {
        bidId: ids2.A.id,
        bidVersion: ids2.A.version,
      }),
      second.post(`/api/quotation-requests/${general.id}/accept-plan`, {
        planId: planSent.body.id,
        planVersion: planSent.body.version,
      }),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await orderCount(general.id)).toBe(1);
    const winner = race.find((r) => r.status === 200).body;
    const chosenBids = await ctx.database
      .getRepository(Bid)
      .findBy({ requestId: general.id, status: 'chosen' });
    expect(chosenBids).toHaveLength(1);
    const allocation = (
      await ctx.database.getRepository(Allocation).findBy({ orderId: winner.id })
    )[0];
    expect(allocation.bidId).toBe(chosenBids[0].id);
    expect(allocation.unitPrice).toBe(chosenBids[0].unitPrice);
  });

  it('TC-02 (NT-QUO-03-2): chấp nhận cùng lúc nhà vườn sửa hoặc rút chào giá, đơn không bao giờ mang giá khác chào giá được chọn', async () => {
    for (const action of ['edit', 'withdraw']) {
      const request = await openRequest(x, {
        scope: 'targeted',
        targetArtisanSlug: B.slug,
        quantity: 500,
      });
      const created = await bid(B, request.id, { quantity: 500, unitPrice: 3000 });
      const version = created.body.myBid.version;
      const bidRow = (await bidIds(request.id)).B;
      const [accept, change] = await Promise.all([
        x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
          bidId: bidRow.id,
          bidVersion: version,
        }),
        action === 'edit'
          ? bid(B, request.id, { quantity: 500, unitPrice: 2500, version })
          : B.client.post(`/api/my/invitations/${request.id}/withdraw`),
      ]);
      expect([accept.status, change.status].filter((s) => s === 200).length).toBeGreaterThanOrEqual(
        1,
      );
      const orders = await orderCount(request.id);
      const finalBid = await ctx.database.getRepository(Bid).findOneByOrFail({ id: bidRow.id });
      if (accept.status === 200) {
        // Chấp nhận thắng: sửa hoặc rút bị từ chối vì yêu cầu đã chốt.
        expect(change.status).toBe(409);
        expect(orders).toBe(1);
        expect(accept.body.allocations[0].unitPrice).toBe(3000);
        expect(finalBid.unitPrice).toBe(3000);
        expect(finalBid.status).toBe('chosen');
      } else {
        // Sửa hoặc rút thắng: chấp nhận bị từ chối xung đột, không có đơn.
        expect(accept.status).toBe(409);
        expect(accept.body.code).toBe('BID_CHANGED');
        expect(orders).toBe(0);
      }
    }
  });

  it('TC-04: chấp nhận cùng lúc với hủy yêu cầu, đúng một thao tác thành công và trạng thái nhất quán', async () => {
    const request = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: C.slug,
      quantity: 400,
    });
    await bid(C, request.id, { quantity: 400 });
    const row = (await bidIds(request.id)).C;
    const [accept, cancel] = await Promise.all([
      x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: row.id,
        bidVersion: row.version,
      }),
      x.client.post(`/api/quotation-requests/${request.id}/cancel`, {}),
    ]);
    expect([accept.status, cancel.status].sort()).toEqual([200, 409]);
    const state = await ctx.database
      .getRepository(QuotationRequest)
      .findOneByOrFail({ id: request.id });
    if (accept.status === 200) {
      expect(state.status).toBe('accepted');
      expect(await orderCount(request.id)).toBe(1);
    } else {
      expect(state.status).toBe('cancelled');
      expect(await orderCount(request.id)).toBe(0);
    }
  });

  it('TC-05, TC-06 (NT-QUO-03-3): hai nhà vườn nộp cùng lúc đều được ghi; gửi lặp chỉ còn một chào giá; Bidding đúng một lần', async () => {
    const request = await openRequest(x, { quantity: 900 });
    const results = await Promise.all([
      bid(A, request.id, { quantity: 900 }),
      bid(B, request.id, { quantity: 900 }),
      bid(C, request.id, { quantity: 900 }),
      bid(C, request.id, { quantity: 900 }),
      bid(C, request.id, { quantity: 900 }),
    ]);
    expect(results.every((r) => [200, 409].includes(r.status))).toBe(true);
    expect(results.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(3);
    for (const result of results.filter((r) => r.status === 409))
      expect(result.body.code).toBe('BID_CHANGED');
    const rows = await ctx.database.getRepository(Bid).findBy({ requestId: request.id });
    expect(rows).toHaveLength(3);
    const history = await ctx.database
      .getRepository(StatusHistory)
      .findBy({ entityType: 'request', entityId: request.id });
    expect(history.filter((h) => h.fromStatus === 'sent' && h.toStatus === 'bidding')).toHaveLength(
      1,
    );
    expect((await detail(x, request.id)).status).toBe('bidding');
  });

  it('TC-10 (NT-QUO-03-5): ghi nhận giao hai lần đồng thời chỉ một lần có hiệu lực; đơn sang Delivered đúng một lần', async () => {
    const request = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: A.slug,
      quantity: 200,
    });
    await bid(A, request.id, { quantity: 200 });
    const row = (await bidIds(request.id)).A;
    const order = (
      await x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: row.id,
        bidVersion: row.version,
      })
    ).body;
    await markHistoricalOrder(ctx, order.id);
    const allocation = order.allocations[0];
    await A.client.post(`/api/allocations/${allocation.id}/start`);
    const today = day(ctx.clock, 0);
    const results = await Promise.all([
      A.client.post(`/api/allocations/${allocation.id}/deliver`, {
        deliveredOn: today,
        deliveredQty: 200,
      }),
      A.client.post(`/api/allocations/${allocation.id}/deliver`, {
        deliveredOn: today,
        deliveredQty: 200,
      }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const history = await ctx.database
      .getRepository(StatusHistory)
      .findBy({ entityType: 'request', entityId: request.id });
    expect(history.filter((h) => h.toStatus === 'delivered')).toHaveLength(1);
    expect(
      (await ctx.database.getRepository(Allocation).findOneByOrFail({ id: allocation.id }))
        .deliveredQty,
    ).toBe(200);
  });

  it('NT-QUO-03-4: lỗi giữa chừng khi chấp nhận không để lại đơn dở dang, yêu cầu vẫn ở Artisans Bidding', async () => {
    const request = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: B.slug,
      quantity: 300,
    });
    await bid(B, request.id, { quantity: 300 });
    const row = (await bidIds(request.id)).B;
    const history = ctx.app.get(HistoryService);
    const original = history.record.bind(history);
    // Mô phỏng lỗi ở bước cuối của giao dịch: sau khi đã tạo đơn, phần phân bổ và đổi trạng thái chào giá.
    history.record = async (manager, entry) => {
      if (entry.entityType === 'request' && entry.to === 'accepted')
        throw new Error('lỗi mô phỏng');
      return original(manager, entry);
    };
    try {
      const failed = await x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: row.id,
        bidVersion: row.version,
      });
      expect(failed.status).toBe(500);
    } finally {
      history.record = original;
    }
    expect(
      (await ctx.database.getRepository(QuotationRequest).findOneByOrFail({ id: request.id }))
        .status,
    ).toBe('bidding');
    expect(await orderCount(request.id)).toBe(0);
    expect((await ctx.database.getRepository(Bid).findOneByOrFail({ id: row.id })).status).toBe(
      'submitted',
    );
    // Sau khi hết lỗi, chấp nhận lại thành công.
    const ok = await x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: row.id,
      bidVersion: row.version,
    });
    expect(ok.status).toBe(200);
  });

  it('NT-QUO-02-3, QT-BG-14/15: hết hạn không chào giá → Không thành mà không ai thao tác; bị hủy thì nhà vườn không chào được nữa', async () => {
    const lonely = await openRequest(x, { quantity: 100 });
    const targeted = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: B.slug,
      quantity: 100,
    });
    const withBid = await openRequest(x, { quantity: 100 });
    await bid(A, withBid.id, { quantity: 100 });
    const toCancel = await openRequest(x, { quantity: 100 });
    // Nhà vườn được chỉ định từ chối: Không thành ngay, không chờ hết hạn.
    expect(
      (
        await B.client.post(`/api/my/invitations/${targeted.id}/decline`, {
          reason: 'Không đủ hoa',
        })
      ).status,
    ).toBe(200);
    expect((await detail(x, targeted.id)).status).toBe('unfulfilled');
    const cancelled = await x.client.post(`/api/quotation-requests/${toCancel.id}/cancel`, {
      reason: 'Đổi kế hoạch',
    });
    expect(cancelled.body.status).toBe('cancelled');
    const blocked = await bid(A, toCancel.id, { quantity: 100 });
    expect(blocked.status).toBe(409);

    // TC-07: sát hạn. Nhận nếu máy chủ nhận đúng hạn, từ chối sau đó.
    const deadline = new Date(lonely.bidDeadline);
    await warp(deadline);
    const onTime = await bid(B, lonely.id, { quantity: 100, validUntil: day(ctx.clock, 25) });
    expect(onTime.status).toBe(200);
    await warp(new Date(deadline.getTime() + 1));
    const late = await bid(C, lonely.id, { quantity: 100 });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('BIDDING_CLOSED');
    // Sau hạn nhận: không nộp, sửa, rút được.
    expect((await bid(B, lonely.id, { quantity: 50 })).status).toBe(409);
    expect((await B.client.post(`/api/my/invitations/${lonely.id}/withdraw`)).status).toBe(409);

    // Tiến thời gian tới khi chào giá hết hiệu lực (ngày hết hiệu lực 25 ngày sau).
    await warp(new Date(ctx.clock.now().getTime() + 40 * 86_400_000));
    const views = await x.client.get('/api/quotation-requests?pageSize=100');
    const byId = Object.fromEntries(views.body.items.map((i) => [i.id, i.status]));
    expect(byId[withBid.id]).toBe('unfulfilled');
    expect(byId[lonely.id]).toBe('unfulfilled');
    expect(byId[toCancel.id]).toBe('cancelled');
    const expired = await ctx.database.getRepository(Bid).findBy({ requestId: lonely.id });
    expect(expired.every((b) => b.status === 'expired')).toBe(true);
    // Khách có thể sao chép yêu cầu không thành thành bản nháp mới.
    const copy = await x.client.post(`/api/quotation-requests/${lonely.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect(copy.body.status).toBe('draft');
    expect(copy.body.neededOn > day(ctx.clock, 0)).toBe(true);
  });

  it('QT-PB-14: phần phân bổ quá ngày giao cam kết mà chưa giao mang nhãn Trễ hạn; BQL lọc được đơn trễ', async () => {
    const request = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: A.slug,
      quantity: 100,
    });
    await bid(A, request.id, {
      quantity: 100,
      deliverableOn: day(ctx.clock, 5),
      validUntil: day(ctx.clock, 6),
    });
    const row = (await bidIds(request.id)).A;
    const order = (
      await x.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: row.id,
        bidVersion: row.version,
      })
    ).body;
    await markHistoricalOrder(ctx, order.id);
    expect(order.allocations[0].late).toBe(false);
    await warp(new Date(ctx.clock.now().getTime() + 8 * 86_400_000));
    const late = (await x.client.get(`/api/orders/${order.id}`)).body;
    expect(late.allocations[0].late).toBe(true);
    expect(late.late).toBe(true);
    const lateList = await admin.get('/api/orders?late=1&pageSize=100&page=1');
    let foundInLateList = lateList.body.items.some((i) => i.id === order.id && i.late);
    for (let page = 2; !foundInLateList && (page - 1) * 100 < lateList.body.total; page += 1) {
      const nextPage = await admin.get(`/api/orders?late=1&pageSize=100&page=${page}`);
      foundInLateList = nextPage.body.items.some((i) => i.id === order.id && i.late);
    }
    expect(foundInLateList).toBe(true);
    expect((await x.client.get('/api/orders?late=1')).body.items.every((i) => i.late)).toBe(true);
  });

  it('lọc đơn trễ của nhà vườn chỉ xét phần việc của chính họ', async () => {
    const request = await openRequest(x, { quantity: 200 });
    await bid(A, request.id, { quantity: 100, deliverableOn: day(ctx.clock, 2) });
    await bid(B, request.id, { quantity: 100, deliverableOn: day(ctx.clock, 10) });
    const ids = await bidIds(request.id);
    await x.client.post(`/api/quotation-requests/${request.id}/request-coordination`);
    const plan = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: [
        { bidId: ids.A.id, quantity: 100 },
        { bidId: ids.B.id, quantity: 100 },
      ],
    });
    const sent = await admin.post(`/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    const order = await x.client.post(`/api/quotation-requests/${request.id}/accept-plan`, {
      planId: sent.body.id,
      planVersion: sent.body.version,
    });
    expect(order.status).toBe(200);
    await markHistoricalOrder(ctx, order.body.id);
    await warp(new Date(ctx.clock.now().getTime() + 3 * 86_400_000));
    const aList = await A.client.get('/api/orders?as=farm&late=1');
    const bList = await B.client.get('/api/orders?as=farm&late=1');
    expect(aList.body.items.some((o) => o.id === order.body.id && o.late)).toBe(true);
    expect(bList.body.items.some((o) => o.id === order.body.id)).toBe(false);
  });

  it('SRS 7.5: tạm khóa nhà vườn làm chào giá còn hiệu lực thành Hết hiệu lực; khóa khách mua hủy yêu cầu đang mở', async () => {
    const fresh = await makeArtisan(ctx, admin, { name: 'Vườn sắp bị khóa' });
    const buyer = await makeBuyer(ctx, 'khoa');
    const request = await openRequest(buyer, { quantity: 100 });
    await bid(fresh, request.id, { quantity: 100 });
    const accountId = (await fresh.client.get('/api/auth/me')).body.user.id;
    await admin.post(`/api/admin/accounts/${accountId}/suspend`, { reason: 'Vi phạm quy định' });
    const view = await detail(buyer, request.id);
    expect(view.bids.find((b) => b.artisan.name === 'Vườn sắp bị khóa').status).toBe('expired');
    const other = await openRequest(buyer, { quantity: 100 });
    await admin.post(`/api/admin/accounts/${buyer.id}/suspend`, { reason: 'Tài khoản đáng ngờ' });
    expect(
      (await ctx.database.getRepository(QuotationRequest).findOneByOrFail({ id: other.id })).status,
    ).toBe('cancelled');
  });

  it('kết quả giao đơn hàng: giao đủ, giao thiếu 400/1.000 cành, hủy một phần và thao tác lặp khớp chi tiết và thông báo', async () => {
    const today = day(ctx.clock, 0);
    const noticeRepo = ctx.database.getRepository(Notification);
    const historyRepo = ctx.database.getRepository(StatusHistory);

    // 1. Giao đủ 1.000/1.000 cành
    const fullReq = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: A.slug,
      quantity: 1000,
    });
    await bid(A, fullReq.id, { quantity: 1000 });
    const fullBid = (await bidIds(fullReq.id)).A;
    const fullOrder = (
      await x.client.post(`/api/quotation-requests/${fullReq.id}/accept-bid`, {
        bidId: fullBid.id,
        bidVersion: fullBid.version,
      })
    ).body;
    await markHistoricalOrder(ctx, fullOrder.id);
    await A.client.post(`/api/allocations/${fullOrder.allocations[0].id}/start`);
    await A.client.post(`/api/allocations/${fullOrder.allocations[0].id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 1000,
    });
    const fullDetail = (await x.client.get(`/api/orders/${fullOrder.id}`)).body;
    expect(fullDetail).toMatchObject({ status: 'delivered', deliveredQty: 1000, missingQty: 0 });
    const fullNotices = await noticeRepo.findBy({
      accountId: x.id,
      type: 'order.delivered',
      link: `/don-hang/${fullOrder.id}`,
    });
    expect(fullNotices).toHaveLength(1);
    expect(fullNotices[0].title).toContain('đã giao đủ');
    expect(fullNotices[0].body).toContain('1.000/1.000 cành');

    // 2. Giao thiếu 400/1.000 cành (giao 600): thông báo phải khớp chi tiết đơn, không nói "đã giao đủ"
    const shortReq = await openRequest(x, {
      scope: 'targeted',
      targetArtisanSlug: B.slug,
      quantity: 1000,
    });
    await bid(B, shortReq.id, { quantity: 1000 });
    const shortBid = (await bidIds(shortReq.id)).B;
    const shortOrder = (
      await x.client.post(`/api/quotation-requests/${shortReq.id}/accept-bid`, {
        bidId: shortBid.id,
        bidVersion: shortBid.version,
      })
    ).body;
    await markHistoricalOrder(ctx, shortOrder.id);
    await B.client.post(`/api/allocations/${shortOrder.allocations[0].id}/start`);
    const [d1, d2] = await Promise.all([
      B.client.post(`/api/allocations/${shortOrder.allocations[0].id}/deliver`, {
        deliveredOn: today,
        deliveredQty: 600,
        shortfallReason: 'Mưa lớn làm rụng nụ 400 cành.',
      }),
      B.client.post(`/api/allocations/${shortOrder.allocations[0].id}/deliver`, {
        deliveredOn: today,
        deliveredQty: 600,
        shortfallReason: 'Mưa lớn làm rụng nụ 400 cành.',
      }),
    ]);
    expect([d1.status, d2.status].sort()).toEqual([200, 409]);
    const shortDetail = (await x.client.get(`/api/orders/${shortOrder.id}`)).body;
    expect(shortDetail).toMatchObject({
      status: 'delivered',
      orderQuantity: 1000,
      deliveredQty: 600,
      missingQty: 400,
    });
    const shortNotices = await noticeRepo.findBy({
      accountId: x.id,
      type: 'order.delivered',
      link: `/don-hang/${shortOrder.id}`,
    });
    expect(shortNotices).toHaveLength(1);
    expect(shortNotices[0].title).not.toContain('đã giao đủ');
    expect(shortNotices[0].title).toContain('thiếu 400 cành');
    expect(shortNotices[0].body).toBe('Đã giao 600/1.000 cành, thiếu 400 cành.');
    expect(
      await historyRepo.countBy({
        entityType: 'request',
        entityId: shortReq.id,
        toStatus: 'delivered',
      }),
    ).toBe(1);

    // 3. Hủy một phần 400/1.000 cành sau khi phần 600 đã giao (QĐ-21): hủy lặp/đồng thời chỉ tạo 1 Delivered
    const partialCancelReq = await openRequest(x, { quantity: 1000 });
    await bid(A, partialCancelReq.id, { quantity: 600 });
    await bid(B, partialCancelReq.id, { quantity: 400 });
    await x.client.post(`/api/quotation-requests/${partialCancelReq.id}/request-coordination`);
    const pIds = await bidIds(partialCancelReq.id);
    const pPlan = await admin.post(`/api/admin/quotation-requests/${partialCancelReq.id}/plans`, {
      lines: [
        { bidId: pIds.A.id, quantity: 600 },
        { bidId: pIds.B.id, quantity: 400 },
      ],
    });
    const pSent = await admin.post(`/api/admin/plans/${pPlan.body.id}/send`, {
      version: pPlan.body.version,
    });
    const pOrder = (
      await x.client.post(`/api/quotation-requests/${partialCancelReq.id}/accept-plan`, {
        planId: pSent.body.id,
        planVersion: pSent.body.version,
      })
    ).body;
    await markHistoricalOrder(ctx, pOrder.id);
    const partA = pOrder.allocations.find((a) => a.artisan.slug === A.slug);
    const partB = pOrder.allocations.find((a) => a.artisan.slug === B.slug);
    await A.client.post(`/api/allocations/${partA.id}/start`);
    await A.client.post(`/api/allocations/${partA.id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 600,
    });
    const [c1, c2] = await Promise.all([
      admin.post(`/api/admin/allocations/${partB.id}/cancel`, {
        reason: 'Vườn B hỏng giàn hoa, không giao được 400 cành.',
      }),
      admin.post(`/api/admin/allocations/${partB.id}/cancel`, {
        reason: 'Vườn B hỏng giàn hoa, không giao được 400 cành.',
      }),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([200, 409]);
    const pDetail = (await x.client.get(`/api/orders/${pOrder.id}`)).body;
    expect(pDetail).toMatchObject({
      status: 'delivered',
      orderQuantity: 1000,
      deliveredQty: 600,
      missingQty: 400,
      cancelledParts: 1,
    });
    const pNotices = await noticeRepo.findBy({
      accountId: x.id,
      type: 'order.delivered',
      link: `/don-hang/${pOrder.id}`,
    });
    expect(pNotices).toHaveLength(1);
    expect(pNotices[0].title).not.toContain('đã giao đủ');
    expect(pNotices[0].title).toContain('thiếu 400 cành');
    expect(pNotices[0].body).toBe('Đã giao 600/1.000 cành, thiếu 400 cành.');
    expect(
      await historyRepo.countBy({
        entityType: 'request',
        entityId: partialCancelReq.id,
        toStatus: 'delivered',
      }),
    ).toBe(1);
  });

  it('liên kết thông báo phân tách đúng tuyến của khách mua và nhà vườn ở mọi chuyển tiếp', async () => {
    const noticeRepo = ctx.database.getRepository(Notification);
    const today = day(ctx.clock, 0);
    const aAccountId = (await A.client.get('/api/auth/me')).body.user.id;
    const bAccountId = (await B.client.get('/api/auth/me')).body.user.id;
    const cAccountId = (await C.client.get('/api/auth/me')).body.user.id;

    const cancelReq = await openRequest(x, { quantity: 500, title: 'Đơn hủy kiểm tra liên kết' });
    await bid(A, cancelReq.id, { quantity: 500 });
    expect((await x.client.post(`/api/quotation-requests/${cancelReq.id}/cancel`, {})).status).toBe(
      200,
    );
    const aCancelNotes = await noticeRepo.findBy({
      accountId: aAccountId,
      type: 'request.cancelled',
      link: `/quan-ly/yeu-cau-nhan-duoc/${cancelReq.id}`,
    });
    expect(aCancelNotes.length).toBeGreaterThanOrEqual(1);
    const xCancelNotes = await noticeRepo.findBy({
      accountId: x.id,
      type: 'request.cancelled',
      link: `/yeu-cau-bao-gia/${cancelReq.id}`,
    });
    expect(xCancelNotes.length).toBeGreaterThanOrEqual(1);

    const req = await openRequest(x, { quantity: 500, title: 'Đơn hai phần kiểm tra liên kết' });
    await bid(A, req.id, { quantity: 300 });
    await bid(B, req.id, { quantity: 300 });
    await bid(C, req.id, { quantity: 200 });
    await x.client.post(`/api/quotation-requests/${req.id}/request-coordination`);
    const ids = await bidIds(req.id);
    const plan = await admin.post(`/api/admin/quotation-requests/${req.id}/plans`, {
      lines: [
        { bidId: ids.A.id, quantity: 300 },
        { bidId: ids.B.id, quantity: 200 },
      ],
    });
    const sent = await admin.post(`/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    const order = (
      await x.client.post(`/api/quotation-requests/${req.id}/accept-plan`, {
        planId: sent.body.id,
        planVersion: sent.body.version,
      })
    ).body;
    await markHistoricalOrder(ctx, order.id);
    const partA = order.allocations.find((item) => item.artisan.slug === A.slug);
    const partB = order.allocations.find((item) => item.artisan.slug === B.slug);

    expect(
      await noticeRepo.countBy({
        accountId: aAccountId,
        type: 'bid.chosen',
        link: `/quan-ly/phan-viec/${order.id}`,
      }),
    ).toBe(1);
    expect(
      await noticeRepo.countBy({
        accountId: cAccountId,
        type: 'bid.not_chosen',
        link: `/quan-ly/yeu-cau-nhan-duoc/${req.id}`,
      }),
    ).toBe(1);

    await A.client.post(`/api/allocations/${partA.id}/start`);
    expect(
      await noticeRepo.countBy({
        accountId: x.id,
        type: 'allocation.started',
        link: `/don-hang/${order.id}`,
      }),
    ).toBe(1);

    await A.client.post(`/api/allocations/${partA.id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 300,
    });
    expect(
      await noticeRepo.countBy({
        accountId: x.id,
        type: 'allocation.delivered',
        link: `/don-hang/${order.id}`,
      }),
    ).toBe(1);

    await admin.post(`/api/admin/allocations/${partB.id}/cancel`, {
      reason: 'Kiểm tra liên kết hủy phần việc.',
    });
    expect(
      await noticeRepo.countBy({
        accountId: x.id,
        type: 'allocation.cancelled',
        link: `/don-hang/${order.id}`,
      }),
    ).toBe(1);
    expect(
      await noticeRepo.countBy({
        accountId: bAccountId,
        type: 'allocation.cancelled',
        link: `/quan-ly/phan-viec/${order.id}`,
      }),
    ).toBe(1);
  });
});
