import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  adminClient,
  boot,
  day,
  makeArtisan,
  makeBuyer,
  makeHistoricalOrder,
} from './helpers.mjs';
import { Notification } from '../../apps/api/dist/modules/notifications/notification.entity.js';
import { OrderComplaint } from '../../apps/api/dist/modules/orders/complaint.entity.js';

describe('Phân trang thông báo và pageSize đơn hàng / phản ánh', () => {
  let ctx;
  let admin;
  let buyerA;
  let buyerB;
  let artisanA;
  let categoryId;
  let seededIds = [];

  beforeAll(async () => {
    ctx = await boot();
    await ctx.database.getRepository(OrderComplaint).clear();
    await ctx.database.getRepository(Notification).clear();
    admin = await adminClient(ctx);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    buyerA = await makeBuyer(ctx, 'nbA');
    buyerB = await makeBuyer(ctx, 'nbB');
    artisanA = await makeArtisan(ctx, admin, { name: 'Vườn Phân Trang' });

    const o1 = await makeHistoricalOrder(ctx, {
      admin,
      buyer: buyerA,
      categoryId,
      quantity: 500,
      bids: [{ artisan: artisanA, unitPrice: 3000, quantity: 500 }],
      lines: [{ bid: 0, quantity: 500 }],
    });
    const o2 = await makeHistoricalOrder(ctx, {
      admin,
      buyer: buyerA,
      categoryId,
      quantity: 600,
      bids: [{ artisan: artisanA, unitPrice: 3100, quantity: 600 }],
      lines: [{ bid: 0, quantity: 600 }],
    });
    for (const made of [o1, o2]) {
      const detail = (await buyerA.client.get(`/api/orders/${made.order.id}`)).body;
      const comp = await buyerA.client.post(
        `/api/allocations/${detail.allocations[0].id}/complaints`,
        { content: 'Hoa bị dập khi kiểm tra đơn hàng thử nghiệm.' },
      );
      expect(comp.status).toBe(201);
    }

    const repo = ctx.database.getRepository(Notification);
    await repo.clear();
    for (let i = 1; i <= 5; i += 1) {
      const saved = await repo.save(
        repo.create({
          accountId: buyerA.id,
          type: 'test_notice',
          title: `Thông báo A ${i}`,
          body: `Nội dung ${i}`,
          link: '/tai-khoan',
          createdAt: new Date(Date.UTC(2026, 10, 21, 0, i, 0)),
        }),
      );
      seededIds.push(saved.id);
    }
    await repo.save(
      repo.create({
        accountId: buyerB.id,
        type: 'test_notice',
        title: 'Thông báo riêng B',
        body: 'Chỉ B thấy',
        link: '/tai-khoan',
      }),
    );
  });

  afterAll(async () => ctx?.close());

  it('GET /api/notifications hỗ trợ phân trang, lọc chưa đọc, cách ly tài khoản và kiểm tra query', async () => {
    const p1 = await buyerA.client.get('/api/notifications?page=1&pageSize=2');
    expect(p1.status).toBe(200);
    expect(p1.body).toMatchObject({
      unread: 5,
      total: 5,
      page: 1,
      pageSize: 2,
      hasMore: true,
    });
    expect(p1.body.items).toHaveLength(2);

    const p3 = await buyerA.client.get('/api/notifications?page=3&pageSize=2');
    expect(p3.status).toBe(200);
    expect(p3.body).toMatchObject({ page: 3, pageSize: 2, hasMore: false, total: 5 });
    expect(p3.body.items).toHaveLength(1);

    // buyerB chỉ thấy thông báo của mình và không đánh dấu đọc hộ buyerA được
    const bList = await buyerB.client.get('/api/notifications?page=1&pageSize=20');
    expect(bList.status).toBe(200);
    expect(bList.body.total).toBe(1);
    expect(bList.body.items[0].title).toBe('Thông báo riêng B');

    await buyerB.client.post('/api/notifications/read', { ids: [seededIds[0]] });
    const checkAfterCross = await buyerA.client.get(
      '/api/notifications?unread=1&page=1&pageSize=10',
    );
    expect(checkAfterCross.body.unread).toBe(5);

    // buyerA tự đánh dấu đã đọc 1 thông báo → tab chưa đọc còn 4
    const marked = await buyerA.client.post('/api/notifications/read', {
      ids: [p1.body.items[0].id],
    });
    expect(marked.status).toBe(204);

    const unreadPage = await buyerA.client.get('/api/notifications?unread=1&page=1&pageSize=2');
    expect(unreadPage.status).toBe(200);
    expect(unreadPage.body).toMatchObject({ unread: 4, total: 4, hasMore: true });
    expect(unreadPage.body.items).toHaveLength(2);
    expect(unreadPage.body.items.every((n) => !n.read)).toBe(true);

    // Query sai bị từ chối 422
    expect((await buyerA.client.get('/api/notifications?page=0')).status).toBe(422);
    expect((await buyerA.client.get('/api/notifications?pageSize=51')).status).toBe(422);
    expect((await buyerA.client.get('/api/notifications?unread=2')).status).toBe(422);
  });

  it('lọc Cần xem và chủ đề trước phân trang, tách thông báo đã đọc và vai trò nhận', async () => {
    const member = await makeBuyer(ctx, 'notice-filters');
    const repo = ctx.database.getRepository(Notification);
    const types = [
      'order.created',
      'retail_order.delivered',
      'bid.submitted',
      'payment.review',
      'complaint.created',
      'retail_order.delivered',
      'retail_order.delivered',
      'tour.reported',
      'retailXorder.delivered',
      ...Array(25).fill('message.received'),
    ];
    const notices = await repo.save(
      types.map((type, index) =>
        repo.create({
          accountId: member.id,
          type,
          title: `Thông báo ${index}`,
          body: 'Dữ liệu thử',
          link: index === 8 ? '/don-hang/' + '-'.repeat(36) : '/tai-khoan',
          createdAt: new Date(Date.UTC(2026, 10, 22, 0, index)),
          readAt: index === 6 ? new Date() : null,
        }),
      ),
    );
    await repo.save(
      repo.create({
        accountId: buyerB.id,
        type: 'retail_order.delivered',
        title: 'Riêng B',
        body: 'Riêng',
        link: '/tai-khoan',
      }),
    );
    const get = (params) => member.client.get('/api/notifications?' + params);
    const first = await get('review=1&category=orders&pageSize=1');
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      total: 2,
      unread: types.length - 1,
      hasMore: true,
      capabilities: { serverFilter: true },
    });
    expect(first.body.items.map((n) => n.id)).toEqual([notices[5].id]);
    const last = await get('review=1&category=orders&pageSize=1&page=2');
    expect(last.body.hasMore).toBe(false);
    expect(last.body.items.map((n) => n.id)).toEqual([notices[1].id]);
    const review = await get('review=1');
    expect(review.body.items.map((n) => n.id)).toEqual([7, 5, 2, 1].map((i) => notices[i].id));
    const others = await get('category=other');
    expect(others.status).toBe(200);
    expect(others.body.items.map((n) => n.id)).toEqual([notices[8].id, notices[7].id]);
    expect(others.body.items[0].contextLabel).toBeNull();
    expect((await get('category=messages&pageSize=20&page=2')).body.items).toHaveLength(5);
    expect((await get('category=orders')).body.total).toBe(4);
    expect((await get('category=orders&unread=1')).body.total).toBe(3);
    await member.client.post('/api/notifications/read', { ids: [notices[5].id] });
    expect((await get('review=1&category=orders')).body.total).toBe(1);
    expect((await get('review=2')).status).toBe(422);
    expect((await get('category=unknown')).status).toBe(422);
  });

  it('GET /api/orders tôn trọng pageSize theo vai trò và quyền sở hữu', async () => {
    const buyerPage = await buyerA.client.get('/api/orders?page=1&pageSize=1');
    expect(buyerPage.status).toBe(200);
    expect(buyerPage.body.total).toBe(2);
    expect(buyerPage.body.items).toHaveLength(1);

    const otherBuyer = await buyerB.client.get('/api/orders?page=1&pageSize=1');
    expect(otherBuyer.status).toBe(200);
    expect(otherBuyer.body.total).toBe(0);
    expect(otherBuyer.body.items).toHaveLength(0);

    const artisanPage = await artisanA.client.get('/api/orders?as=farm&page=1&pageSize=1');
    expect(artisanPage.status).toBe(200);
    expect(artisanPage.body.total).toBe(2);
    expect(artisanPage.body.items).toHaveLength(1);

    expect((await buyerA.client.get('/api/orders?pageSize=101')).status).toBe(422);
  });

  it('GET /api/admin/complaints tôn trọng pageSize và chỉ cho phép BQL', async () => {
    const adminPage = await admin.get('/api/admin/complaints?status=open&page=1&pageSize=1');
    expect(adminPage.status).toBe(200);
    expect(adminPage.body.total).toBeGreaterThanOrEqual(2);
    expect(adminPage.body.items).toHaveLength(1);

    expect((await buyerA.client.get('/api/admin/complaints?status=open&pageSize=1')).status).toBe(
      403,
    );
    expect((await artisanA.client.get('/api/admin/complaints?status=open&pageSize=1')).status).toBe(
      403,
    );
    expect((await admin.get('/api/admin/complaints?status=open&pageSize=101')).status).toBe(422);
  });

  it('GET /api/notifications phân trang ổn định khi 45 thông báo trùng createdAt', async () => {
    const buyerC = await makeBuyer(ctx, 'nbC');
    const sameCreatedAt = new Date(Date.UTC(2026, 10, 22, 5, 0, 0));
    const insertedIds = [];

    await ctx.database.transaction(async (manager) => {
      const repo = manager.getRepository(Notification);
      const rows = Array.from({ length: 45 }, (_, index) =>
        repo.create({
          accountId: buyerC.id,
          type: 'test_notice',
          title: `Thông báo trùng giờ ${index + 1}`,
          body: `Nội dung ${index + 1}`,
          link: '/tai-khoan',
          createdAt: sameCreatedAt,
        }),
      );
      const saved = await repo.save(rows);
      for (const row of saved) insertedIds.push(row.id);
    });

    const pages = await Promise.all([
      buyerC.client.get('/api/notifications?page=1&pageSize=20'),
      buyerC.client.get('/api/notifications?page=2&pageSize=20'),
      buyerC.client.get('/api/notifications?page=3&pageSize=20'),
    ]);

    expect(pages[0].status).toBe(200);
    expect(pages[1].status).toBe(200);
    expect(pages[2].status).toBe(200);

    expect(pages[0].body).toMatchObject({ total: 45, page: 1, pageSize: 20, hasMore: true });
    expect(pages[1].body).toMatchObject({ total: 45, page: 2, pageSize: 20, hasMore: true });
    expect(pages[2].body).toMatchObject({ total: 45, page: 3, pageSize: 20, hasMore: false });

    expect(pages[0].body.items).toHaveLength(20);
    expect(pages[1].body.items).toHaveLength(20);
    expect(pages[2].body.items).toHaveLength(5);

    const allIds = pages.flatMap((res) => res.body.items.map((item) => item.id));
    expect(allIds).toHaveLength(45);
    expect(new Set(allIds).size).toBe(45);
    expect(new Set(allIds)).toEqual(new Set(insertedIds));
    expect(allIds).toEqual([...insertedIds].sort().reverse());
  });
});

describe('Sắp xếp đơn trễ hạn theo ngày cần giao sớm nhất', () => {
  let ctx;
  let admin;
  let buyer;
  let artisan;
  let o1;
  let o2;
  let o3;

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    const categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    buyer = await makeBuyer(ctx, 'lateBuyer');
    artisan = await makeArtisan(ctx, admin, { name: 'Vườn Trễ Hạn' });

    // Tạo đơn 1 trước nhưng ngày cần giao muộn hơn (+25 ngày).
    o1 = await makeHistoricalOrder(ctx, {
      admin,
      buyer,
      categoryId,
      quantity: 300,
      neededOn: day(ctx.clock, 25),
      bids: [
        {
          artisan,
          unitPrice: 3000,
          quantity: 300,
          deliverableOn: day(ctx.clock, 10),
          validUntil: day(ctx.clock, 25),
        },
      ],
      lines: [{ bid: 0, quantity: 300 }],
    });

    ctx.clock.advance(60_000);
    // Tạo đơn 2 sau nhưng ngày cần giao sớm hơn (+15 ngày).
    o2 = await makeHistoricalOrder(ctx, {
      admin,
      buyer,
      categoryId,
      quantity: 300,
      neededOn: day(ctx.clock, 15),
      bids: [
        {
          artisan,
          unitPrice: 3100,
          quantity: 300,
          deliverableOn: day(ctx.clock, 11),
          validUntil: day(ctx.clock, 15),
        },
      ],
      lines: [{ bid: 0, quantity: 300 }],
    });

    ctx.clock.advance(60_000);
    // Tạo đơn 3 cùng ngày cần giao (+15 ngày) để kiểm tra tie-breaker theo id ASC và phân trang ổn định.
    o3 = await makeHistoricalOrder(ctx, {
      admin,
      buyer,
      categoryId,
      quantity: 300,
      neededOn: day(ctx.clock, 15),
      bids: [
        {
          artisan,
          unitPrice: 3200,
          quantity: 300,
          deliverableOn: day(ctx.clock, 12),
          validUntil: day(ctx.clock, 15),
        },
      ],
      lines: [{ bid: 0, quantity: 300 }],
    });

    // Đẩy đồng hồ quá cả ba ngày cam kết giao để cả 3 đơn đều trễ hạn, rồi đăng nhập lại sau khi phiên cũ hết hạn.
    ctx.clock.advance(30 * 86_400_000);
    await buyer.client.login(buyer.email);
    await artisan.client.login(artisan.email);
    admin = await adminClient(ctx);
  });

  afterAll(async () => ctx?.close());

  it('GET /api/orders?late=1 trả ngày cần giao sớm nhất trước, ổn định khi phân trang; danh sách thường giữ mới nhất trước', async () => {
    const tiedIds = [o2.order.id, o3.order.id].sort();
    const expectedLateIds = [...tiedIds, o1.order.id];

    // Khách mua: cả danh sách lẫn phân trang pageSize=1 đều giữ đúng thứ tự (neededOn ASC, id ASC).
    const buyerLate = await buyer.client.get('/api/orders?late=1&pageSize=10');
    expect(buyerLate.status).toBe(200);
    expect(buyerLate.body.total).toBe(3);
    expect(buyerLate.body.items.map((x) => x.id)).toEqual(expectedLateIds);
    expect(buyerLate.body.items[0].neededOn <= buyerLate.body.items[2].neededOn).toBe(true);

    const buyerPages = await Promise.all([
      buyer.client.get('/api/orders?late=1&page=1&pageSize=1'),
      buyer.client.get('/api/orders?late=1&page=2&pageSize=1'),
      buyer.client.get('/api/orders?late=1&page=3&pageSize=1'),
    ]);
    for (const res of buyerPages) {
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(3);
      expect(res.body.items).toHaveLength(1);
    }
    expect(buyerPages.map((res) => res.body.items[0].id)).toEqual(expectedLateIds);

    // Nhà vườn: join Allocation + DISTINCT vẫn sắp đúng (neededOn ASC, id ASC).
    const artisanLate = await artisan.client.get('/api/orders?as=farm&late=1&pageSize=10');
    expect(artisanLate.status).toBe(200);
    expect(artisanLate.body.items.map((x) => x.id)).toEqual(expectedLateIds);

    // BQL: thứ tự tổng thể không giảm theo (neededOn, id), pageSize=1 lấy đúng phần tử đầu, và nhóm 3 đơn giữ thứ tự chuẩn.
    const adminHead = await admin.get('/api/orders?late=1&pageSize=1');
    const adminLate = await admin.get('/api/orders?late=1&pageSize=100');
    expect(adminHead.status).toBe(200);
    expect(adminLate.status).toBe(200);
    expect(adminHead.body.items[0].id).toBe(adminLate.body.items[0].id);

    const items = adminLate.body.items;
    for (let i = 1; i < items.length; i += 1) {
      const prev = items[i - 1];
      const curr = items[i];
      expect(
        prev.neededOn < curr.neededOn || (prev.neededOn === curr.neededOn && prev.id <= curr.id),
      ).toBe(true);
    }
    expect(items.filter((x) => expectedLateIds.includes(x.id)).map((x) => x.id)).toEqual(
      expectedLateIds,
    );

    // Danh sách thường (không late=1) vẫn giữ mới nhất trước (createdAt DESC, id DESC).
    const buyerNormal = await buyer.client.get('/api/orders?pageSize=10');
    expect(buyerNormal.status).toBe(200);
    expect(buyerNormal.body.items.map((x) => x.id)).toEqual([
      o3.order.id,
      o2.order.id,
      o1.order.id,
    ]);
  });
});
