import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  PASSWORD,
  adminClient,
  boot,
  day,
  isolatedTestDatabase,
  makeArtisan,
  makeBuyer,
  makeHistoricalOrder,
  openRequest,
  placeBid,
  uniq,
} from './helpers.mjs';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import { FarmChangeRequest } from '../../apps/api/dist/modules/artisans/farm-change-request.entity.js';
import { ArtisanProfile } from '../../apps/api/dist/modules/artisans/artisan-profile.entity.js';
import { Shipment } from '../../apps/api/dist/modules/logistics/logistics.entities.js';
import { Allocation } from '../../apps/api/dist/modules/orders/order.entities.js';
import { RfqLineItem } from '../../apps/api/dist/modules/quotations/quotation-lines.entities.js';
import { Dispute } from '../../apps/api/dist/modules/disputes/dispute.entities.js';
import { MediaFile } from '../../apps/api/dist/modules/media/media.entity.js';
import {
  FarmWallet,
  PaymentTransaction,
  Payout,
  PayoutEvent,
} from '../../apps/api/dist/modules/payments/payments.entities.js';
import {
  RetailCheckoutGroup,
  RetailOrder,
} from '../../apps/api/dist/modules/retail/retail.entities.js';

const MODERATOR_GROUPS = ['pendingArtisans', 'changeRequests'];
const COORDINATOR_GROUPS = [
  'coordination',
  'lateOrders',
  'disputes',
  'retailDisputes',
  'tourReports',
];
const FINANCE_GROUPS = ['receipts', 'refunds', 'payouts', 'settlements', 'retailSettlements'];
const ALL_GROUPS = [...MODERATOR_GROUPS, ...COORDINATOR_GROUPS, 'complaints', ...FINANCE_GROUPS];

/** Giao diện Ban quản lý: việc cần làm, đơn lẻ, sổ giao dịch, tìm đơn và tách lượt điều phối. */
describe('Giao diện Ban quản lý', () => {
  let db, ctx, admin, x, y, farm, order, categoryId, coordinated, planned;
  const staff = {};

  const work = async (client) => {
    const response = await client.get('/api/admin/work');
    expect(response.status).toBe(200);
    return response.body;
  };
  const ids = (group) => group.items.map((item) => item.id);

  async function operator(role) {
    const email = `${uniq(role.replace('_', ''))}@test.example`;
    await ctx.database.transaction((manager) =>
      ctx.app.get(AuthService).createAccount(manager, {
        role,
        email,
        fullName: `Nhân viên ${role}`,
        phone: '0911223344',
        password: PASSWORD,
        status: 'active',
      }),
    );
    const client = new Client(ctx.url);
    await client.login(email, PASSWORD);
    return client;
  }

  beforeAll(async () => {
    db = await isolatedTestDatabase();
    ctx = await boot({ databaseUrl: db.url });
    admin = await adminClient(ctx);
    for (const role of ['super_admin', 'moderator', 'coordinator', 'finance_admin', 'shipper'])
      staff[role] = await operator(role);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    x = await makeBuyer(ctx, 'bql-x');
    y = await makeBuyer(ctx, 'bql-y');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn Ban Quản Lý' });
    ({ order } = await makeHistoricalOrder(ctx, {
      admin,
      buyer: x,
      categoryId,
      quantity: 500,
      neededOn: day(ctx.clock, 25),
      bids: [{ artisan: farm, unitPrice: 3000, quantity: 500 }],
      lines: [{ bid: 0, quantity: 500 }],
    }));
    for (const title of ['Cúc chờ BQL lập phương án', 'Cúc đã gửi phương án']) {
      const request = await openRequest(ctx, y, categoryId, { title, quantity: 100 });
      expect((await placeBid(ctx, farm, request.id, { quantity: 100 })).status).toBe(200);
      expect(
        (await y.client.post(`/api/quotation-requests/${request.id}/request-coordination`)).status,
      ).toBe(200);
      if (title === 'Cúc đã gửi phương án') planned = request;
      else coordinated = request;
    }
    const bidId = (await y.client.get(`/api/quotation-requests/${planned.id}`)).body.bids[0].id;
    const plan = await staff.coordinator.post(`/api/admin/quotation-requests/${planned.id}/plans`, {
      lines: [{ bidId, quantity: 100 }],
    });
    expect(plan.status).toBe(201);
    expect(
      (
        await staff.coordinator.post(`/api/admin/plans/${plan.body.id}/send`, {
          version: plan.body.version,
        })
      ).status,
    ).toBe(200);
  });

  afterAll(async () => {
    await ctx?.close();
    await db?.close();
  });

  it('coordination=1 chỉ còn việc của BQL, waiting là phương án chờ khách', async () => {
    const list = async (value) =>
      (
        await staff.coordinator.get(`/api/admin/quotation-requests?coordination=${value}`)
      ).body.items.map((item) => item.id);
    expect(await list('1')).toEqual([coordinated.id]);
    expect(await list('waiting')).toEqual([planned.id]);
    expect(
      (await staff.coordinator.get('/api/admin/quotation-requests?coordination=2')).status,
    ).toBe(422);
  });

  it('tìm đơn theo mã, tiêu đề, khách mua và không vượt phạm vi được xem', async () => {
    const found = async (client, q, extra = '') => {
      const response = await client.get(`/api/orders?q=${encodeURIComponent(q)}${extra}`);
      expect(response.status).toBe(200);
      return response.body.items.map((item) => item.id);
    };
    for (const q of [order.code.toLowerCase(), 'LE 20/11', 'khach mua thu', `  ${order.code} `])
      expect(await found(staff.coordinator, q)).toEqual([order.id]);
    expect(await found(staff.coordinator, 'không có đơn nào')).toEqual([]);
    expect(await found(staff.coordinator, '%')).toEqual([]);
    expect(await found(x.client, order.code)).toEqual([order.id]);
    expect(await found(y.client, order.code)).toEqual([]);
    expect(await found(farm.client, order.code, '&as=farm')).toEqual([order.id]);
    expect((await staff.coordinator.get(`/api/orders?q=${'a'.repeat(81)}`)).status).toBe(422);
    expect((await staff.moderator.get('/api/orders?q=a')).status).toBe(403);
  });

  it('mỗi vai trò chỉ nhận nhóm việc được xử lý; vai trò khác bị từ chối', async () => {
    expect(Object.keys(await work(admin)).sort()).toEqual([...ALL_GROUPS].sort());
    expect(Object.keys(await work(staff.super_admin)).sort()).toEqual([...ALL_GROUPS].sort());
    expect(Object.keys(await work(staff.moderator))).toEqual(MODERATOR_GROUPS);
    expect(Object.keys(await work(staff.coordinator))).toEqual(COORDINATOR_GROUPS);
    expect(Object.keys(await work(staff.finance_admin))).toEqual(FINANCE_GROUPS);
    for (const client of [staff.shipper, x.client, farm.client])
      expect((await client.get('/api/admin/work')).status).toBe(403);
    expect((await new Client(ctx.url).get('/api/admin/work')).status).toBe(401);
  });

  it('gom đúng việc đang chờ và loại việc không còn làm được', async () => {
    const manager = ctx.database.manager;
    const allocation = order.allocations[0];
    const pending = await makeArtisan(ctx, admin, { name: 'Vườn đang chờ' });
    await manager.update(ArtisanProfile, pending.profileId, { status: 'pending' });
    const change = await manager.save(FarmChangeRequest, {
      artisanId: farm.profileId,
      submittedById: x.id,
      payloadJson: { name: 'Vườn tên mới' },
    });
    expect(
      (
        await x.client.post(`/api/allocations/${allocation.id}/complaints`, {
          content: 'Hoa giao đến bị dập nhiều, nhiều cành gãy nụ.',
        })
      ).status,
    ).toBe(201);

    const claim = await manager.save(Dispute, {
      allocationId: allocation.id,
      buyerId: x.id,
      reason: 'short_quantity',
      requestedRemedy: 'full_refund',
      description: 'Thiếu hoa khi nhận hàng.',
      status: 'under_mediation',
    });
    const group = await manager.save(RetailCheckoutGroup, { buyerId: x.id });
    const retail = await manager.save(RetailOrder, {
      buyerId: x.id,
      artisanId: farm.profileId,
      checkoutGroupId: group.id,
      status: 'delivered',
      paymentMethod: 'cod',
      deliveryAddressSnapshot: {
        recipientName: 'A',
        recipientPhone: '0987654321',
        address: 'B',
        ward: 'C',
        district: 'D',
      },
      timeSlot: '08:00-11:00',
      subtotalVnd: '100000',
      shippingFeeVnd: '0',
      totalVnd: '100000',
    });
    const retailClaim = await manager.save(Dispute, {
      retailOrderId: retail.id,
      buyerId: x.id,
      reason: 'short_quantity',
      requestedRemedy: 'full_refund',
      description: 'Thiếu hoa khi nhận hàng.',
      status: 'resolved',
      refundVnd: '50000',
    });

    await ctx.database.query(
      'UPDATE orders SET status = \'awaiting_deposit\', "depositDueAt" = $2 WHERE id = $1',
      [order.id, new Date(ctx.clock.now().getTime() + 86_400_000)],
    );
    const intent = (paymentRef, expiresIn) =>
      manager.save(PaymentTransaction, {
        orderId: order.id,
        provider: 'manual_bank',
        type: 'deposit',
        status: 'initiated',
        amountVnd: '450000',
        paymentRef,
        expiresAt: new Date(ctx.clock.now().getTime() + expiresIn),
      });
    const waiting = await intent('VBLOOM-WAIT', 3_600_000);
    const noProof = await intent('VBLOOM-NOPROOF', 3_600_000);
    const expired = await intent('VBLOOM-EXPIRED', -1000);
    const settled = await intent('VBLOOM-DONE', 3_600_000);
    for (const owner of [waiting, expired, settled])
      await manager.save(MediaFile, {
        ownerType: 'payment-bank-proof',
        ownerId: owner.id,
        visibility: 'private',
        width: 10,
        height: 10,
      });
    await manager.save(PaymentTransaction, {
      orderId: order.id,
      intentId: settled.id,
      provider: 'manual_bank',
      type: 'deposit',
      status: 'settled',
      amountVnd: '450000',
      paymentRef: 'VBLOOM-DONE',
    });

    await manager.save(FarmWallet, { artisanId: farm.profileId });
    const payout = async (status) => {
      const row = await manager.save(Payout, {
        artisanId: farm.profileId,
        requestedById: x.id,
        amountVnd: '200000',
        bankSnapshot: {},
      });
      await manager.insert(PayoutEvent, {
        payoutId: row.id,
        status: 'requested',
        actorId: x.id,
      });
      if (status !== 'requested')
        await manager.insert(PayoutEvent, { payoutId: row.id, status, actorId: x.id });
      return row;
    };
    const open = await payout('approved');
    await payout('rejected');

    let body = await work(admin);
    expect(ids(body.pendingArtisans)).toEqual([pending.profileId]);
    expect(body.changeRequests.items[0]).toMatchObject({ id: change.id, subtitle: 'Đổi tên' });
    expect(body.coordination).toMatchObject({
      total: 1,
      items: [{ id: coordinated.id, title: coordinated.title, dueOn: coordinated.neededOn }],
    });
    expect(body.lateOrders.total).toBe(0);
    expect(ids(body.disputes)).toEqual([claim.id]);
    expect(ids(body.settlements)).toEqual([]);
    expect(ids(body.retailDisputes)).toEqual([]);
    expect(body.retailSettlements.items[0]).toMatchObject({
      id: retailClaim.id,
      title: expect.stringMatching(/^BL-/),
    });
    expect(ids(body.complaints)).toEqual([order.id]);
    // Yêu cầu đã quá hạn nhưng có biên lai thì vẫn chờ tài chính trả lời.
    expect(ids(body.receipts)).toEqual([waiting.id, expired.id]);
    expect(body.receipts.items[0]).toMatchObject({ title: 'VBLOOM-WAIT', dueOn: null });
    expect(ids(body.payouts)).toEqual([open.id]);
    expect(ids(body.receipts)).not.toContain(noProof.id);

    await manager.update(Dispute, claim.id, { status: 'resolved', refundVnd: '1000' });
    await manager.update(Dispute, retailClaim.id, { status: 'under_mediation' });
    await manager.update(Allocation, allocation.id, { committedOn: day(ctx.clock, -1) });
    body = await work(admin);
    expect(ids(body.disputes)).toEqual([]);
    expect(ids(body.settlements)).toEqual([claim.id]);
    expect(ids(body.retailDisputes)).toEqual([retailClaim.id]);
    expect(ids(body.retailSettlements)).toEqual([]);
    const late = (await admin.get('/api/orders?late=1')).body;
    expect(ids(body.lateOrders)).toEqual(late.items.map((item) => item.id));
    expect(body.lateOrders.items[0]).toMatchObject({ id: order.id, dueOn: order.neededOn });

    // Việc đầu nhóm là dòng đầu của danh sách tương ứng.
    const second = await makeArtisan(ctx, admin, { name: 'Vườn chờ lâu hơn' });
    await manager.update(ArtisanProfile, second.profileId, { status: 'pending' });
    // Hồ sơ lập sau nhưng cập nhật sớm hơn: thứ tự theo lần cập nhật, không theo lúc tạo.
    await ctx.database.query('UPDATE artisan_profiles SET "updatedAt" = $2 WHERE id = $1', [
      second.profileId,
      new Date(Date.UTC(2026, 0, 1)),
    ]);
    const later = await openRequest(ctx, y, categoryId, { title: 'Cúc nhờ điều phối sau' });
    expect((await placeBid(ctx, farm, later.id, { quantity: 100 })).status).toBe(200);
    expect(
      (await y.client.post(`/api/quotation-requests/${later.id}/request-coordination`)).status,
    ).toBe(200);
    body = await work(admin);
    const first = async (url) => (await admin.get(url)).body.items[0];
    const artisanRow = await first('/api/admin/artisans?status=pending');
    expect(artisanRow.id).toBe(second.profileId);
    expect(body.pendingArtisans.items[0]).toMatchObject({
      id: artisanRow.id,
      at: artisanRow.updatedAt,
    });
    const requestRow = await first('/api/admin/quotation-requests?coordination=1');
    expect(body.coordination.items[0]).toMatchObject({
      id: requestRow.id,
      at: requestRow.coordinationRequestedAt,
    });
    expect(body.lateOrders.items[0].id).toBe((await first('/api/orders?late=1')).id);

    // Trả tối đa 5 việc chờ lâu nhất, tổng vẫn đếm đủ.
    const at = (days) => new Date(Date.UTC(2026, 0, days));
    for (const days of [6, 2, 5, 1, 4, 3])
      await manager.save(FarmChangeRequest, {
        artisanId: farm.profileId,
        submittedById: x.id,
        payloadJson: { address: 'Mới' },
        createdAt: at(days),
      });
    const { changeRequests } = await work(staff.moderator);
    expect(changeRequests.total).toBe(7);
    expect(changeRequests.items.map((item) => item.at)).toEqual(
      [1, 2, 3, 4, 5].map((days) => at(days).toISOString()),
    );
  });

  it('sổ giao dịch lọc ở máy chủ và không lặp mã đã đối soát', async () => {
    const list = async (query = '') => {
      const response = await staff.finance_admin.get(`/api/admin/finance/transactions${query}`);
      expect(response.status).toBe(200);
      return response.body;
    };
    const all = await list();
    const done = all.items.filter((item) => item.paymentRef === 'VBLOOM-DONE');
    expect(done.map((item) => item.status)).toEqual(['settled']);
    expect(all.total).toBe(4);
    // Cùng dạng dữ liệu với `payments` của `/api/admin/finance`, vốn giữ nguyên.
    const ledger = (await staff.finance_admin.get('/api/admin/finance')).body.payments;
    expect(ledger).toHaveLength(5);
    expect(all.items[0]).toEqual(ledger.find((item) => item.id === all.items[0].id));
    expect((await list('?status=initiated')).total).toBe(3);
    expect((await list('?status=settled&provider=manual_bank')).total).toBe(1);
    expect((await list('?provider=momo')).total).toBe(0);
    expect((await list('?q=noproof')).items.map((item) => item.paymentRef)).toEqual([
      'VBLOOM-NOPROOF',
    ]);
    const second = await list('?pageSize=3&page=2');
    expect(second).toMatchObject({ total: 4, items: [expect.anything()] });
    expect((await staff.finance_admin.get('/api/admin/finance/transactions?status=x')).status).toBe(
      422,
    );
    for (const client of [staff.coordinator, staff.moderator, staff.shipper, x.client])
      expect((await client.get('/api/admin/finance/transactions')).status).toBe(403);
  });

  it('đơn lẻ cho BQL: lọc, tìm, đúng trường và đúng vai trò', async () => {
    const list = async (client, query = '') => client.get(`/api/admin/retail-orders${query}`);
    for (const client of [admin, staff.super_admin, staff.coordinator, staff.finance_admin]) {
      const response = await list(client);
      expect(response.status).toBe(200);
      expect(response.body.total).toBe(1);
    }
    const [item] = (await list(admin)).body.items;
    expect(Object.keys(item).sort()).toEqual(
      [
        'batchRevoked',
        'buyerName',
        'canAcknowledge',
        'canCancel',
        'code',
        'createdAt',
        'expectedDeliveryEnd',
        'farmName',
        'id',
        'missingAcknowledgedAt',
        'overdue',
        'reportedMissingAt',
        'status',
        'suspended',
        'totalVnd',
        'version',
      ].sort(),
    );
    expect(item).toMatchObject({ farmName: 'Vườn Ban Quản Lý', totalVnd: '100000' });
    for (const q of [item.code.toLowerCase(), 'ban quan ly', 'khach mua'])
      expect((await list(admin, `?q=${encodeURIComponent(q)}`)).body.total).toBe(1);
    expect((await list(admin, '?q=khongco')).body.total).toBe(0);
    expect((await list(admin, '?status=delivered')).body.total).toBe(1);
    expect((await list(admin, '?status=cancelled')).body.total).toBe(0);
    expect((await list(admin, '?status=x')).status).toBe(422);
    expect((await list(admin, '?page=2')).body).toEqual({ total: 1, items: [] });
    for (const client of [staff.moderator, staff.shipper, x.client, farm.client])
      expect((await list(client)).status).toBe(403);
  });

  it('chuyến giao kèm đơn vị của đơn, null khi các dòng khác đơn vị', async () => {
    const manager = ctx.database.manager;
    await manager.insert(Shipment, {
      allocationId: order.allocations[0].id,
      mode: 'farm_delivery',
      timeSlot: '08:00-11:00',
      plannedQty: 500,
    });
    const rows = async () =>
      (await staff.coordinator.get(`/api/orders/${order.id}/shipments`)).body;
    expect((await rows())[0]).toMatchObject({ unit: 'canh', plannedQty: 500 });
    // Yêu cầu đã có dòng 0 (đơn vị cành); thêm dòng thứ hai khác đơn vị.
    await manager.insert(RfqLineItem, {
      requestId: order.requestId,
      lineIndex: 1,
      categoryId,
      title: 'Dòng bó',
      quantity: 10,
      unit: 'bo',
    });
    expect((await rows())[0].unit).toBeNull();
  });
});
