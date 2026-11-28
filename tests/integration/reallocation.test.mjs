import { In } from 'typeorm';
import { COORDINATOR_ROLES } from '../../apps/api/dist/modules/auth/admin-roles.js';
import { resetRfqLimit } from './helpers.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  Client,
  adminClient,
  boot,
  day,
  makeArtisan,
  makeBuyer,
  makeHistoricalOrder,
  openRequest,
  placeBid,
} from './helpers.mjs';
import { Allocation, Order } from '../../apps/api/dist/modules/orders/order.entities.js';
import { Bid } from '../../apps/api/dist/modules/quotations/quotation.entities.js';
import { ReallocationProposal } from '../../apps/api/dist/modules/orders/reallocation.entity.js';
import { Notification } from '../../apps/api/dist/modules/notifications/notification.entity.js';
import { StatusHistory } from '../../apps/api/dist/common/history.js';
import { Account } from '../../apps/api/dist/modules/auth/account.entity.js';

/**
 * QT-PB-18 (Tùy chọn, QĐ-18): BQL chuyển số lượng giữa các nhà vườn của một đơn sau khi khách đã chấp nhận.
 * Chưa có tiêu chí NT trong SRS; các ca dưới đây là tiêu chí nghiệm thu của nhóm, ghi tại docs/features/orders.md.
 */
describe('Điều phối lại số lượng giữa các nhà vườn (QT-PB-18)', () => {
  let ctx;
  let admin;
  let admin2;
  let x;
  let y;
  let A;
  let B;
  let C;
  let D;
  let categoryId;
  const HOUR = 3600_000;
  const FULL = 'Đã điều phối sang nhà vườn khác';
  const part = (order, artisan) => order.allocations.find((a) => a.artisan.slug === artisan.slug);

  /** Đơn 1.000 cành: A 600 @3.000, B 400 @3.200 (B chào 500, nên còn nhận thêm 100), C chào 300 @2.800 nhưng không có phần. */
  const scenario = async (overrides = {}) => {
    const made = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 1000,
      bids: [
        { artisan: A, unitPrice: 3000, quantity: 600 },
        { artisan: B, unitPrice: 3200, quantity: 500 },
        { artisan: C, unitPrice: 2800, quantity: 300, ...overrides.c },
      ],
      lines: [
        { bid: 0, quantity: 600 },
        { bid: 1, quantity: 400 },
      ],
    });
    return {
      ...made,
      a: part(made.order, A),
      b: part(made.order, B),
      bidC: made.bidOf(C),
      bidB: made.bidOf(B),
      bidA: made.bidOf(A),
    };
  };
  const propose = (
    allocationId,
    bidId,
    quantity,
    reason = 'Vườn nguồn gặp sự cố, chuyển bớt cho vườn khác.',
    who = admin,
  ) =>
    who.post(`/api/admin/allocations/${allocationId}/reallocations`, { bidId, quantity, reason });
  const accept = (who, id, version) =>
    who.client.post(`/api/reallocations/${id}/accept`, { version });
  const decline = (who, id, version, reason) =>
    who.client.post(`/api/reallocations/${id}/decline`, { version, reason });
  const orderOf = async (who, id) => (await (who.client ?? who).get(`/api/orders/${id}`)).body;
  const state = async (orderId) => {
    const order = await ctx.database.getRepository(Order).findOneByOrFail({ id: orderId });
    const parts = await ctx.database.getRepository(Allocation).findBy({ orderId });
    return { order, parts, sum: parts.reduce((s, p) => s + p.quantity, 0) };
  };
  /** Bất biến QT-DT-06 sau mọi thao tác: số lượng đặt không đổi và tổng các phần (kể cả phần hủy) bằng số lượng đặt. */
  const invariant = async (orderId, ordered = 1000) => {
    const { order, sum, parts } = await state(orderId);
    expect(order.quantity).toBe(ordered);
    expect(sum).toBe(ordered);
    for (const p of parts)
      if (p.status === 'cancelled' && p.cancelReason === FULL) expect(p.quantity).toBe(0);
  };
  const noteTypes = async (who) => {
    const id = who.id ?? (await who.client.get('/api/auth/me')).body.user.id;
    return (await ctx.database.getRepository(Notification).findBy({ accountId: id })).map(
      (n) => n.type,
    );
  };
  const warp = async (target) => {
    ctx.clock.set(target);
    for (const who of [x, y, A, B, C, D]) {
      who.client = new Client(ctx.url);
      await who.client.login(who.email);
    }
    admin = await adminClient(ctx);
    admin2 = await adminClient(ctx);
  };

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    admin2 = await adminClient(ctx);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    x = await makeBuyer(ctx, 'x');
    y = await makeBuyer(ctx, 'y');
    A = await makeArtisan(ctx, admin, { name: 'Vườn A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn B' });
    C = await makeArtisan(ctx, admin, { name: 'Vườn C' });
    D = await makeArtisan(ctx, admin, { name: 'Vườn D' });
  });
  beforeEach(() => resetRfqLimit(ctx, x, y));

  afterAll(async () => ctx?.close());

  it('quyền: chỉ BQL lập và rút; chỉ nhà vườn nhận và khách mua của đơn xác nhận hoặc từ chối', async () => {
    const s = await scenario();
    for (const [who, status] of [
      [x.client, 403],
      [A.client, 403],
      [new Client(ctx.url), 401],
    ]) {
      expect((await propose(s.a.id, s.bidC.id, 10, undefined, who)).status).toBe(status);
      expect(
        (await who.get(`/api/admin/allocations/${s.a.id}/reallocation-candidates`)).status,
      ).toBe(status);
    }
    const created = await propose(s.a.id, s.bidC.id, 100);
    expect(created.status).toBe(201);
    const id = created.body.id;
    const v = created.body.version;
    // Nhà vườn khác, nhà vườn nguồn, khách mua khác, BQL, chưa đăng nhập: không xác nhận được.
    for (const who of [B, A, D, y, { client: admin }, { client: new Client(ctx.url) }]) {
      const status = who.client === admin || who.client.cookie === '' ? [401, 403] : [403];
      expect(status).toContain((await accept(who, id, v)).status);
      expect(status).toContain((await decline(who, id, v)).status);
    }
    expect(
      (await x.client.post(`/api/admin/reallocations/${id}/withdraw`, { version: v })).status,
    ).toBe(403);
    expect(
      (await C.client.post(`/api/admin/reallocations/${id}/withdraw`, { version: v })).status,
    ).toBe(403);
    expect(
      (await ctx.database.getRepository(ReallocationProposal).findOneByOrFail({ id })).status,
    ).toBe('pending');
    await invariant(s.order.id);
  });

  it('mọi lý do từ chối ở bước lập: nhà vườn nhận, số lượng, lý do, trạng thái đơn và phần', async () => {
    const s = await scenario();
    const other = await scenario();
    const field = async (result, name) => {
      expect(result.status, JSON.stringify(result.body)).toBe(422);
      expect(result.body.fields[name]).toBeDefined();
    };
    // Phần không tồn tại; chào giá không thuộc yêu cầu; chào giá không tồn tại; sai định dạng.
    expect((await propose('00000000-0000-4000-8000-000000000000', s.bidC.id, 10)).status).toBe(404);
    await field(await propose(s.a.id, other.bidC.id, 10), 'bidId');
    await field(await propose(s.a.id, '00000000-0000-4000-8000-000000000000', 10), 'bidId');
    await field(await propose(s.a.id, 'khong-phai-uuid', 10), 'bidId');
    // Chuyển cho chính nhà vườn đang giữ phần.
    await field(await propose(s.a.id, s.bidA.id, 10), 'bidId');
    // Số lượng: 0, âm, số lẻ, quá số lượng của phần, quá giới hạn chào giá của nhà vườn nhận.
    for (const quantity of [0, -3, 1.5, 'abc'])
      await field(await propose(s.a.id, s.bidC.id, quantity), 'quantity');
    const tooMuch = await propose(s.a.id, s.bidC.id, 301);
    await field(tooMuch, 'quantity');
    expect(tooMuch.body.fields.quantity[0]).toMatch(/tối đa 300/);
    await field(await propose(s.b.id, s.bidA.id, 401), 'quantity');
    // Lý do: thiếu, rỗng, quá ngắn, quá dài.
    for (const reason of [undefined, '', '  ', 'ab', 'x'.repeat(501)]) {
      const result = await admin.post(`/api/admin/allocations/${s.a.id}/reallocations`, {
        bidId: s.bidC.id,
        quantity: 10,
        reason,
      });
      await field(result, 'reason');
    }
    expect(
      await ctx.database.getRepository(ReallocationProposal).countBy({ orderId: s.order.id }),
    ).toBe(0);
    // Nhà vườn có chào giá bị rút: không dùng được. (Chào giá rút trước khi đơn tạo: bid.status = withdrawn.)
    const draft = await openRequest(ctx, x, categoryId, { quantity: 300 });
    await placeBid(ctx, A, draft.id, { quantity: 300 });
    await placeBid(ctx, B, draft.id, { quantity: 300 });
    await B.client.post(`/api/my/invitations/${draft.id}/withdraw`);
    const detail = (await x.client.get(`/api/quotation-requests/${draft.id}`)).body;
    const bidA = detail.bids.find((b) => b.artisan.slug === A.slug);
    expect(
      (
        await x.client.post(`/api/quotation-requests/${draft.id}/accept-bid`, {
          bidId: bidA.id,
          bidVersion: bidA.version,
        })
      ).status,
    ).toBe(200);
    const orderId = (await x.client.get(`/api/quotation-requests/${draft.id}`)).body.orderId;
    const small = await orderOf(x, orderId);
    const withdrawn = await ctx.database
      .getRepository(Bid)
      .findOneByOrFail({ requestId: draft.id, artisanId: B.profileId });
    expect(withdrawn.status).toBe('withdrawn');
    await field(await propose(small.allocations[0].id, withdrawn.id, 10), 'bidId');
    // Đơn đã hủy; phần đã giao; phần đã hủy.
    const cancelled = await scenario();
    expect(
      (
        await admin.post(`/api/admin/orders/${cancelled.order.id}/cancel`, {
          reason: 'Hủy để thử điều phối lại',
        })
      ).status,
    ).toBe(200);
    const closed = await propose(cancelled.a.id, cancelled.bidC.id, 10);
    expect(closed.status).toBe(409);
    expect(closed.body.code).toBe('ORDER_CLOSED');
    const delivered = await scenario();
    const today = day(ctx.clock, 0);
    expect((await A.client.post(`/api/allocations/${delivered.a.id}/start`)).status).toBe(200);
    expect(
      (
        await A.client.post(`/api/allocations/${delivered.a.id}/deliver`, {
          deliveredOn: today,
          deliveredQty: 600,
        })
      ).status,
    ).toBe(200);
    const done = await propose(delivered.a.id, delivered.bidC.id, 10);
    expect(done.status).toBe(409);
    expect(done.body.code).toBe('ALLOCATION_NOT_REALLOCATABLE');
    const partCancelled = await scenario();
    expect(
      (
        await admin.post(`/api/admin/allocations/${partCancelled.b.id}/cancel`, {
          reason: 'Vườn B không giao được',
        })
      ).status,
    ).toBe(200);
    expect((await propose(partCancelled.b.id, partCancelled.bidC.id, 10)).body.code).toBe(
      'ALLOCATION_NOT_REALLOCATABLE',
    );
    // Nhà vườn bị tạm khóa không nhận được.
    const suspended = await scenario();
    const accountId = (await C.client.get('/api/auth/me')).body.user.id;
    expect(
      (await admin.post(`/api/admin/accounts/${accountId}/suspend`, { reason: 'Thử tạm khóa' }))
        .status,
    ).toBe(200);
    await field(await propose(suspended.a.id, suspended.bidC.id, 10), 'bidId');
    expect(
      (
        await admin.get(`/api/admin/allocations/${suspended.a.id}/reallocation-candidates`)
      ).body.items.some((i) => i.artisan.slug === C.slug),
    ).toBe(false);
    await admin.post(`/api/admin/accounts/${accountId}/unsuspend`);
    await C.client.login(C.email);
    expect((await propose(suspended.a.id, suspended.bidC.id, 10)).status).toBe(201);
    await invariant(s.order.id);
  });

  it('ứng viên: chỉ nhà vườn đã chào giá, đủ điều kiện, loại chính vườn nguồn; kèm số lượng tối đa theo mọi phần đang giữ', async () => {
    const s = await scenario();
    const list = (await admin.get(`/api/admin/allocations/${s.a.id}/reallocation-candidates`)).body;
    expect(list).toMatchObject({ eligible: true, quantity: 600, unitPrice: 3000 });
    const bySlug = Object.fromEntries(list.items.map((i) => [i.artisan.slug, i]));
    expect(Object.keys(bySlug).sort()).toEqual([B.slug, C.slug].sort());
    expect(bySlug[B.slug]).toMatchObject({
      unitPrice: 3200,
      bidQuantity: 500,
      held: 400,
      maxQuantity: 100,
    });
    expect(bySlug[C.slug]).toMatchObject({
      unitPrice: 2800,
      bidQuantity: 300,
      held: 0,
      maxQuantity: 300,
    });
    // Nhà vườn không chào giá (D) không có mặt; phần đã giao không có ứng viên.
    expect(list.items.some((i) => i.artisan.slug === D.slug)).toBe(false);
    await A.client.post(`/api/allocations/${s.a.id}/start`);
    await A.client.post(`/api/allocations/${s.a.id}/deliver`, {
      deliveredOn: day(ctx.clock, 0),
      deliveredQty: 600,
    });
    const after = (await admin.get(`/api/admin/allocations/${s.a.id}/reallocation-candidates`))
      .body;
    expect(after).toMatchObject({ eligible: false, items: [] });
  });

  it('giới hạn của nhà vườn nhận tính trên mọi phần họ giữ, kể cả phần mới có từ lần điều phối trước (QT-DT-06)', async () => {
    const s = await scenario();
    // B giữ 400 trong đơn, đã chào 500: tối đa 100.
    const over = await propose(s.a.id, s.bidB.id, 101);
    expect(over.status).toBe(422);
    expect(over.body.fields.quantity[0]).toMatch(/tối đa 100/);
    const first = await propose(s.a.id, s.bidB.id, 60);
    expect(first.status).toBe(201);
    expect((await accept(B, first.body.id, first.body.version)).status).toBe(200); // B đồng ý; giá B cao hơn nên chờ khách
    const pending = await ctx.database
      .getRepository(ReallocationProposal)
      .findOneByOrFail({ id: first.body.id });
    expect(pending.buyerRequired).toBe(true);
    const buyerView = await orderOf(x, s.order.id);
    const prop = buyerView.reallocations[0];
    expect((await accept(x, prop.id, prop.version)).status).toBe(200);
    // B nay giữ 460: còn nhận thêm tối đa 40 từ một phần khác.
    expect(
      (await state(s.order.id)).parts
        .filter((p) => p.artisanId === B.profileId && p.status !== 'cancelled')
        .reduce((n, p) => n + p.quantity, 0),
    ).toBe(460);
    const second = await propose(s.a.id, s.bidB.id, 41);
    expect(second.status).toBe(422);
    expect(second.body.fields.quantity[0]).toMatch(/tối đa 40/);
    expect((await propose(s.a.id, s.bidB.id, 40)).status).toBe(201);
    await invariant(s.order.id);
  });

  it('nhà vườn nhận xác nhận là đủ khi tổng giá trị không tăng; khách mua không xác nhận hay từ chối được; áp dụng đúng', async () => {
    const s = await scenario();
    const before = await state(s.order.id);
    const created = await propose(s.a.id, s.bidC.id, 200);
    expect(created.body).toMatchObject({
      status: 'pending',
      quantity: 200,
      unitPrice: 2800,
      buyerRequired: false,
      valueDelta: -40000,
    });
    expect(created.body.receiver.slug).toBe(C.slug);
    // Thông báo: nhà vườn nhận được báo; khách mua chưa cần biết vì không phải xác nhận.
    expect(await noteTypes(C)).toContain('reallocation.proposed');
    const buyerNotesBefore = (await noteTypes(x)).filter((t) =>
      t.startsWith('reallocation'),
    ).length;
    // Bảng việc cần làm của nhà vườn nhận thấy đề nghị; nhà vườn khác không.
    const work = (await C.client.get('/api/my/work')).body.reallocations;
    expect(work.total).toBeGreaterThanOrEqual(1);
    const mine = (await C.client.get('/api/my/reallocations')).body;
    const view = mine.items.find((i) => i.id === created.body.id);
    expect(Object.keys(view).sort()).toEqual(
      [
        'buyerConfirmedAt',
        'committedOn',
        'createdAt',
        'decidedAt',
        'id',
        'orderId',
        'quantity',
        'receiverConfirmedAt',
        'requestCode',
        'requestTitle',
        'status',
        'unit',
        'unitPrice',
        'version',
      ].sort(),
    );
    expect(
      (await B.client.get('/api/my/reallocations')).body.items.some(
        (i) => i.id === created.body.id,
      ),
    ).toBe(false);
    // Khách mua không cần xác nhận.
    expect((await accept(x, created.body.id, created.body.version)).body.code).toBe(
      'BUYER_NOT_REQUIRED',
    );
    expect((await decline(x, created.body.id, created.body.version)).body.code).toBe(
      'BUYER_NOT_REQUIRED',
    );
    // Sai phiên bản bị từ chối, không đổi gì.
    const stale = await accept(C, created.body.id, created.body.version + 3);
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('REALLOCATION_CHANGED');
    expect(Object.keys(stale.body.current)).not.toContain('reason');
    expect((await state(s.order.id)).sum).toBe(before.sum);
    const done = await accept(C, created.body.id, created.body.version);
    expect(done.status).toBe(200);
    const after = await state(s.order.id);
    const source = after.parts.find((p) => p.id === s.a.id);
    const received = after.parts.find((p) => p.artisanId === C.profileId);
    expect(source).toMatchObject({ quantity: 400, status: 'pending' });
    expect(received).toMatchObject({
      quantity: 200,
      unitPrice: 2800,
      status: 'pending',
      bidId: s.bidC.id,
    });
    expect(received.committedOn).toBe(s.bidC.deliverableOn ?? received.committedOn);
    expect(after.order.totalValue).toBe(before.order.totalValue - 40000);
    expect(after.order.quantity).toBe(before.order.quantity);
    await invariant(s.order.id);
    expect((await ctx.database.getRepository(Bid).findOneByOrFail({ id: s.bidC.id })).status).toBe(
      'chosen',
    );
    const row = await ctx.database
      .getRepository(ReallocationProposal)
      .findOneByOrFail({ id: created.body.id });
    expect(row).toMatchObject({ status: 'applied', appliedAllocationId: received.id });
    // Chi tiết đơn: khách mua và BQL thấy dòng lịch sử kèm lý do; nhà vườn không có khóa này.
    const buyerView = await orderOf(x, s.order.id);
    const line = buyerView.reallocations.find((r) => r.id === created.body.id);
    expect(line).toMatchObject({
      status: 'applied',
      quantity: 200,
      unitPrice: 2800,
      reason: 'Vườn nguồn gặp sự cố, chuyển bớt cho vườn khác.',
    });
    expect(line.source.name).toBe('Vườn A');
    expect(line.receiver.name).toBe('Vườn C');
    // Khách mua không thấy thêm thông tin chào giá nào ngoài giá của phần mới.
    for (const leaked of ['bidQuantity', 'validUntil', 'note', 'bidId', 'receiverBidId'])
      expect(Object.keys(line)).not.toContain(leaked);
    expect(buyerView.totalValue).toBe(after.order.totalValue);
    expect(buyerView.orderQuantity).toBe(1000);
    const adminView = await orderOf(admin, s.order.id);
    expect(adminView.reallocations).toHaveLength(1);
    for (const who of [A, C])
      expect(Object.keys(await orderOf(who, s.order.id))).not.toContain('reallocations');
    expect(JSON.stringify(await orderOf(C, s.order.id))).not.toContain('Vườn nguồn gặp sự cố');
    // Nhà vườn nhận thấy phần mới của mình; nhà vườn nguồn thấy phần giảm còn 400; đề nghị không còn trong việc chờ.
    expect((await orderOf(C, s.order.id)).allocations.map((a) => a.quantity)).toEqual([200]);
    expect((await orderOf(A, s.order.id)).allocations.map((a) => a.quantity)).toEqual([400]);
    expect(
      (await C.client.get('/api/my/reallocations')).body.items.some(
        (i) => i.id === created.body.id,
      ),
    ).toBe(false);
    // Thông báo khi áp dụng: khách mua, nhà vườn nguồn, nhà vườn nhận.
    expect(await noteTypes(x)).toContain('reallocation.applied');
    expect(await noteTypes(A)).toContain('reallocation.source');
    expect(await noteTypes(C)).toContain('reallocation.receiver');
    expect((await noteTypes(x)).filter((t) => t.startsWith('reallocation')).length).toBe(
      buyerNotesBefore + 1,
    );
    // Xác nhận lần hai: đề nghị đã kết thúc.
    expect((await accept(C, created.body.id, done.body.version)).status).toBe(409);
  });

  it('khi tổng giá trị tăng khách mua cũng phải xác nhận, theo thứ tự nào cũng được; chưa đủ thì chưa áp dụng', async () => {
    // Nhà vườn nhận xác nhận trước.
    const s = await scenario();
    const before = await state(s.order.id);
    const created = await propose(s.a.id, s.bidB.id, 50);
    expect(created.body).toMatchObject({ buyerRequired: true, valueDelta: 10000 });
    expect(await noteTypes(x)).toContain('reallocation.needs_buyer');
    const list = (await x.client.get('/api/orders')).body.items.find((o) => o.id === s.order.id);
    expect(list.awaitingBuyer).toBe(true);
    const receiverFirst = await accept(B, created.body.id, created.body.version);
    expect(receiverFirst.status).toBe(200);
    expect((await state(s.order.id)).sum).toBe(before.sum);
    expect((await state(s.order.id)).parts.find((p) => p.id === s.a.id).quantity).toBe(600);
    const waiting = (await orderOf(x, s.order.id)).reallocations[0];
    expect(waiting).toMatchObject({ status: 'pending', buyerRequired: true });
    expect(waiting.receiverConfirmedAt).not.toBeNull();
    expect((await accept(x, waiting.id, waiting.version)).status).toBe(200);
    const after = await state(s.order.id);
    expect(
      after.parts
        .filter((p) => p.artisanId === B.profileId)
        .map((p) => p.quantity)
        .sort((m, n) => m - n),
    ).toEqual([50, 400]);
    expect(after.order.totalValue).toBe(before.order.totalValue + 10000);
    await invariant(s.order.id);
    expect(
      (await x.client.get('/api/orders')).body.items.find((o) => o.id === s.order.id).awaitingBuyer,
    ).toBe(false);
    // Khách mua xác nhận trước.
    const t = await scenario();
    const second = await propose(t.a.id, t.bidB.id, 50);
    expect((await accept(x, second.body.id, second.body.version)).status).toBe(200);
    expect((await state(t.order.id)).parts.find((p) => p.id === t.a.id).quantity).toBe(600);
    const mine = (await B.client.get('/api/my/reallocations')).body.items.find(
      (i) => i.id === second.body.id,
    );
    expect((await accept(B, mine.id, mine.version)).status).toBe(200);
    expect((await state(t.order.id)).parts.find((p) => p.id === t.a.id).quantity).toBe(550);
    await invariant(t.order.id);
  });

  it('từ chối: nhà vườn nhận hoặc khách mua từ chối (lý do tùy chọn) thì đề nghị Bị từ chối và không đổi gì; BQL được báo', async () => {
    const s = await scenario();
    const before = await state(s.order.id);
    const one = await propose(s.a.id, s.bidC.id, 100);
    const declined = await decline(C, one.body.id, one.body.version);
    expect(declined.status).toBe(200);
    const row = await ctx.database
      .getRepository(ReallocationProposal)
      .findOneByOrFail({ id: one.body.id });
    expect(row).toMatchObject({ status: 'declined', declinedBy: 'receiver', declineReason: null });
    expect(
      await noteTypes({ client: admin, id: (await admin.get('/api/auth/me')).body.user.id }),
    ).toContain('reallocation.declined');
    expect((await accept(C, one.body.id, declined.body.version)).status).toBe(409);
    // Sau khi bị từ chối có thể lập đề nghị mới cho cùng phần.
    const two = await propose(s.a.id, s.bidB.id, 50);
    expect(two.status).toBe(201);
    const byBuyer = await decline(
      x,
      two.body.id,
      two.body.version,
      'Giá cao hơn, tôi không đồng ý.',
    );
    expect(byBuyer.status).toBe(200);
    expect(
      await ctx.database.getRepository(ReallocationProposal).findOneByOrFail({ id: two.body.id }),
    ).toMatchObject({
      status: 'declined',
      declinedBy: 'buyer',
      declineReason: 'Giá cao hơn, tôi không đồng ý.',
    });
    const after = await state(s.order.id);
    expect(after.parts.map((p) => `${p.id}:${p.quantity}:${p.status}`).sort()).toEqual(
      before.parts.map((p) => `${p.id}:${p.quantity}:${p.status}`).sort(),
    );
    expect(after.order.totalValue).toBe(before.order.totalValue);
    await invariant(s.order.id);
  });

  it('chuyển toàn bộ: phần nguồn Đã hủy với lý do cố định, số lượng 0, không tính là thiếu; trạng thái đơn tổng hợp lại', async () => {
    const s = await scenario({ c: { quantity: 700 } });
    const before = await state(s.order.id);
    const created = await propose(s.a.id, s.bidC.id, 600);
    expect((await accept(C, created.body.id, created.body.version)).status).toBe(200);
    const after = await state(s.order.id);
    expect(after.parts.find((p) => p.id === s.a.id)).toMatchObject({
      quantity: 0,
      status: 'cancelled',
      cancelReason: FULL,
    });
    expect(after.order.totalValue).toBe(before.order.totalValue - 600 * 200);
    await invariant(s.order.id);
    const view = await orderOf(x, s.order.id);
    expect(view.missingQty).toBe(0);
    expect(view.cancelledParts).toBe(1);
    expect(view.partsTotal).toBe(2); // phần B và phần mới của C
    expect(view.status).toBe('accepted');
    // Phần nguồn đã hủy không điều phối lại được nữa; nhà vườn nguồn không bắt đầu được.
    expect((await propose(s.a.id, s.bidC.id, 1)).body.code).toBe('ALLOCATION_NOT_REALLOCATABLE');
    expect((await A.client.post(`/api/allocations/${s.a.id}/start`)).status).toBe(409);
    // Phần nguồn đang sản xuất chuyển hết: đơn vẫn In Production, không lùi.
    const t = await scenario({ c: { quantity: 700 } });
    expect((await A.client.post(`/api/allocations/${t.a.id}/start`)).status).toBe(200);
    expect((await orderOf(x, t.order.id)).status).toBe('in_production');
    const moved = await propose(t.a.id, t.bidC.id, 600);
    expect((await accept(C, moved.body.id, moved.body.version)).status).toBe(200);
    expect((await orderOf(x, t.order.id)).status).toBe('in_production');
    await invariant(t.order.id);
    // Phần nhận (Chờ bắt đầu) làm tiếp và giao được như mọi phần khác; đơn Delivered khi mọi phần chưa hủy đã giao.
    const received = (await orderOf(C, t.order.id)).allocations[0];
    expect((await C.client.post(`/api/allocations/${received.id}/start`)).status).toBe(200);
    expect(
      (
        await C.client.post(`/api/allocations/${received.id}/deliver`, {
          deliveredOn: day(ctx.clock, 0),
          deliveredQty: 600,
        })
      ).status,
    ).toBe(200);
    const bPart = part(t.order, B);
    await B.client.post(`/api/allocations/${bPart.id}/start`);
    await B.client.post(`/api/allocations/${bPart.id}/deliver`, {
      deliveredOn: day(ctx.clock, 0),
      deliveredQty: 400,
    });
    expect((await orderOf(x, t.order.id)).status).toBe('delivered');
  });

  it('BQL rút đề nghị; hai BQL lập đề nghị cho cùng một phần chỉ một thành công; hai BQL cùng rút chỉ một thành công', async () => {
    const s = await scenario();
    const created = await propose(s.a.id, s.bidC.id, 100);
    expect(
      (
        await x.client.post(`/api/admin/reallocations/${created.body.id}/withdraw`, {
          version: created.body.version,
        })
      ).status,
    ).toBe(403);
    const dup = await propose(s.a.id, s.bidB.id, 10);
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('REALLOCATION_OPEN');
    expect(
      (
        await admin.post(`/api/admin/reallocations/${created.body.id}/withdraw`, {
          version: created.body.version + 1,
        })
      ).status,
    ).toBe(409);
    const withdrawn = await admin.post(`/api/admin/reallocations/${created.body.id}/withdraw`, {
      version: created.body.version,
    });
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.status).toBe('withdrawn');
    expect(await noteTypes(C)).toContain('reallocation.withdrawn');
    expect((await accept(C, created.body.id, created.body.version + 1)).status).toBe(409);
    expect(
      (
        await admin.post(`/api/admin/reallocations/${created.body.id}/withdraw`, {
          version: withdrawn.body.version,
        })
      ).status,
    ).toBe(409);
    // Hai phiên BQL lập đồng thời.
    const race = await Promise.all([
      propose(s.a.id, s.bidC.id, 50, 'Phiên một', admin),
      propose(s.a.id, s.bidB.id, 50, 'Phiên hai', admin2),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(
      await ctx.database
        .getRepository(ReallocationProposal)
        .countBy({ sourceAllocationId: s.a.id, status: 'pending' }),
    ).toBe(1);
    // Hai phiên BQL cùng rút.
    const winner = race.find((r) => r.status === 201).body;
    const both = await Promise.all([
      admin.post(`/api/admin/reallocations/${winner.id}/withdraw`, { version: winner.version }),
      admin2.post(`/api/admin/reallocations/${winner.id}/withdraw`, { version: winner.version }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    await invariant(s.order.id);
  });

  it('hết hiệu lực: phần nguồn đã giao hoặc bị hủy, đơn bị hủy, chào giá của nhà vườn nhận quá hạn trước khi áp dụng', async () => {
    const expiredOf = async (id) =>
      ctx.database.getRepository(ReallocationProposal).findOneByOrFail({ id });
    // Phần nguồn đã giao.
    const a = await scenario();
    const p1 = await propose(a.a.id, a.bidC.id, 100);
    await A.client.post(`/api/allocations/${a.a.id}/start`);
    expect(
      (
        await A.client.post(`/api/allocations/${a.a.id}/deliver`, {
          deliveredOn: day(ctx.clock, 0),
          deliveredQty: 600,
        })
      ).status,
    ).toBe(200);
    expect(await expiredOf(p1.body.id)).toMatchObject({
      status: 'expired',
      expiredReason: expect.stringMatching(/đã được giao/),
    });
    const late = await accept(C, p1.body.id, p1.body.version);
    expect(late.status).toBe(409);
    expect((await state(a.order.id)).parts.find((p) => p.id === a.a.id).quantity).toBe(600);
    // Phần nguồn bị BQL hủy.
    const b = await scenario();
    const p2 = await propose(b.a.id, b.bidC.id, 100);
    expect(
      (
        await admin.post(`/api/admin/allocations/${b.a.id}/cancel`, {
          reason: 'Vườn A không giao được',
        })
      ).status,
    ).toBe(200);
    expect(await expiredOf(p2.body.id)).toMatchObject({
      status: 'expired',
      expiredReason: expect.stringMatching(/bị hủy/),
    });
    // Đơn bị hủy.
    const c = await scenario();
    const p3 = await propose(c.a.id, c.bidC.id, 100);
    expect(
      (await admin.post(`/api/admin/orders/${c.order.id}/cancel`, { reason: 'Hủy cả đơn' })).status,
    ).toBe(200);
    expect(await expiredOf(p3.body.id)).toMatchObject({
      status: 'expired',
      expiredReason: expect.stringMatching(/bị hủy/),
    });
    expect((await accept(C, p3.body.id, p3.body.version)).status).toBe(409);
    // Chào giá của nhà vườn nhận quá hạn trước khi áp dụng: lần xác nhận bị từ chối và đề nghị được ghi là Hết hiệu lực.
    const d = await scenario();
    const p4 = await propose(d.a.id, d.bidC.id, 100);
    const p5orders = await scenario();
    const p5 = await propose(p5orders.a.id, p5orders.bidC.id, 100);
    await warp(new Date(ctx.clock.now().getTime() + 26 * 24 * HOUR));
    const lapsed = await accept(C, p4.body.id, p4.body.version);
    expect(lapsed.status).toBe(409);
    expect(lapsed.body.code).toBe('REALLOCATION_LAPSED');
    expect(await expiredOf(p4.body.id)).toMatchObject({
      status: 'expired',
      expiredReason: expect.stringMatching(/thời hạn hiệu lực/),
    });
    expect(Object.keys(lapsed.body.current)).not.toContain('reason');
    expect((await state(d.order.id)).parts.find((p) => p.id === d.a.id).quantity).toBe(600);
    // Đề nghị còn lại chỉ hết hiệu lực khi worker chạy, dù chưa có lệnh nào trên đơn.
    await ctx.sweep();
    const seen = (await orderOf(admin, p5orders.order.id)).reallocations.find(
      (r) => r.id === p5.body.id,
    );
    expect(seen.status).toBe('expired');
    expect(
      (await C.client.get('/api/my/reallocations')).body.items.some((i) => i.id === p5.body.id),
    ).toBe(false);
    // Lập mới với chào giá quá hạn bị từ chối.
    const rejected = await propose(d.a.id, d.bidC.id, 10);
    expect(rejected.status).toBe(422);
    expect(rejected.body.fields.bidId).toBeDefined();
    await warp(new Date(ctx.clock.now().getTime() - 26 * 24 * HOUR));
  });

  it('CT-09: hủy cả đơn làm hết hiệu lực mọi đề nghị đang chờ và báo ngay cho khách mua và nhà vườn nhận', async () => {
    const s = await scenario();
    const other = await scenario();
    const first = await propose(s.a.id, s.bidC.id, 50);
    const second = await propose(s.b.id, s.bidC.id, 50);
    const unrelated = await propose(other.a.id, other.bidC.id, 50);
    expect([first.status, second.status, unrelated.status]).toEqual([201, 201, 201]);
    const countNotices = async (accountId, link) =>
      ctx.database.getRepository(Notification).countBy({
        accountId,
        link,
        type: 'reallocation.expired',
        body: 'Đơn hàng đã bị hủy.',
      });
    const receiverId = (await C.client.get('/api/auth/me')).body.user.id;
    const before = await countNotices(receiverId, '/quan-ly/phan-viec');
    const cancelled = await admin.post(`/api/admin/orders/${s.order.id}/cancel`, {
      reason: 'Hủy cả đơn theo yêu cầu khách mua.',
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
    const proposals = ctx.database.getRepository(ReallocationProposal);
    for (const { body } of [first, second]) {
      // Lý do riêng của CT-09 xác nhận đề nghị đã hết hiệu lực trước bước đọc chi tiết đơn.
      expect(await proposals.findOneByOrFail({ id: body.id })).toMatchObject({
        status: 'expired',
        expiredReason: 'Đơn hàng đã bị hủy.',
        version: body.version + 1,
      });
    }
    expect(await proposals.findOneByOrFail({ id: unrelated.body.id })).toMatchObject({
      status: 'pending',
    });
    expect(await countNotices(x.id, `/don-hang/${s.order.id}`)).toBe(2);
    expect(await countNotices(receiverId, '/quan-ly/phan-viec')).toBe(before + 2);
    expect((await accept(C, first.body.id, first.body.version)).status).toBe(409);
    await invariant(s.order.id);
  });

  it('TC: xác nhận tranh với nhà vườn nguồn ghi nhận đã giao, bên nào ghi trước thắng và bên sau đọc lại phần đã đổi', async () => {
    const outcomes = new Set();
    for (let round = 0; round < 6; round++) {
      const made = await makeHistoricalOrder(ctx, {
        admin,
        buyer: x,
        categoryId,
        quantity: 400,
        bids: [
          { artisan: A, unitPrice: 3000, quantity: 400 },
          { artisan: C, unitPrice: 2800, quantity: 400 },
        ],
        lines: [{ bid: 0, quantity: 400 }],
      });
      const source = made.order.allocations[0];
      expect((await A.client.post(`/api/allocations/${source.id}/start`)).status).toBe(200);
      const proposal = await propose(source.id, made.bidOf(C).id, 100);
      expect(proposal.status).toBe(201);
      const [confirm, deliver] = await Promise.all([
        accept(C, proposal.body.id, proposal.body.version),
        A.client.post(`/api/allocations/${source.id}/deliver`, {
          deliveredOn: day(ctx.clock, 0),
          deliveredQty: 400,
        }),
      ]);
      const row = await ctx.database
        .getRepository(ReallocationProposal)
        .findOneByOrFail({ id: proposal.body.id });
      const { parts } = await state(made.order.id);
      const src = parts.find((p) => p.id === source.id);
      if (deliver.status === 200) {
        // Giao trước: phần nguồn Đã giao đủ 400, đề nghị hết hiệu lực, xác nhận bị từ chối.
        outcomes.add('deliver-first');
        expect(confirm.status).toBe(409);
        expect(row.status).toBe('expired');
        expect(src).toMatchObject({ status: 'delivered', quantity: 400, deliveredQty: 400 });
        expect(parts).toHaveLength(1);
      } else {
        // Xác nhận trước: phần nguồn còn 300 và lần giao 400 bị từ chối vì vượt số lượng đã đổi.
        outcomes.add('confirm-first');
        expect(confirm.status).toBe(200);
        expect(deliver.status).toBe(422);
        expect(row.status).toBe('applied');
        expect(src).toMatchObject({ status: 'in_production', quantity: 300 });
        expect(parts.find((p) => p.artisanId === C.profileId).quantity).toBe(100);
      }
      await invariant(made.order.id, 400);
    }
    expect(outcomes.size).toBeGreaterThanOrEqual(1);
  });

  it('hai thứ tự xác định của cuộc đua xác nhận và giao: mỗi thứ tự cho đúng một kết quả, nhất quán', async () => {
    const build = async () => {
      const made = await makeHistoricalOrder(ctx, {
        admin,
        buyer: x,
        categoryId,
        quantity: 400,
        bids: [
          { artisan: A, unitPrice: 3000, quantity: 400 },
          { artisan: C, unitPrice: 2800, quantity: 400 },
        ],
        lines: [{ bid: 0, quantity: 400 }],
      });
      const source = made.order.allocations[0];
      await A.client.post(`/api/allocations/${source.id}/start`);
      const proposal = await propose(source.id, made.bidOf(C).id, 100);
      return { made, source, proposal };
    };
    const today = day(ctx.clock, 0);
    // Xác nhận trước: phần nguồn còn 300, giao 400 bị từ chối, giao 300 được; đơn vẫn đủ 400 qua phần của C.
    const first = await build();
    expect((await accept(C, first.proposal.body.id, first.proposal.body.version)).status).toBe(200);
    const tooMany = await A.client.post(`/api/allocations/${first.source.id}/deliver`, {
      deliveredOn: today,
      deliveredQty: 400,
    });
    expect(tooMany.status).toBe(422);
    expect(
      (
        await A.client.post(`/api/allocations/${first.source.id}/deliver`, {
          deliveredOn: today,
          deliveredQty: 300,
        })
      ).status,
    ).toBe(200);
    expect((await orderOf(x, first.made.order.id)).status).toBe('in_production');
    await invariant(first.made.order.id, 400);
    // Giao trước: đề nghị hết hiệu lực ngay lúc giao, xác nhận sau bị từ chối và số lượng phần nguồn giữ nguyên.
    const second = await build();
    expect(
      (
        await A.client.post(`/api/allocations/${second.source.id}/deliver`, {
          deliveredOn: today,
          deliveredQty: 400,
        })
      ).status,
    ).toBe(200);
    const late = await accept(C, second.proposal.body.id, second.proposal.body.version);
    expect(late.status).toBe(409);
    expect((await state(second.made.order.id)).parts).toHaveLength(1);
    expect((await orderOf(x, second.made.order.id)).status).toBe('delivered');
    await invariant(second.made.order.id, 400);
  });

  it('thao tác lặp: hai lần xác nhận cùng lúc chỉ tạo đúng một phần mới; xác nhận của hai bên tranh nhau không áp dụng hai lần', async () => {
    const s = await scenario();
    const created = await propose(s.a.id, s.bidC.id, 100);
    const twice = await Promise.all([
      accept(C, created.body.id, created.body.version),
      accept(C, created.body.id, created.body.version),
    ]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await state(s.order.id)).parts.filter((p) => p.artisanId === C.profileId)).toHaveLength(
      1,
    );
    await invariant(s.order.id);
    // Hai bên cùng xác nhận khi cần cả hai: không bao giờ áp dụng quá một lần.
    for (let round = 0; round < 4; round++) {
      const t = await scenario();
      const p = await propose(t.a.id, t.bidB.id, 20);
      const both = await Promise.all([
        accept(B, p.body.id, p.body.version),
        accept(x, p.body.id, p.body.version),
      ]);
      expect(both.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
      let row = await ctx.database
        .getRepository(ReallocationProposal)
        .findOneByOrFail({ id: p.body.id });
      if (row.status === 'pending') {
        // Bên thua phiên bản đọc lại rồi xác nhận tiếp.
        const mine = (await B.client.get('/api/my/reallocations')).body.items.find(
          (i) => i.id === p.body.id,
        );
        if (mine) expect((await accept(B, mine.id, mine.version)).status).toBe(200);
        else {
          const detail = (await orderOf(x, t.order.id)).reallocations[0];
          expect((await accept(x, detail.id, detail.version)).status).toBe(200);
        }
        row = await ctx.database
          .getRepository(ReallocationProposal)
          .findOneByOrFail({ id: p.body.id });
      }
      expect(row.status).toBe('applied');
      expect(
        (await state(t.order.id)).parts.filter((q) => q.artisanId === B.profileId),
      ).toHaveLength(2);
      await invariant(t.order.id);
    }
  });

  it('hai đề nghị cho cùng nhà vườn nhận: đề nghị áp dụng sau bị từ chối nếu vượt giới hạn đã chào, không vượt số lượng chào', async () => {
    const s = await scenario();
    const one = await propose(s.a.id, s.bidC.id, 200);
    const two = await propose(s.b.id, s.bidC.id, 200); // mỗi đề nghị riêng lẻ hợp lệ (C còn 300)
    expect(two.status).toBe(201);
    expect((await accept(C, one.body.id, one.body.version)).status).toBe(200);
    const second = await accept(C, two.body.id, two.body.version);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('REALLOCATION_LAPSED');
    expect(
      await ctx.database.getRepository(ReallocationProposal).findOneByOrFail({ id: two.body.id }),
    ).toMatchObject({ status: 'expired' });
    const held = (await state(s.order.id)).parts
      .filter((p) => p.artisanId === C.profileId && p.status !== 'cancelled')
      .reduce((n, p) => n + p.quantity, 0);
    expect(held).toBe(200);
    expect(held).toBeLessThanOrEqual(300);
    await invariant(s.order.id);
  });

  it('vòng đời hết hiệu lực: worker xóa nhãn "Đến lượt bạn" trước khi đọc danh sách, lệnh muộn bị 409, lịch sử/thông báo chỉ ghi một lần', async () => {
    const s = await scenario();
    // Đề nghị tăng giá (B: 3.200 > A: 3.000) nên khách mua phải xác nhận (buyerRequired: true).
    const created = await propose(s.a.id, s.bidB.id, 50);
    expect(created.status).toBe(201);
    expect(created.body.buyerRequired).toBe(true);

    const beforeList = (await x.client.get('/api/orders?pageSize=50')).body.items.find(
      (o) => o.id === s.order.id,
    );
    expect(beforeList.awaitingBuyer).toBe(true);

    const adminAccounts = await ctx.database
      .getRepository(Account)
      .findBy({ role: In(COORDINATOR_ROLES), status: 'active' });
    const countAdminExpired = async () =>
      ctx.database.getRepository(Notification).countBy({
        type: 'reallocation.expired',
        link: `/quan-tri/don-hang/${s.order.id}`,
      });
    const beforeAdminNotices = await countAdminExpired();

    // Quá ngày hết hiệu lực của chào giá B (validUntil = +25 ngày) -> đề nghị hết hiệu lực.
    await warp(new Date(ctx.clock.now().getTime() + 26 * 24 * HOUR));
    try {
      await ctx.sweep();
      // Worker đã chạy nên danh sách bỏ nhãn trước khi người mua mở chi tiết.
      const firstListRead = (await x.client.get('/api/orders?pageSize=50')).body.items.find(
        (o) => o.id === s.order.id,
      );
      expect(firstListRead.awaitingBuyer).toBe(false);

      // Đọc lặp danh sách, việc nhà vườn và chi tiết đơn không ghi lại lịch sử hay thông báo hết hiệu lực.
      const secondListRead = (await x.client.get('/api/orders?pageSize=50')).body.items.find(
        (o) => o.id === s.order.id,
      );
      expect(secondListRead.awaitingBuyer).toBe(false);
      expect(
        (await B.client.get('/api/my/reallocations')).body.items.some(
          (i) => i.id === created.body.id,
        ),
      ).toBe(false);
      expect(
        (await B.client.get('/api/my/work')).body.reallocations.items.some(
          (i) => i.id === created.body.id,
        ),
      ).toBe(false);
      const detailAfter = (await orderOf(x, s.order.id)).reallocations.find(
        (r) => r.id === created.body.id,
      );
      expect(detailAfter.status).toBe('expired');

      // Lệnh xác nhận và từ chối đến muộn đều bị 409 và không lộ thông tin vượt quyền.
      const lateBuyer = await accept(x, created.body.id, created.body.version);
      expect(lateBuyer.status).toBe(409);
      expect(lateBuyer.body.current.status).toBe('expired');
      const lateReceiver = await accept(B, created.body.id, created.body.version);
      expect(lateReceiver.status).toBe(409);
      expect(lateReceiver.body.current.status).toBe('expired');
      expect(Object.keys(lateReceiver.body.current)).not.toContain('reason');
      expect((await decline(x, created.body.id, created.body.version, 'Muộn')).status).toBe(409);

      const history = await ctx.database.getRepository(StatusHistory).findBy({
        entityType: 'reallocation',
        entityId: created.body.id,
        toStatus: 'expired',
      });
      expect(history).toHaveLength(1);
      expect(await countAdminExpired()).toBe(beforeAdminNotices + adminAccounts.length);
    } finally {
      await warp(new Date(ctx.clock.now().getTime() - 26 * 24 * HOUR));
    }
  });

  it('đọc lặp và đọc đồng thời cùng lệnh muộn sau khi đề nghị hết hạn chỉ chuyển trạng thái và báo đúng một lần', async () => {
    const s = await scenario();
    const created = await propose(s.a.id, s.bidB.id, 60);
    expect(created.status).toBe(201);
    const adminAccounts = await ctx.database
      .getRepository(Account)
      .findBy({ role: In(COORDINATOR_ROLES), status: 'active' });
    const countAdminExpired = () =>
      ctx.database.getRepository(Notification).countBy({
        type: 'reallocation.expired',
        link: `/quan-tri/don-hang/${s.order.id}`,
      });
    const beforeNotices = await countAdminExpired();

    await warp(new Date(ctx.clock.now().getTime() + 26 * 24 * HOUR));
    try {
      await Promise.all([ctx.sweep(), ctx.sweep()]);
      const [listRes, detailRes, workRes, myReallocRes, lateAccept, lateDecline] =
        await Promise.all([
          x.client.get('/api/orders?pageSize=50'),
          x.client.get(`/api/orders/${s.order.id}`),
          B.client.get('/api/my/work'),
          B.client.get('/api/my/reallocations'),
          accept(x, created.body.id, created.body.version),
          decline(B, created.body.id, created.body.version, 'Từ chối muộn'),
        ]);
      expect(listRes.status).toBe(200);
      expect(listRes.body.items.find((o) => o.id === s.order.id).awaitingBuyer).toBe(false);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.reallocations.find((r) => r.id === created.body.id).status).toBe(
        'expired',
      );
      expect(workRes.body.reallocations.items.some((i) => i.id === created.body.id)).toBe(false);
      expect(myReallocRes.body.items.some((i) => i.id === created.body.id)).toBe(false);
      expect(lateAccept.status).toBe(409);
      expect(lateDecline.status).toBe(409);

      const history = await ctx.database.getRepository(StatusHistory).findBy({
        entityType: 'reallocation',
        entityId: created.body.id,
        toStatus: 'expired',
      });
      expect(history).toHaveLength(1);
      expect(await countAdminExpired()).toBe(beforeNotices + adminAccounts.length);
    } finally {
      await warp(new Date(ctx.clock.now().getTime() - 26 * 24 * HOUR));
    }
  });

  it('hai lệnh rút muộn của BQL chỉ ghi Hết hiệu lực một lần, dù chưa mở lại chi tiết đơn', async () => {
    const s = await scenario();
    const created = await propose(s.a.id, s.bidB.id, 50);
    expect(created.status).toBe(201);
    const { id, version } = created.body;
    const path = `/api/admin/reallocations/${id}/withdraw`;
    const now = ctx.clock.now();

    await warp(new Date(now.getTime() + 26 * 24 * HOUR));
    try {
      const results = await Promise.all([
        admin.post(path, { version }),
        admin2.post(path, { version }),
      ]);
      expect(results.map((result) => result.status)).toEqual([409, 409]);
      expect(results.map((result) => result.body.code).sort()).toEqual([
        'REALLOCATION_CHANGED',
        'REALLOCATION_LAPSED',
      ]);
      for (const result of results) {
        expect(result.body.current).toMatchObject({ id, status: 'expired', version: version + 1 });
      }
      const history = await ctx.database.getRepository(StatusHistory).findBy({
        entityType: 'reallocation',
        entityId: id,
      });
      expect(history.map((entry) => entry.toStatus).sort()).toEqual(['expired', 'pending']);
      const notices = await ctx.database.getRepository(Notification).countBy({
        type: 'reallocation.expired',
        link: `/quan-tri/don-hang/${s.order.id}`,
      });
      expect(notices).toBe(
        await ctx.database
          .getRepository(Account)
          .countBy({ role: In(COORDINATOR_ROLES), status: 'active' }),
      );
    } finally {
      await warp(now);
    }
  });

  it('từ chối đề nghị thay thế vẫn ghi Hết hiệu lực cho đề nghị cũ ngay trong lượt thao tác', async () => {
    const now = ctx.clock.now();
    const s = await scenario({
      c: { deliverableOn: day(ctx.clock, 29), validUntil: day(ctx.clock, 28) },
    });
    const created = await propose(s.a.id, s.bidB.id, 50);
    expect(created.status).toBe(201);
    const { id, version } = created.body;
    const proposals = ctx.database.getRepository(ReallocationProposal);

    await warp(new Date(now.getTime() + 26 * 24 * HOUR));
    try {
      const rejected = await propose(s.a.id, s.bidB.id, 50);
      expect(rejected.status).toBe(422);
      expect(rejected.body.fields.bidId).toBeDefined();
      expect(await proposals.findBy({ orderId: s.order.id })).toMatchObject([
        { id, status: 'expired', version: version + 1 },
      ]);

      const next = await propose(s.a.id, s.bidC.id, 50);
      expect(next.status).toBe(201);
      expect(next.body).toMatchObject({ status: 'pending' });
      expect(next.body.id).not.toBe(id);
      expect(
        await ctx.database.getRepository(StatusHistory).countBy({
          entityType: 'reallocation',
          entityId: id,
          toStatus: 'expired',
        }),
      ).toBe(1);
      const notices = await ctx.database.getRepository(Notification).countBy({
        type: 'reallocation.expired',
        link: `/quan-tri/don-hang/${s.order.id}`,
      });
      expect(notices).toBe(
        await ctx.database
          .getRepository(Account)
          .countBy({ role: In(COORDINATOR_ROLES), status: 'active' }),
      );
      await invariant(s.order.id);
    } finally {
      await warp(now);
    }
  });

  it('rút đề nghị điều phối gửi thông báo đúng tuyến cho nhà vườn nhận và khách mua', async () => {
    const s = await scenario();
    const created = await propose(s.a.id, s.bidB.id, 100);
    expect(created.status).toBe(201);
    expect(created.body.buyerRequired).toBe(true);

    const withdrawn = await admin.post(`/api/admin/reallocations/${created.body.id}/withdraw`, {
      version: created.body.version,
    });
    expect(withdrawn.status).toBe(200);

    const bAccountId = (await B.client.get('/api/auth/me')).body.user.id;
    const noticeRepo = ctx.database.getRepository(Notification);
    expect(
      await noticeRepo.countBy({
        accountId: bAccountId,
        type: 'reallocation.withdrawn',
        link: '/quan-ly/phan-viec',
      }),
    ).toBeGreaterThanOrEqual(1);
    expect(
      await noticeRepo.countBy({
        accountId: x.id,
        type: 'reallocation.withdrawn',
        link: `/don-hang/${s.order.id}`,
      }),
    ).toBeGreaterThanOrEqual(1);
  });
});
