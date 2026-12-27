import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MessagingService } from '../../apps/api/dist/modules/messaging/messaging.service.js';
import { NotificationOutboxService } from '../../apps/api/dist/modules/notifications/notification-outbox.service.js';
import { NotificationsService } from '../../apps/api/dist/modules/notifications/notifications.service.js';
import { adminClient, boot, makeArtisan, makeBuyer } from './helpers.mjs';

const write = (client, path, json) =>
  client.post(path, json, { headers: { 'Idempotency-Key': randomUUID() } });

/**
 * Các truy vấn của messaging, notifications và analytics đi qua repository/QueryBuilder (G09);
 * ca này khóa hành vi mà các ca khác chưa chạm tới: phân trang theo khóa, chưa đọc, mốc đã đọc chỉ tiến,
 * thẻ đính kèm, hộp thư đi và đối chiếu số liệu thống kê với phép tính độc lập bằng SQL.
 */
describe('Hộp thư, thông báo và thống kê trên lớp repository', () => {
  let ctx, admin, buyer, farm;
  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'repo-messaging');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn kiểm tra lớp truy cập' });
  });
  afterAll(async () => ctx?.close());

  it('mở hội thoại hỏi nhà vườn, phân trang theo (createdAt, id), chưa đọc và mốc đã đọc', async () => {
    const opened = await write(buyer.client, '/api/inbox', {
      contextType: 'farm_inquiry',
      contextId: farm.profileId,
    });
    expect(opened.status).toBe(201);
    expect(opened.body).toMatchObject({
      contextType: 'farm_inquiry',
      artisanId: farm.profileId,
      buyerId: buyer.id,
      buyerName: 'Khách mua thử',
      farmName: 'Vườn kiểm tra lớp truy cập',
      retailOrder: false,
      lastMessageAt: null,
    });
    const id = opened.body.id;
    const again = await write(buyer.client, '/api/inbox', {
      contextType: 'farm_inquiry',
      contextId: farm.profileId,
    });
    expect(again.body.id).toBe(id);

    const path = `/api/inbox/${id}`;
    const sent = [];
    for (let i = 1; i <= 52; i += 1) {
      const message = await write(buyer.client, `${path}/messages`, { body: `Tin số ${i}` });
      expect(message.status).toBe(201);
      sent.push(message.body.id);
    }

    const cards = await farm.client.get(`${path}/cards`);
    expect(cards.status).toBe(200);
    expect(cards.body.product.map((c) => c.id)).toContain(farm.product.id);
    expect(cards.body.product[0]).toHaveProperty('label');
    expect(cards.body.bid).toEqual([]);
    expect(cards.body.batch.map((c) => c.id)).toContain(farm.batch.id);
    expect(cards.body.batch[0].label).toContain(' · ');

    const buyerList = await buyer.client.get('/api/inbox');
    expect(buyerList.body.items.find((t) => t.id === id)).toMatchObject({ unread: 0 });
    const farmList = await farm.client.get('/api/inbox');
    expect(farmList.body.items[0].id).toBe(id);
    // Danh sách kèm trích tin cuối để phân biệt các hội thoại với cùng một vườn.
    expect(farmList.body.items[0]).toMatchObject({
      unread: 52,
      farmName: opened.body.farmName,
      lastMessage: 'Tin số 52',
    });
    expect(farmList.body.unread).toBe(52);

    const first = await farm.client.get(path);
    expect(first.body.messages).toHaveLength(50);
    expect(first.body.messages.map((m) => m.body)[0]).toBe('Tin số 3');
    expect(first.body.messages.at(-1).body).toBe('Tin số 52');
    expect(first.body.messages[0]).toMatchObject({
      senderId: buyer.id,
      senderName: 'Khách mua thử',
      senderRole: 'member',
    });
    expect(first.body.before).toBe(first.body.messages[0].id);
    const second = await farm.client.get(`${path}?before=${first.body.before}`);
    expect(second.body.messages.map((m) => m.body)).toEqual(['Tin số 1', 'Tin số 2']);
    expect(second.body.before).toBeNull();
    expect((await farm.client.get(`${path}?before=${randomUUID()}`)).body.messages).toEqual([]);

    const latest = first.body.messages.at(-1).id;
    expect((await write(farm.client, `${path}/read`, { messageId: latest })).body).toEqual({
      read: true,
    });
    expect((await farm.client.get('/api/inbox')).body.unread).toBe(0);
    const marked = (await farm.client.get(path)).body.reads;
    expect(marked).toHaveLength(1);
    // Đánh dấu một tin cũ hơn không được kéo mốc đã đọc lùi lại.
    await write(farm.client, `${path}/read`, { messageId: first.body.messages[0].id });
    expect((await farm.client.get(path)).body.reads).toEqual(marked);

    await write(buyer.client, `${path}/messages`, { body: 'Tin mới sau khi đọc' });
    expect((await farm.client.get('/api/inbox')).body.unread).toBe(1);
    const reply = await write(farm.client, `${path}/messages`, { body: 'Vườn đã nhận tin' });
    expect(reply.status).toBe(201);
    const received = (await buyer.client.get(path)).body.messages.at(-1);
    expect(received.senderRole).toBe('member');
    expect(received.senderId).toBe(reply.body.senderId);
    expect(received.senderId).not.toBe(buyer.id);
    expect(received.senderName).toBeTruthy();
    const stranger = await makeBuyer(ctx, 'other-thread-reader');
    expect((await stranger.client.get(path)).status).toBe(404);
  });

  it('tùy chọn thông báo được gộp từng phần và hộp thư đi gửi đúng kênh', async () => {
    expect((await buyer.client.get('/api/notifications/preferences')).body).toEqual({
      emailOrders: true,
      emailDisputes: true,
      emailPayouts: true,
      emailMarketing: false,
      zaloOrders: false,
      zaloUrgent: true,
    });
    const saved = await buyer.client.put('/api/notifications/preferences', {
      emailMarketing: true,
    });
    expect(saved.body).toMatchObject({ emailMarketing: true, emailOrders: true });
    await buyer.client.put('/api/notifications/preferences', { zaloUrgent: false });
    expect((await buyer.client.get('/api/notifications/preferences')).body).toMatchObject({
      emailMarketing: true,
      zaloUrgent: false,
    });
    const [{ count }] = await ctx.database.query(
      'SELECT count(*)::int AS count FROM notification_preferences WHERE "accountId" = $1',
      [buyer.id],
    );
    expect(count).toBe(1);

    const notifications = ctx.app.get(NotificationsService);
    await ctx.database.transaction((manager) =>
      notifications.notify(manager, [buyer.id, buyer.id], {
        type: 'dispute.opened',
        title: 'Khiếu nại mới',
        body: 'Cần phản hồi',
        link: '/khieu-nai',
      }),
    );
    const queued = await ctx.database.query(
      `SELECT channel, subject, status, attempts, "payloadJson" FROM notification_outbox
       WHERE "accountId" = $1 ORDER BY channel`,
      [buyer.id],
    );
    // Zalo tắt cho sự kiện khẩn nên chỉ còn thư điện tử.
    expect(queued).toMatchObject([
      {
        channel: 'email',
        subject: 'Khiếu nại mới',
        status: 'pending',
        attempts: 0,
        payloadJson: { title: 'Khiếu nại mới', body: 'Cần phản hồi', link: '/khieu-nai' },
      },
    ]);
    const inApp = await buyer.client.get('/api/notifications?unread=1');
    expect(inApp.body.items.filter((n) => n.title === 'Khiếu nại mới')).toHaveLength(1);

    const outbox = ctx.app.get(NotificationOutboxService);
    const result = await outbox.processDue(100_000);
    expect(result.failed).toBe(0);
    expect(result.sent).toBeGreaterThanOrEqual(1);
    const [row] = await ctx.database.query(
      `SELECT status, "sentAt" FROM notification_outbox WHERE "accountId" = $1`,
      [buyer.id],
    );
    expect(row.status).toBe('sent');
    expect(row.sentAt).toBeInstanceOf(Date);
    expect(await outbox.processDue(100_000)).toEqual({ sent: 0, failed: 0 });
  });

  it('thống kê quản trị khớp phép đếm và phép cộng độc lập bằng SQL', async () => {
    const report = await admin.get('/api/admin/analytics?period=12m');
    expect(report.status).toBe(200);
    const { from, to } = report.body;
    const [oracle] = await ctx.database.query(
      `SELECT
        (SELECT count(*)::int FROM accounts a JOIN artisan_profiles p ON p."accountId" = a.id
          WHERE p.status = 'active' AND a.status = 'active') AS farms,
        (SELECT count(*)::int FROM accounts WHERE role = 'member' AND status = 'active') AS buyers,
        (SELECT count(*)::int FROM orders WHERE "createdAt" BETWEEN $1 AND $2) AS wholesale,
        (SELECT count(*)::int FROM retail_orders WHERE "createdAt" BETWEEN $1 AND $2) AS retail,
        (SELECT count(*)::int FROM tour_bookings WHERE "createdAt" BETWEEN $1 AND $2) AS tours,
        (SELECT count(*)::int FROM disputes WHERE "createdAt" BETWEEN $1 AND $2) AS opened,
        (SELECT count(*)::int FROM quotation_requests WHERE "sentAt" BETWEEN $1 AND $2) AS sent,
        (SELECT count(*)::int FROM artisan_profiles WHERE status = 'pending') AS pending`,
      [from, to],
    );
    expect(report.body.overview).toMatchObject({
      activeFarms: oracle.farms,
      activeBuyers: oracle.buyers,
      wholesaleOrders: oracle.wholesale,
      retailOrders: oracle.retail,
      tourBookings: oracle.tours,
      disputesOpened: oracle.opened,
    });
    expect(report.body.operations.rfqFunnel.sent).toBe(oracle.sent);
    expect(report.body.operations.kycFunnel.pending).toBe(oracle.pending);

    const visible = await ctx.database.query(
      `SELECT c.name, count(p.id) FILTER (WHERE p.status = 'visible')::int AS visible
       FROM flower_categories c LEFT JOIN products p ON p."categoryId" = c.id
       GROUP BY c.id ORDER BY c.position`,
    );
    expect(
      report.body.categories.map((c) => ({
        name: c.categoryName,
        visible: c.visibleProducts,
      })),
    ).toEqual(visible.map((c) => ({ name: c.name, visible: c.visible })));

    if (report.body.finance) {
      const finance = report.body.finance;
      const [ledger] = await ctx.database.query(
        `SELECT COALESCE(SUM("amountVnd") FILTER (WHERE "entryType" = 'release_farm'), 0)::text AS net,
                COALESCE(SUM("amountVnd") FILTER (WHERE "entryType" = 'commission'), 0)::text AS commission
         FROM escrow_ledger WHERE "createdAt" BETWEEN $1 AND $2`,
        [from, to],
      );
      expect(finance.channels.total.netEarningsVnd).toBe(ledger.net);
      expect(finance.channels.total.commissionVnd).toBe(ledger.commission);
      expect(finance.channels.total.reconciled).toBe(true);
      const daily = finance.dailySeries.reduce((sum, d) => sum + BigInt(d.netEarningsVnd), 0n);
      expect(daily.toString()).toBe(ledger.net);
      expect(finance.dailySeries.map((d) => d.day)).toEqual(
        [...finance.dailySeries.map((d) => d.day)].sort(),
      );
      const [wallets] = await ctx.database.query(
        `SELECT COALESCE(SUM("pendingEscrowVnd"), 0)::text AS pending FROM farm_wallets`,
      );
      expect(finance.escrow.pendingEscrowVnd).toBe(wallets.pending);
      const totals = finance.farmLeaderboard.map((f) => BigInt(f.gmvVnd));
      expect(totals).toEqual([...totals].sort((x, y) => (x < y ? 1 : x > y ? -1 : 0)));
      expect(finance.farmLeaderboard.length).toBeLessThanOrEqual(15);
    }
  });

  it('thống kê nhà vườn mới chưa phát sinh giao dịch toàn số không và xuất CSV', async () => {
    const stats = await farm.client.get('/api/my/analytics?period=7d');
    expect(stats.status).toBe(200);
    expect(stats.body.farm).toEqual({
      id: farm.profileId,
      name: 'Vườn kiểm tra lớp truy cập',
      slug: farm.slug,
    });
    expect(stats.body.channels.total).toEqual({
      gmvVnd: '0',
      netEarningsVnd: '0',
      commissionVnd: '0',
      reconciled: true,
    });
    expect(stats.body.wallet).toMatchObject({
      pendingEscrowVnd: '0',
      pendingPayoutVnd: '0',
      paidInPeriodVnd: '0',
      walletMatchesLedger: true,
    });
    expect(stats.body.operations).toMatchObject({
      bidsSubmitted: 0,
      bidsChosen: 0,
      deliveriesCount: 0,
      medianResponseMinutes: null,
    });
    expect(stats.body.dailySeries).toEqual([]);
    expect(stats.body.topProducts).toEqual([]);
    // Lô thử nghiệm chưa có sản lượng thực nên không nằm trong danh sách sắp hết hàng.
    expect(Array.isArray(stats.body.lowStockBatches)).toBe(true);
  });
  it('gửi và thu hồi tin khi gọi service ngoài request (seed, tác vụ nền) vẫn khóa dòng trong giao dịch riêng', async () => {
    // Không có phạm vi ghi của HTTP: khóa `FOR UPDATE` của ORM bắt buộc giao dịch, nên service tự mở giao dịch.
    const inbox = ctx.app.get(MessagingService);
    const [account] = await ctx.database.query('SELECT * FROM accounts WHERE id = $1', [buyer.id]);
    const user = { ...account, sessionId: '', farm: null };
    const thread = await inbox.open(user, {
      contextType: 'farm_inquiry',
      contextId: farm.profileId,
    });
    const first = await inbox.send(user, thread.id, { body: 'Tin gửi từ service' });
    const second = await inbox.send(user, thread.id, { body: 'Tin thứ hai' });
    expect(second.createdAt.getTime()).toBeGreaterThan(first.createdAt.getTime());
    expect(await inbox.revise(user, thread.id, second.id, second.version)).toEqual({
      version: second.version + 1,
    });
    const messages = await ctx.database.query(
      'SELECT body, "recalledAt" FROM messages WHERE "conversationId" = $1 ORDER BY "createdAt" DESC, id DESC LIMIT 2',
      [thread.id],
    );
    // Hội thoại dùng chung với ca đầu (cùng khách và vườn): chỉ xét hai tin mới nhất.
    expect(messages.map((row) => row.body).reverse()).toEqual([
      'Tin gửi từ service',
      'Tin thứ hai',
    ]);
    expect(messages[0].recalledAt).not.toBeNull();
  });
});
