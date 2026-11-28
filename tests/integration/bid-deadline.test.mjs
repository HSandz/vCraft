import { In } from 'typeorm';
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
import {
  Bid,
  Invitation,
  QuotationRequest,
} from '../../apps/api/dist/modules/quotations/quotation.entities.js';
import { Notification } from '../../apps/api/dist/modules/notifications/notification.entity.js';
import { StatusHistory } from '../../apps/api/dist/common/history.js';

describe('Quy tắc hạn nhận chào giá và quét vượt 200 bản ghi (TC-07, KT-08)', () => {
  let ctx;
  let admin;
  let buyer;
  let bulkBuyer;
  let A;
  let B;
  let categoryId;
  const bulkRequestIds = [];

  const warp = async (target) => {
    ctx.clock.set(target);
    await ctx.sweep();
    for (const who of [buyer, bulkBuyer, A, B]) await who.client.login(who.email);
    await admin.login('quantri-test@vbloom.example', 'Admin12345');
  };

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    buyer = await makeBuyer(ctx, 'dl1');
    bulkBuyer = await makeBuyer(ctx, 'dlbulk');
    A = await makeArtisan(ctx, admin, { name: 'Vườn Hạn A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn Hạn B' });
  });

  afterAll(async () => {
    if (ctx?.database?.isInitialized && bulkRequestIds.length > 0) {
      await ctx.database.getRepository(Bid).delete({ requestId: In(bulkRequestIds) });
      await ctx.database.getRepository(Invitation).delete({ requestId: In(bulkRequestIds) });
      await ctx.database
        .getRepository(StatusHistory)
        .delete({ entityType: 'request', entityId: In(bulkRequestIds) });
      await ctx.database.getRepository(QuotationRequest).delete({ id: In(bulkRequestIds) });
      await ctx.database.getRepository(Notification).delete({ accountId: bulkBuyer.id });
    }
    await ctx?.close();
  });

  it('TC-07: danh sách, việc cần làm nhà vườn và lệnh chào giá thống nhất trước, đúng và sau hạn', async () => {
    const baseNow = new Date(ctx.clock.now().getTime());
    const deadline = new Date(baseNow.getTime() + 4 * 3600_000);
    const req = await openRequest(ctx, buyer, categoryId, {
      scope: 'general',
      quantity: 300,
      bidDeadline: deadline.toISOString(),
      neededOn: day(ctx.clock, 20),
    });

    const checkReadSurfaces = async (expectedPhase, expectedInWork) => {
      const [buyerList, artisanList, work] = await Promise.all([
        buyer.client.get('/api/quotation-requests?pageSize=20'),
        A.client.get('/api/my/invitations?pageSize=20'),
        A.client.get('/api/my/work'),
      ]);
      const bItem = buyerList.body.items.find((i) => i.id === req.id);
      const aItem = artisanList.body.items.find((i) => i.id === req.id);
      const inWork = work.body.awaitingBid.items.some((i) => i.id === req.id);
      expect(bItem.phase).toBe(expectedPhase);
      expect(aItem.phase).toBe(expectedPhase);
      expect(inWork).toBe(expectedInWork);
      return { bItem, aItem };
    };

    try {
      // 1. Ngay trước hạn (-1 giây)
      await warp(new Date(deadline.getTime() - 1000));
      await checkReadSurfaces('receiving', true);

      // 2. Tại đúng thời điểm hạn (0 ms): TC-07 vẫn còn nhận ở mọi bề mặt và nộp chào giá thành công
      await warp(new Date(deadline.getTime()));
      await checkReadSurfaces('receiving', true);
      const onDeadlineBid = await placeBid(ctx, A, req.id, {
        quantity: 300,
        validUntil: day(ctx.clock, 15),
        deliverableOn: day(ctx.clock, 18),
      });
      expect(onDeadlineBid.status).toBe(200);
      // B chưa chào giá tại đúng thời điểm hạn vẫn thấy trong awaitingBid và nộp được
      expect(
        (await B.client.get('/api/my/work')).body.awaitingBid.items.some((i) => i.id === req.id),
      ).toBe(true);

      // 3. Ngay sau hạn (+1 giây): hết nhận ở mọi bề mặt, B không còn thấy trong awaitingBid và gửi bị 409 BIDDING_CLOSED
      await warp(new Date(deadline.getTime() + 1000));
      await checkReadSurfaces('closed', false);
      expect(
        (await B.client.get('/api/my/work')).body.awaitingBid.items.some((i) => i.id === req.id),
      ).toBe(false);
      const lateBid = await placeBid(ctx, B, req.id, {
        quantity: 300,
        validUntil: day(ctx.clock, 15),
        deliverableOn: day(ctx.clock, 18),
      });
      expect(lateBid.status).toBe(409);
      expect(lateBid.body.code).toBe('BIDDING_CLOSED');

      // Yêu cầu không có chào giá khác quá hạn (+1 giây) -> tự chuyển sang Không thành ở mọi danh sách
      const lonely = await openRequest(ctx, buyer, categoryId, {
        scope: 'targeted',
        targetArtisanSlug: B.slug,
        quantity: 100,
        bidDeadline: new Date(deadline.getTime() + 5000).toISOString(),
        neededOn: day(ctx.clock, 20),
      });
      await warp(new Date(deadline.getTime() + 6000));
      const { bItem, aItem } = await Promise.all([
        buyer.client.get('/api/quotation-requests?pageSize=20'),
        B.client.get('/api/my/invitations?pageSize=20'),
      ]).then(([bRes, aRes]) => ({
        bItem: bRes.body.items.find((i) => i.id === lonely.id),
        aItem: aRes.body.items.find((i) => i.id === lonely.id),
      }));
      expect(bItem.status).toBe('unfulfilled');
      expect(aItem.status).toBe('unfulfilled');
      expect(
        (await B.client.get('/api/my/work')).body.awaitingBid.items.some((i) => i.id === lonely.id),
      ).toBe(false);
      expect((await placeBid(ctx, B, lonely.id, { quantity: 100 })).status).toBe(409);
    } finally {
      await warp(baseNow);
    }
  });

  it('quét quá 200 bản ghi gồm yêu cầu đã đóng nhận còn chào giá hợp lệ vẫn cập nhật đủ và giữ đúng bộ lọc/phân trang', async () => {
    const now = ctx.clock.now();
    const neededOn = day(ctx.clock, 25);
    const futureDay = day(ctx.clock, 20);
    const reqRepo = ctx.database.getRepository(QuotationRequest);
    const invRepo = ctx.database.getRepository(Invitation);
    const bidRepo = ctx.database.getRepository(Bid);

    // 210 yêu cầu đã đóng nhận sớm hơn nhưng còn chào giá hợp lệ (không được chuyển Không thành và không được làm nghẽn quét)
    const closedWithValidBidRows = [];
    for (let i = 0; i < 210; i += 1) {
      closedWithValidBidRows.push(
        reqRepo.create({
          code: `YC-DLB-${String(i).padStart(4, '0')}`,
          buyerId: bulkBuyer.id,
          categoryId,
          title: `Đóng nhận còn chào giá ${String(i).padStart(3, '0')}`,
          specification: 'Hoa cúc kiểm thử ngưỡng quét 200 dòng còn chào giá hợp lệ.',
          quantity: 100,
          unit: 'canh',
          neededOn,
          bidDeadline: new Date(now.getTime() - (1000 + i) * 60_000),
          receiveMethod: 'pickup',
          scope: 'targeted',
          targetArtisanId: A.profileId,
          contactName: 'Khách Kiểm Thử',
          contactPhone: '0987654321',
          contactEmail: bulkBuyer.email,
          status: 'bidding',
          sentAt: new Date(now.getTime() - 20_000 * 60_000),
        }),
      );
    }

    // 215 yêu cầu quá hạn không có chào giá (deadline muộn hơn nhóm trên -> nếu giới hạn 200 bị nghẽn sẽ bị bỏ sót!)
    const expiredEmptyRows = [];
    for (let i = 0; i < 215; i += 1) {
      expiredEmptyRows.push(
        reqRepo.create({
          code: `YC-DLE-${String(i).padStart(4, '0')}`,
          buyerId: bulkBuyer.id,
          categoryId,
          title: `Quá hạn không chào giá ${String(i).padStart(3, '0')}`,
          specification: 'Hoa cúc kiểm thử ngưỡng quét vượt 200 dòng quá hạn không chào giá.',
          quantity: 100,
          unit: 'canh',
          neededOn,
          bidDeadline: new Date(now.getTime() - (1 + i) * 1000),
          receiveMethod: 'pickup',
          scope: 'targeted',
          targetArtisanId: A.profileId,
          contactName: 'Khách Kiểm Thử',
          contactPhone: '0987654321',
          contactEmail: bulkBuyer.email,
          status: 'sent',
          sentAt: new Date(now.getTime() - 10_000 * 60_000),
        }),
      );
    }

    const savedClosed = await reqRepo.save(closedWithValidBidRows);
    const savedExpired = await reqRepo.save(expiredEmptyRows);
    const allSaved = [...savedClosed, ...savedExpired];
    bulkRequestIds.push(...allSaved.map((r) => r.id));

    await invRepo.insert(allSaved.map((r) => ({ requestId: r.id, artisanId: A.profileId })));
    await bidRepo.insert(
      savedClosed.map((r) => ({
        requestId: r.id,
        artisanId: A.profileId,
        unitPrice: 3500,
        quantity: 100,
        deliverableOn: futureDay,
        validUntil: futureDay,
        status: 'submitted',
        version: 1,
        submittedAt: new Date(now.getTime() - 5000 * 60_000),
      })),
    );

    await ctx.sweep();

    // Kiểm tra danh sách khách mua lọc theo từng trạng thái + phân trang không trùng/sót
    const unfulfilledP1 = await bulkBuyer.client.get(
      '/api/quotation-requests?status=unfulfilled&page=1&pageSize=20',
    );
    const unfulfilledP2 = await bulkBuyer.client.get(
      '/api/quotation-requests?status=unfulfilled&page=2&pageSize=20',
    );
    expect(unfulfilledP1.status).toBe(200);
    expect(unfulfilledP1.body.total).toBe(215);
    expect(unfulfilledP1.body.items).toHaveLength(20);
    expect(unfulfilledP2.body.total).toBe(215);
    expect(unfulfilledP2.body.items).toHaveLength(20);
    const p1Ids = unfulfilledP1.body.items.map((i) => i.id);
    const p2Ids = unfulfilledP2.body.items.map((i) => i.id);
    expect(new Set([...p1Ids, ...p2Ids]).size).toBe(40);
    expect(unfulfilledP1.body.items.every((i) => i.status === 'unfulfilled')).toBe(true);

    // Kiểm tra 210 yêu cầu đóng nhận còn chào giá hợp lệ vẫn giữ trạng thái bidding
    const biddingList = await bulkBuyer.client.get(
      '/api/quotation-requests?status=bidding&page=1&pageSize=20',
    );
    expect(biddingList.status).toBe(200);
    expect(biddingList.body.total).toBe(210);
    expect(biddingList.body.items.every((i) => i.phase === 'closed' && i.liveBids === 1)).toBe(
      true,
    );

    // Không còn bản ghi nào kẹt ở sent
    const sentList = await bulkBuyer.client.get(
      '/api/quotation-requests?status=sent&page=1&pageSize=20',
    );
    expect(sentList.body.total).toBe(0);

    // BQL và việc cần làm của nhà vườn đều phản ánh đúng trạng thái sau quét
    const adminUnfulfilled = await admin.get(
      '/api/admin/quotation-requests?status=unfulfilled&q=YC-DLE-&page=1&pageSize=20',
    );
    expect(adminUnfulfilled.status).toBe(200);
    expect(adminUnfulfilled.body.total).toBe(215);

    const work = await A.client.get('/api/my/work');
    expect(work.status).toBe(200);
    expect(work.body.awaitingBid.items.some((i) => bulkRequestIds.includes(i.id))).toBe(false);
  }, 30_000);
});
