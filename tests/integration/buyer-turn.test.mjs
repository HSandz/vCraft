import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  adminClient,
  boot,
  day,
  makeArtisan,
  makeBuyer,
  openRequest,
  placeBid,
} from './helpers.mjs';

/**
 * Vòng 9, A4: bộ lọc “Đến lượt bạn” ở danh sách yêu cầu của khách mua lọc ở CSDL bằng cùng điều kiện với
 * `nextStep`, nên tổng và phân trang đúng. Ca dưới so danh sách lọc với nhãn nextStep của danh sách không lọc.
 */
describe('Lọc “Đến lượt bạn” (A4)', () => {
  let ctx;
  let admin;
  let x;
  let y;
  let A;
  let B;
  let categoryId;
  const list = async (who, query = '') =>
    (await who.client.get(`/api/quotation-requests?pageSize=100${query}`)).body;

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    x = await makeBuyer(ctx, 'x');
    y = await makeBuyer(ctx, 'y');
    A = await makeArtisan(ctx, admin, { name: 'Vườn A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn B' });
  });
  afterAll(async () => ctx?.close());

  it('khớp nextStep ở mọi trạng thái: nháp, đã gửi, đang chào giá, đã nhờ điều phối, có phương án chờ duyệt, đã chấp nhận, đã hủy', async () => {
    // Nháp đầy đủ để gửi được, rồi xóa để không làm hỏng ca hoàn tác migration (nháp thiếu trường); nháp này giữ lại vì đủ trường.
    const draft = await x.client.post('/api/quotation-requests', {
      categoryId,
      title: 'Nháp đủ trường',
      specification: 'Cúc vàng cắt cành, dài 60–70 cm, nụ vừa hé, bó 20 cành.',
      quantity: 100,
      unit: 'canh',
      neededOn: day(ctx.clock, 30),
      receiveMethod: 'pickup',
      scope: 'general',
      contactName: 'Khách mua thử',
      contactPhone: '0987654321',
      contactEmail: 'khach@test.example',
    });
    expect(draft.status).toBe(201);
    const sent = await openRequest(ctx, x, categoryId, {
      title: 'Đã gửi chờ chào giá',
      quantity: 100,
    });
    const bidding = await openRequest(ctx, x, categoryId, {
      title: 'Đang chào giá',
      quantity: 100,
    });
    await placeBid(ctx, A, bidding.id, { quantity: 100 });
    const coordinated = await openRequest(ctx, x, categoryId, {
      title: 'Đã nhờ điều phối',
      quantity: 100,
    });
    await placeBid(ctx, A, coordinated.id, { quantity: 100 });
    await x.client.post(`/api/quotation-requests/${coordinated.id}/request-coordination`);
    const planned = await openRequest(ctx, x, categoryId, {
      title: 'Có phương án chờ duyệt',
      quantity: 100,
    });
    await placeBid(ctx, A, planned.id, { quantity: 60 });
    await placeBid(ctx, B, planned.id, { quantity: 60 });
    await x.client.post(`/api/quotation-requests/${planned.id}/request-coordination`);
    const bids = (await x.client.get(`/api/quotation-requests/${planned.id}`)).body.bids;
    const plan = await admin.post(`/api/admin/quotation-requests/${planned.id}/plans`, {
      lines: bids.map((b) => ({ bidId: b.id, quantity: 50 })),
    });
    await admin.post(`/api/admin/plans/${plan.body.id}/send`, { version: plan.body.version });
    const accepted = await openRequest(ctx, x, categoryId, {
      title: 'Đã chấp nhận',
      quantity: 100,
    });
    await placeBid(ctx, A, accepted.id, { quantity: 100 });
    const bid = (await x.client.get(`/api/quotation-requests/${accepted.id}`)).body.bids[0];
    await x.client.post(`/api/quotation-requests/${accepted.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
    });
    const cancelled = await openRequest(ctx, x, categoryId, { title: 'Đã hủy', quantity: 100 });
    await x.client.post(`/api/quotation-requests/${cancelled.id}/cancel`, {});

    const all = await list(x);
    const filtered = await list(x, '&turn=1');
    const expected = all.items
      .filter((r) => r.nextStep.actor === 'buyer')
      .map((r) => r.id)
      .sort();
    expect(filtered.items.map((r) => r.id).sort()).toEqual(expected);
    expect(filtered.total).toBe(expected.length);
    const turnOf = (id) => filtered.items.some((r) => r.id === id);
    expect(turnOf(draft.body.id)).toBe(true);
    expect(turnOf(bidding.id)).toBe(true);
    expect(turnOf(planned.id)).toBe(true); // có phương án chờ khách duyệt
    expect(turnOf(sent.id)).toBe(false);
    expect(turnOf(coordinated.id)).toBe(false); // BQL lập phương án
    expect(turnOf(accepted.id)).toBe(false);
    expect(turnOf(cancelled.id)).toBe(false);
    // Kết hợp với trạng thái và tìm kiếm.
    const biddingOnly = await list(x, '&turn=1&status=bidding');
    expect(
      biddingOnly.items.every((r) => r.status === 'bidding' && r.nextStep.actor === 'buyer'),
    ).toBe(true);
    expect(biddingOnly.items.some((r) => r.id === planned.id)).toBe(true);
    expect((await list(x, '&turn=1&status=sent')).total).toBe(0);
    expect(
      (await list(x, `&turn=1&q=${encodeURIComponent('đang chào')}`)).items.map((r) => r.id),
    ).toEqual([bidding.id]);
    // Khách mua khác không bị lẫn; giá trị lạ bị 422.
    expect((await list(y, '&turn=1')).total).toBe(0);
    expect((await x.client.get('/api/quotation-requests?turn=2')).status).toBe(422);
  });

  it('tổng và phân trang đúng khi lọc (lọc ở CSDL, không lọc sau khi lấy trang)', async () => {
    const z = await makeBuyer(ctx, 'z');
    const sentFirst = await openRequest(ctx, z, categoryId, {
      title: 'Chờ nhà vườn A',
      quantity: 50,
    });
    const own = [];
    for (let i = 0; i < 5; i++) {
      const draft = await z.client.post('/api/quotation-requests', { title: `Nháp lượt ${i}` });
      own.push(draft.body.id);
    }
    try {
      const page1 = (await z.client.get('/api/quotation-requests?turn=1&pageSize=2&page=1')).body;
      const page2 = (await z.client.get('/api/quotation-requests?turn=1&pageSize=2&page=2')).body;
      const page3 = (await z.client.get('/api/quotation-requests?turn=1&pageSize=2&page=3')).body;
      expect([page1.total, page2.total, page3.total]).toEqual([5, 5, 5]);
      expect([page1.items.length, page2.items.length, page3.items.length]).toEqual([2, 2, 1]);
      const ids = [...page1.items, ...page2.items, ...page3.items].map((r) => r.id);
      expect(new Set(ids).size).toBe(5);
      expect(ids).not.toContain(sentFirst.id);
      expect(
        [...page1.items, ...page2.items, ...page3.items].every((r) => r.nextStep.actor === 'buyer'),
      ).toBe(true);
    } finally {
      // Nháp thiếu trường làm migration hoàn tác của environment.test từ chối chạy: dọn nháp của ca này.
      for (const id of own) await z.client.delete(`/api/quotation-requests/${id}`);
    }
  });
});
