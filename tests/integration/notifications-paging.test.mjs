import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, adminClient, boot, makeArtisan, makeBuyer, makeOrder } from './helpers.mjs';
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

    const o1 = await makeOrder(ctx, {
      admin,
      buyer: buyerA,
      categoryId,
      quantity: 500,
      bids: [{ artisan: artisanA, unitPrice: 3000, quantity: 500 }],
      lines: [{ bid: 0, quantity: 500 }],
    });
    const o2 = await makeOrder(ctx, {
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

  it('GET /api/orders tôn trọng pageSize theo vai trò và quyền sở hữu', async () => {
    const buyerPage = await buyerA.client.get('/api/orders?page=1&pageSize=1');
    expect(buyerPage.status).toBe(200);
    expect(buyerPage.body.total).toBe(2);
    expect(buyerPage.body.items).toHaveLength(1);

    const otherBuyer = await buyerB.client.get('/api/orders?page=1&pageSize=1');
    expect(otherBuyer.status).toBe(200);
    expect(otherBuyer.body.total).toBe(0);
    expect(otherBuyer.body.items).toHaveLength(0);

    const artisanPage = await artisanA.client.get('/api/orders?page=1&pageSize=1');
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
