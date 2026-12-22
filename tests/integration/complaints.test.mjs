import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  adminClient,
  boot,
  makeArtisan,
  makeBuyer,
  makeHistoricalOrder,
} from './helpers.mjs';
import { Allocation } from '../../apps/api/dist/modules/orders/order.entities.js';
import { QuotationRequest } from '../../apps/api/dist/modules/quotations/quotation.entities.js';
import { OrderComplaint } from '../../apps/api/dist/modules/orders/complaint.entity.js';
import { Notification } from '../../apps/api/dist/modules/notifications/notification.entity.js';

/**
 * QT-PB-17 (Nên): khách mua phản ánh một phần phân bổ của đơn mình cho BQL. Chưa có tiêu chí NT trong SRS;
 * các ca dưới đây là tiêu chí nghiệm thu của nhóm, ghi tại docs/features/orders.md.
 */
describe('Phản ánh của khách mua gửi BQL (QT-PB-17)', () => {
  let ctx;
  let admin;
  let admin2;
  let x;
  let y;
  let A;
  let B;
  let categoryId;
  let order;
  let partA;
  let partB;
  const content = 'Hoa giao đến bị dập nhiều, nhiều cành gãy nụ.';
  const complain = (who, allocationId, text = content) =>
    who.client.post(`/api/allocations/${allocationId}/complaints`, { content: text });
  const orderOf = async (who, id = order.id) => (await who.get(`/api/orders/${id}`)).body;

  beforeAll(async () => {
    ctx = await boot();
    // CSDL kiểm thử giữ dữ liệu giữa các lần chạy; các ca đếm toàn bảng cần bắt đầu từ bảng rỗng.
    await ctx.database.getRepository(OrderComplaint).clear();
    await ctx.database.getRepository(Notification).delete({ type: 'complaint.created' });
    admin = await adminClient(ctx);
    admin2 = await adminClient(ctx);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    x = await makeBuyer(ctx, 'x');
    y = await makeBuyer(ctx, 'y');
    A = await makeArtisan(ctx, admin, { name: 'Vườn A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn B' });
  });
  afterAll(async () => ctx?.close());

  const build = async () => {
    const made = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 1000,
      bids: [
        { artisan: A, unitPrice: 3000, quantity: 600 },
        { artisan: B, unitPrice: 3200, quantity: 400 },
      ],
      lines: [
        { bid: 0, quantity: 600 },
        { bid: 1, quantity: 400 },
      ],
    });
    order = made.order;
    [partA, partB] = [
      order.allocations.find((a) => a.artisan.slug === A.slug),
      order.allocations.find((a) => a.artisan.slug === B.slug),
    ];
  };

  it('chỉ khách mua sở hữu đơn gửi được; người khác, nhà vườn và BQL bị từ chối, chưa đăng nhập 401', async () => {
    await build();
    expect((await complain(y, partA.id)).status).toBe(403);
    expect(
      (await A.client.post(`/api/allocations/${partA.id}/complaints`, { content })).status,
    ).toBe(403);
    expect((await admin.post(`/api/allocations/${partA.id}/complaints`, { content })).status).toBe(
      403,
    );
    expect(
      (await new Client(ctx.url).post(`/api/allocations/${partA.id}/complaints`, { content }))
        .status,
    ).toBe(401);
    expect(await ctx.database.getRepository(OrderComplaint).count()).toBe(0);
    const missing = await complain(x, '00000000-0000-4000-8000-000000000000');
    expect(missing.status).toBe(404);
  });

  it('kiểm tra nội dung: bắt buộc, cắt khoảng trắng, 10–1.000 ký tự; không nhận trường lạ', async () => {
    for (const bad of ['', '   ', 'ngắn quá', '         chín chữ  ', 'a'.repeat(1001)]) {
      const result = await complain(x, partA.id, bad);
      expect(result.status, bad).toBe(422);
      expect(result.body.fields.content).toBeDefined();
    }
    const extra = await x.client.post(`/api/allocations/${partA.id}/complaints`, {
      content,
      status: 'closed',
    });
    expect(extra.status).toBe(422);
    expect(await ctx.database.getRepository(OrderComplaint).count()).toBe(0);
    const edge = await complain(x, partA.id, `   ${'b'.repeat(10)}   `);
    expect(edge.status).toBe(201);
    expect(edge.body.content).toBe('b'.repeat(10));
    // Dọn để các ca sau bắt đầu từ trạng thái không có phản ánh đang mở.
    await ctx.database.getRepository(OrderComplaint).clear();
  });

  it('gửi thành công: không đổi trạng thái đơn hay phần, báo BQL; nhà vườn không thấy gì', async () => {
    const before = {
      request: (
        await ctx.database.getRepository(QuotationRequest).findOneByOrFail({ id: order.requestId })
      ).status,
      parts: (await ctx.database.getRepository(Allocation).find())
        .map((a) => `${a.id}:${a.status}`)
        .sort(),
    };
    const created = await complain(x, partA.id);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      status: 'open',
      content,
      allocationId: partA.id,
      reply: null,
    });
    const after = {
      request: (
        await ctx.database.getRepository(QuotationRequest).findOneByOrFail({ id: order.requestId })
      ).status,
      parts: (await ctx.database.getRepository(Allocation).find())
        .map((a) => `${a.id}:${a.status}`)
        .sort(),
    };
    expect(after).toEqual(before);
    const adminNotes = await ctx.database
      .getRepository(Notification)
      .findBy({ type: 'complaint.created' });
    expect(adminNotes.length).toBeGreaterThanOrEqual(1);
    expect(adminNotes[0].link).toBe('/quan-tri/phan-anh-khach');
    // Khách mua và BQL thấy phản ánh trong chi tiết đơn.
    const buyerView = await orderOf(x.client);
    expect(buyerView.allocations.find((a) => a.id === partA.id).complaints).toHaveLength(1);
    expect(
      (await orderOf(admin)).allocations.find((a) => a.id === partA.id).complaints,
    ).toHaveLength(1);
    // Nhà vườn của chính phần đó không thấy khóa complaints, cả trong chi tiết lẫn ở bất kỳ chỗ nào.
    const artisanView = await orderOf(A.client);
    expect(JSON.stringify(artisanView)).not.toContain('complaints');
    expect(JSON.stringify(artisanView)).not.toContain(content);
    expect((await A.client.get('/api/admin/complaints')).status).toBe(403);
    expect((await x.client.get('/api/admin/complaints')).status).toBe(403);
    const artisanNotes = await ctx.database
      .getRepository(Notification)
      .findBy({ accountId: (await A.client.get('/api/auth/me')).body.user.id });
    expect(artisanNotes.some((n) => n.type.startsWith('complaint'))).toBe(false);
  });

  it('một phần chỉ có một phản ánh đang mở: gửi lần hai nhận 409, phần khác vẫn gửi được', async () => {
    const second = await complain(x, partA.id, 'Một phản ánh thứ hai về cùng phần này.');
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('COMPLAINT_OPEN');
    expect(second.body.message).toMatch(/đang chờ BQL xử lý/);
    expect(
      await ctx.database.getRepository(OrderComplaint).countBy({ allocationId: partA.id }),
    ).toBe(1);
    expect((await complain(x, partB.id, 'Phần của vườn B giao thiếu số lượng.')).status).toBe(201);
  });

  it('hai yêu cầu gửi đồng thời cho cùng một phần: đúng một phản ánh được tạo', async () => {
    const made = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 500,
      bids: [{ artisan: A, unitPrice: 3000, quantity: 500 }],
      lines: [{ bid: 0, quantity: 500 }],
    });
    const part = made.order.allocations[0];
    const results = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        complain(x, part.id, `Phản ánh đồng thời số ${i} về phần này.`),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(
      await ctx.database.getRepository(OrderComplaint).countBy({ allocationId: part.id }),
    ).toBe(1);
  });

  it('BQL xem danh sách theo trạng thái; đóng cần phản hồi, đúng phiên bản; khách thấy phản hồi và được báo', async () => {
    const open = await admin.get('/api/admin/complaints?status=open');
    expect(open.status).toBe(200);
    const row = open.body.items.find((c) => c.allocationId === partA.id);
    expect(row).toMatchObject({
      orderId: order.id,
      orderCode: expect.stringMatching(/^YC-/),
      status: 'open',
    });
    expect(row.artisanName).toBe('Vườn A');
    expect(
      (await admin.get('/api/admin/complaints?status=closed')).body.items.some(
        (c) => c.id === row.id,
      ),
    ).toBe(false);
    expect((await admin.get('/api/admin/complaints?status=bad')).status).toBe(422);
    // Thiếu phản hồi, phản hồi ngắn, thiếu phiên bản: 422.
    expect(
      (await admin.post(`/api/admin/complaints/${row.id}/close`, { version: row.version })).status,
    ).toBe(422);
    expect(
      (
        await admin.post(`/api/admin/complaints/${row.id}/close`, {
          version: row.version,
          reply: '  ',
        })
      ).status,
    ).toBe(422);
    expect(
      (await admin.post(`/api/admin/complaints/${row.id}/close`, { reply: 'Đã xử lý.' })).status,
    ).toBe(422);
    // Khách mua và nhà vườn không đóng được.
    expect(
      (
        await x.client.post(`/api/admin/complaints/${row.id}/close`, {
          version: row.version,
          reply: 'Tự đóng',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await A.client.post(`/api/admin/complaints/${row.id}/close`, {
          version: row.version,
          reply: 'Tự đóng',
        })
      ).status,
    ).toBe(403);
    // Sai phiên bản: 409 kèm dữ liệu hiện tại.
    const stale = await admin.post(`/api/admin/complaints/${row.id}/close`, {
      version: row.version + 5,
      reply: 'Đã xử lý.',
    });
    expect(stale.status).toBe(409);
    expect(stale.body.current.status).toBe('open');
    const closed = await admin.post(`/api/admin/complaints/${row.id}/close`, {
      version: row.version,
      reply: 'BQL đã liên hệ vườn A và sẽ đổi lô hoa khác.',
    });
    expect(closed.status).toBe(200);
    expect(closed.body).toMatchObject({ status: 'closed', version: row.version + 1 });
    const mine = (await orderOf(x.client)).allocations.find((a) => a.id === partA.id).complaints[0];
    expect(mine).toMatchObject({
      status: 'closed',
      reply: 'BQL đã liên hệ vườn A và sẽ đổi lô hoa khác.',
    });
    const note = await ctx.database
      .getRepository(Notification)
      .findOneBy({ accountId: x.id, type: 'complaint.closed' });
    expect(note).toMatchObject({ link: `/don-hang/${order.id}` });
    expect(
      (await admin.get('/api/admin/complaints?status=closed')).body.items.some(
        (c) => c.id === row.id,
      ),
    ).toBe(true);
    // Đóng lần hai: 409, không ghi đè phản hồi.
    const again = await admin.post(`/api/admin/complaints/${row.id}/close`, {
      version: closed.body.version,
      reply: 'Ghi đè phản hồi.',
    });
    expect(again.status).toBe(409);
    expect(
      (await ctx.database.getRepository(OrderComplaint).findOneByOrFail({ id: row.id })).reply,
    ).toMatch(/đổi lô hoa/);
    // Đã đóng thì khách gửi phản ánh mới được.
    expect(
      (await complain(x, partA.id, 'Phản ánh mới sau khi BQL đã đóng cái trước.')).status,
    ).toBe(201);
  });

  it('hai phiên BQL đóng cùng một phản ánh: một thành công, một 409', async () => {
    const made = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 300,
      bids: [{ artisan: B, unitPrice: 3000, quantity: 300 }],
      lines: [{ bid: 0, quantity: 300 }],
    });
    const created = await complain(
      x,
      made.order.allocations[0].id,
      'Phản ánh để hai BQL cùng đóng một lúc.',
    );
    const body = (reply) => ({ version: created.body.version, reply });
    const results = await Promise.all([
      admin.post(`/api/admin/complaints/${created.body.id}/close`, body('Phản hồi của BQL một.')),
      admin2.post(`/api/admin/complaints/${created.body.id}/close`, body('Phản hồi của BQL hai.')),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const row = await ctx.database
      .getRepository(OrderComplaint)
      .findOneByOrFail({ id: created.body.id });
    expect(row.version).toBe(created.body.version + 1);
    expect(
      await ctx.database
        .getRepository(Notification)
        .countBy({ accountId: x.id, type: 'complaint.closed', link: `/don-hang/${made.order.id}` }),
    ).toBe(1);
  });

  it('đơn đã giao vẫn phản ánh được và Delivered không bị chặn; đơn hoặc phần đã hủy thì 409', async () => {
    const made = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 200,
      bids: [
        { artisan: A, unitPrice: 3000, quantity: 100 },
        { artisan: B, unitPrice: 3100, quantity: 100 },
      ],
      lines: [
        { bid: 0, quantity: 100 },
        { bid: 1, quantity: 100 },
      ],
    });
    const [pa, pb] = [
      made.order.allocations.find((a) => a.artisan.slug === A.slug),
      made.order.allocations.find((a) => a.artisan.slug === B.slug),
    ];
    // Phản ánh trước khi giao: Delivered vẫn đạt được sau đó (QĐ-03).
    expect((await complain(x, pa.id, 'Phản ánh trước khi nhà vườn giao hàng.')).status).toBe(201);
    const today = new Date(ctx.clock.now().getTime() + 7 * 3600_000).toISOString().slice(0, 10);
    for (const [who, part] of [
      [A, pa],
      [B, pb],
    ]) {
      expect((await who.client.post(`/api/allocations/${part.id}/start`)).status).toBe(200);
      const done = await who.client.post(`/api/allocations/${part.id}/deliver`, {
        deliveredOn: today,
        deliveredQty: 100,
      });
      expect(done.status).toBe(200);
    }
    expect((await orderOf(x.client, made.order.id)).status).toBe('delivered');
    expect((await complain(x, pb.id, 'Phản ánh sau khi đơn đã giao đủ hàng.')).status).toBe(201);
    // Đơn đã hủy: không gửi được.
    const cancelled = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 100,
      bids: [{ artisan: A, unitPrice: 3000, quantity: 100 }],
      lines: [{ bid: 0, quantity: 100 }],
    });
    const cancelPart = cancelled.order.allocations[0];
    expect(
      (
        await admin.post(`/api/admin/orders/${cancelled.order.id}/cancel`, {
          reason: 'Hủy để thử phản ánh',
        })
      ).status,
    ).toBe(200);
    const refused = await complain(x, cancelPart.id);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('COMPLAINT_NOT_ALLOWED');
    // Phần đã hủy trong đơn còn hiệu lực.
    const partial = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 200,
      bids: [
        { artisan: A, unitPrice: 3000, quantity: 100 },
        { artisan: B, unitPrice: 3100, quantity: 100 },
      ],
      lines: [
        { bid: 0, quantity: 100 },
        { bid: 1, quantity: 100 },
      ],
    });
    const [qa, qb] = [
      partial.order.allocations.find((a) => a.artisan.slug === A.slug),
      partial.order.allocations.find((a) => a.artisan.slug === B.slug),
    ];
    expect(
      (
        await admin.post(`/api/admin/allocations/${qa.id}/cancel`, {
          reason: 'Vườn A không giao được',
        })
      ).status,
    ).toBe(200);
    expect((await complain(x, qa.id)).body.code).toBe('COMPLAINT_NOT_ALLOWED');
    expect((await complain(x, qb.id, 'Phần còn lại của vườn B vẫn gửi được.')).status).toBe(201);
  });
});
