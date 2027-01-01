import { markHistoricalOrder } from './helpers.mjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, PASSWORD, adminClient, boot, day, makeArtisan, makeBuyer } from './helpers.mjs';

/**
 * TEC-03 và tổng quan nhà vườn: `GET /api/my/work` chỉ trả việc của chính nhà vườn đăng nhập; danh sách
 * yêu cầu của khách mua có `nextStep` (nhãn "Đến lượt bạn"); số cành mỗi bó của sản phẩm tham chiếu đến được
 * form chào giá (quy đổi bó ↔ cành) mà không lộ thêm thông tin sản phẩm cho nhà vườn.
 */
describe('Việc cần làm của nhà vườn, nextStep của khách mua và số cành mỗi bó', () => {
  let ctx;
  let admin;
  let buyer;
  let other;
  let A;
  let B;
  let categories;
  const cat = (slug) => categories.find((c) => c.slug === slug).id;

  const draftBody = (overrides = {}) => ({
    categoryId: cat('hoa-cuc'),
    title: 'Cúc cho tổng quan nhà vườn',
    specification: 'Cúc vàng cắt cành, dài 60–70 cm, nụ vừa hé, bó 20 cành.',
    quantity: 100,
    unit: 'canh',
    neededOn: day(ctx.clock, 30),
    receiveMethod: 'pickup',
    scope: 'general',
    contactName: 'Khách mua thử',
    contactPhone: '0987654321',
    contactEmail: 'khach@test.example',
    ...overrides,
  });
  const openRequest = async (overrides = {}) => {
    const draft = await buyer.client.post('/api/quotation-requests', draftBody(overrides));
    if (draft.status !== 201) throw new Error(JSON.stringify(draft.body));
    const sent = await buyer.client.post(`/api/quotation-requests/${draft.body.id}/send`);
    if (sent.status !== 200) throw new Error(JSON.stringify(sent.body));
    return sent.body;
  };
  const bid = async (artisan, requestId, overrides = {}) => {
    // Nộp lại sau khi rút là sửa chính chào giá cũ, nên phải gửi kèm phiên bản hiện tại (QT-BG-09).
    const current = await artisan.client.get(`/api/my/invitations/${requestId}`);
    return artisan.client.put(`/api/my/invitations/${requestId}/bid`, {
      unitPrice: 3200,
      quantity: 100,
      deliverableOn: day(ctx.clock, 20),
      validUntil: day(ctx.clock, 25),
      note: 'Giá đã gồm bó',
      version: current.body.myBid?.version,
      ...overrides,
    });
  };
  const work = async (artisan) => {
    const result = await artisan.client.get('/api/my/work');
    expect(result.status).toBe(200);
    return result.body;
  };
  const ids = (group) => group.items.map((item) => item.id);

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    categories = (await new Client(ctx.url).get('/api/categories')).body;
    buyer = await makeBuyer(ctx, 'bw');
    other = await makeBuyer(ctx, 'bo');
    A = await makeArtisan(ctx, admin, { name: 'Vườn việc A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn việc B' });
  });
  afterAll(async () => ctx?.close());

  it('chỉ nhà vườn Hoạt động đã đăng nhập xem được; khách mua, BQL và người chưa đăng nhập bị từ chối', async () => {
    expect((await new Client(ctx.url).get('/api/my/work')).status).toBe(401);
    expect((await buyer.client.get('/api/my/work')).status).toBe(403);
    expect((await admin.get('/api/my/work')).status).toBe(403);
    const mine = await work(A);
    expect(Object.keys(mine).sort()).toEqual([
      'activeBatches',
      'allocations',
      'awaitingBid',
      'draftBatches',
      'farm',
      'operations',
      // Nhóm thêm ở vòng 9 (QT-PB-18): đề nghị nhận thêm số lượng đang chờ nhà vườn xác nhận.
      'reallocations',
      'today',
      'todayToursCount',
    ]);
    expect(mine.farm).toMatchObject({
      slug: A.slug,
      name: 'Vườn việc A',
      canToggleVisit: true,
    });
    expect(mine.farm.visitSettings).toBeTruthy();
    expect(mine.todayToursCount).toBe(0);
    expect(Array.isArray(mine.activeBatches)).toBe(true);
    for (const group of [mine.awaitingBid, mine.allocations, mine.draftBatches, mine.reallocations])
      expect(group).toEqual({ total: expect.any(Number), items: expect.any(Array) });

    // Nhân viên vườn đọc được /api/my/work của nhà vườn nhưng không được bật/tắt tham quan (canToggleVisit = false).
    const staffEmail = (await makeBuyer(ctx, 'staff-w')).email;
    const createdStaff = await A.client.post('/api/artisans/me/staff', {
      email: staffEmail,
      title: 'Ghi nhật ký lô',
    });
    expect(createdStaff.status).toBe(201);
    const staffClient = new Client(ctx.url);
    await staffClient.login(staffEmail, PASSWORD);
    const staffWork = (await staffClient.get('/api/my/work')).body;
    expect(staffWork.farm.slug).toBe(A.slug);
    expect(staffWork.farm.canToggleVisit).toBe(false);
    expect(staffWork.farm.visitSettings).toBeNull();
  });

  it('yêu cầu chờ chào giá: chỉ hiện cho nhà vườn được nhận, mất đi khi đã chào giá, từ chối hoặc hết nhận', async () => {
    const request = await openRequest();
    for (const artisan of [A, B]) {
      const group = (await work(artisan)).awaitingBid;
      expect(ids(group)).toContain(request.id);
      const item = group.items.find((entry) => entry.id === request.id);
      expect(item).toMatchObject({ code: request.code, quantity: 100, unit: 'canh' });
      expect(new Date(item.bidDeadline).getTime()).toBeGreaterThan(ctx.clock.now().getTime());
    }
    // Yêu cầu chỉ định một nhà vườn khác không xuất hiện ở nhà vườn không được nhận.
    const targeted = await openRequest({ scope: 'targeted', targetArtisanSlug: A.slug });
    expect(ids((await work(A)).awaitingBid)).toContain(targeted.id);
    expect(ids((await work(B)).awaitingBid)).not.toContain(targeted.id);

    expect((await bid(A, request.id)).status).toBe(200);
    expect(ids((await work(A)).awaitingBid)).not.toContain(request.id);
    expect(ids((await work(B)).awaitingBid)).toContain(request.id);

    const declined = await B.client.post(`/api/my/invitations/${request.id}/decline`, {});
    expect(declined.status).toBe(200);
    expect(ids((await work(B)).awaitingBid)).not.toContain(request.id);

    // Rút chào giá thì lại là việc cần làm (còn nhận chào giá).
    const withdrawn = await A.client.post(`/api/my/invitations/${request.id}/withdraw`, {});
    expect(withdrawn.status).toBe(200);
    expect(ids((await work(A)).awaitingBid)).toContain(request.id);
    // Đóng nhận chào giá: hết là việc chờ chào giá của mọi người.
    expect((await bid(A, request.id)).status).toBe(200);
    expect(
      (await buyer.client.post(`/api/quotation-requests/${request.id}/close-bidding`)).status,
    ).toBe(200);
    expect(ids((await work(A)).awaitingBid)).not.toContain(request.id);
    // Tổng không bị cắt theo số mục hiển thị.
    const total = (await work(A)).awaitingBid;
    expect(total.total).toBeGreaterThanOrEqual(total.items.length);
    expect(total.items.length).toBeLessThanOrEqual(5);
  });

  it('lô nháp: chỉ lô của chính nhà vườn; công bố xong thì không còn là việc cần làm', async () => {
    const created = await A.client.post('/api/my/batches', {
      productId: A.product.id,
      name: 'Lứa nháp chờ công bố',
      startDate: day(ctx.clock, -3),
    });
    expect(created.status).toBe(201);
    const mineA = (await work(A)).draftBatches;
    expect(ids(mineA)).toContain(created.body.id);
    expect(mineA.items.find((item) => item.id === created.body.id)).toMatchObject({
      name: 'Lứa nháp chờ công bố',
      productName: A.product.name,
    });
    expect(ids((await work(B)).draftBatches)).not.toContain(created.body.id);
    // Lô đã công bố trong makeArtisan không nằm trong nhóm nháp.
    expect(ids(mineA)).not.toContain(A.batch.id);
  });

  it('phần việc: hiện khi chờ bắt đầu và khi đang làm, kèm ngày cam kết; chỉ của nhà vườn được giao', async () => {
    const request = await openRequest({ quantity: 100 });
    expect(
      (await bid(A, request.id, { quantity: 100, deliverableOn: day(ctx.clock, 12) })).status,
    ).toBe(200);
    const detail = (await buyer.client.get(`/api/quotation-requests/${request.id}`)).body;
    const accepted = await buyer.client.post(`/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: detail.bids[0].id,
      bidVersion: detail.bids[0].version,
    });
    expect(accepted.status).toBe(200);
    await markHistoricalOrder(ctx, accepted.body.id);
    const part = (await work(A)).allocations.items.find(
      (item) => item.orderId === accepted.body.id,
    );
    expect(part).toMatchObject({
      status: 'pending',
      quantity: 100,
      unit: 'canh',
      committedOn: day(ctx.clock, 12),
      late: false,
      code: request.code,
    });
    expect(
      (await work(B)).allocations.items.some((item) => item.orderId === accepted.body.id),
    ).toBe(false);
    // Người khác không bắt đầu được phần việc này; nhà vườn được giao thì bắt đầu được và vẫn còn trong danh sách.
    expect((await B.client.post(`/api/allocations/${part.id}/start`)).status).toBe(403);
    expect((await A.client.post(`/api/allocations/${part.id}/start`)).status).toBe(200);
    const started = (await work(A)).allocations.items.find((item) => item.id === part.id);
    expect(started.status).toBe('in_production');
    const delivered = await A.client.post(`/api/allocations/${part.id}/deliver`, {
      deliveredOn: day(ctx.clock, 0),
      deliveredQty: 100,
    });
    expect(delivered.status).toBe(200);
    expect(ids((await work(A)).allocations)).not.toContain(part.id);
  });

  it('danh sách yêu cầu của khách mua có nextStep để gắn nhãn "Đến lượt bạn"; yêu cầu của khách khác không lẫn', async () => {
    const waiting = await openRequest({ title: 'Đang chờ nhà vườn' });
    const decide = await openRequest({ title: 'Có chào giá cần quyết định' });
    expect((await bid(A, decide.id)).status).toBe(200);
    const list = (await buyer.client.get('/api/quotation-requests?pageSize=50')).body.items;
    const find = (id) => list.find((item) => item.id === id);
    expect(find(waiting.id).nextStep.actor).toBe('artisan');
    expect(find(decide.id).nextStep.actor).toBe('buyer');
    expect(find(decide.id).nextStep.text).toMatch(/chào giá/);
    const draft = await buyer.client.post('/api/quotation-requests', { title: 'Nháp chưa gửi' });
    const refreshed = (await buyer.client.get('/api/quotation-requests?pageSize=50')).body.items;
    expect(refreshed.find((item) => item.id === draft.body.id).nextStep.actor).toBe('buyer');
    expect((await other.client.get('/api/quotation-requests')).body.items).toHaveLength(0);
    // Dọn nháp thiếu trường: migration hoàn tác (environment.test.mjs) từ chối chạy khi còn nháp như vậy.
    expect((await buyer.client.delete(`/api/quotation-requests/${draft.body.id}`)).status).toBe(
      204,
    );
  });

  it('số cành mỗi bó của sản phẩm tham chiếu: khách mua thấy cùng tên và số cành; nhà vườn chỉ nhận số cành', async () => {
    const product = (
      await A.client.post('/api/my/products', {
        name: 'Cúc bó 20 cành',
        categoryId: cat('hoa-cuc'),
        form: 'cut',
        description: 'Hoa cúc bó 20 cành, cành dài 60 cm, nụ vừa hé.',
        unit: 'bo',
        bundleSize: 20,
        seasonMonths: [2, 7, 10],
        referencePrice: 80000,
      })
    ).body;
    expect(product.bundleSize).toBe(20);
    const withReference = await openRequest({ unit: 'bo', referenceProductId: product.id });
    const buyerView = (await buyer.client.get(`/api/quotation-requests/${withReference.id}`)).body;
    expect(buyerView.referenceProduct).toEqual({
      slug: product.slug,
      name: 'Cúc bó 20 cành',
      bundleSize: 20,
      seasonMonths: [2, 7, 10],
    });
    const artisanView = (await B.client.get(`/api/my/invitations/${withReference.id}`)).body;
    expect(artisanView.referenceBundleSize).toBe(20);
    expect(artisanView).not.toHaveProperty('referenceProduct');
    expect(artisanView).not.toHaveProperty('seasonMonths');
    expect(JSON.stringify(artisanView)).not.toContain('Cúc bó 20 cành');

    const plain = await openRequest({ title: 'Không có sản phẩm tham chiếu' });
    expect(
      (await B.client.get(`/api/my/invitations/${plain.id}`)).body.referenceBundleSize,
    ).toBeNull();
    expect(
      (await buyer.client.get(`/api/quotation-requests/${plain.id}`)).body.referenceProduct,
    ).toBeNull();
  });
});
