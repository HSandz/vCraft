import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import { TwoFactorService } from '../../apps/api/dist/modules/auth/two-factor.service.js';
import {
  ADMIN,
  adminClient,
  boot,
  Client,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  openRequest,
  PASSWORD,
  placeBid,
  uniq,
} from './helpers.mjs';

const write = (client, path, json, key = randomUUID()) =>
  client.request('POST', path, { headers: { 'Idempotency-Key': key }, json });

const HOUR = 3_600_000;
const PRICE = 10_000;
const REASON = 'Xe hỏng giữa đường';

describe('đơn sỉ: lối thoát khi giao hỏng, giao thiếu và quá hạn giao bù', () => {
  let ctx, admin, buyer, f1, f2, coordinator, finance, shipper;

  async function operator(role) {
    const email = `${uniq(role)}@test.example`;
    const account = await ctx.database.transaction((manager) =>
      ctx.app.get(AuthService).createAccount(manager, {
        role,
        email,
        fullName: role,
        phone: '0911223344',
        password: PASSWORD,
        status: 'active',
      }),
    );
    const client = new Client(ctx.url);
    await client.login(email, PASSWORD);
    return { client, email, id: account.id };
  }

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'ws');
    f1 = await makeArtisan(ctx, admin, { name: 'Vườn Lối thoát Một' });
    f2 = await makeArtisan(ctx, admin, { name: 'Vườn Lối thoát Hai' });
    coordinator = await operator('coordinator');
    finance = await operator('finance_admin');
    shipper = await operator('shipper');
    // Xác thực hai lớp đã có ca riêng; ở đây chỉ kiểm luồng tiền của quyết toán.
    vi.spyOn(TwoFactorService.prototype, 'requireStepUp').mockResolvedValue(undefined);
  }, 120_000);
  afterAll(async () => {
    vi.restoreAllMocks();
    await ctx?.close();
  });

  const orderOf = async (id) => (await buyer.client.get(`/api/orders/${id}`)).body;
  const partOf = async (orderId, id) =>
    (await orderOf(orderId)).allocations.find((part) => part.id === id);
  const shipmentsOf = async (orderId) =>
    (await buyer.client.get(`/api/orders/${orderId}/shipments`)).body;
  const shipmentOf = async (orderId, id) =>
    (await shipmentsOf(orderId)).find((row) => row.id === id);

  async function sale({ payUpfront = true, quantity = 1000 } = {}) {
    const request = await openRequest(ctx, buyer, f1.product.categoryId, {
      scope: 'targeted',
      targetArtisanSlug: f1.slug,
      quantity,
      unit: 'canh',
    });
    const bid = (await placeBid(ctx, f1, request.id, { quantity, unitPrice: PRICE })).body.myBid;
    const accepted = await write(buyer.client, `/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
      payUpfront,
    });
    expect(accepted.status).toBe(200);
    await pay(accepted.body.id);
    return { order: accepted.body, part: accepted.body.allocations[0] };
  }

  async function twoFarmSale() {
    const request = await openRequest(ctx, buyer, f1.product.categoryId, { quantity: 1000 });
    for (const farm of [f1, f2])
      await placeBid(ctx, farm, request.id, { quantity: 500, unitPrice: PRICE });
    await buyer.client.post(`/api/quotation-requests/${request.id}/request-coordination`);
    const bids = (await buyer.client.get(`/api/quotation-requests/${request.id}`)).body.bids;
    const plan = await admin.post(`/api/admin/quotation-requests/${request.id}/plans`, {
      lines: bids.map((bid) => ({ bidId: bid.id, quantity: 500 })),
    });
    expect(plan.status).toBe(201);
    const sent = await write(admin, `/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    const accepted = await write(
      buyer.client,
      `/api/quotation-requests/${request.id}/accept-plan`,
      {
        planId: plan.body.id,
        planVersion: sent.body.version,
        payUpfront: true,
      },
    );
    expect(accepted.status).toBe(200);
    await pay(accepted.body.id);
    const part = (farm) => accepted.body.allocations.find((a) => a.artisan.slug === farm.slug);
    return { order: accepted.body, first: part(f1), second: part(f2) };
  }

  async function pay(orderId) {
    const intent = await write(buyer.client, `/api/orders/${orderId}/payments`, {
      provider: 'vnpay',
    });
    expect((await buyer.client.post(`/api/payments/${intent.body.id}/simulate`)).status).toBe(200);
  }

  async function pack(farm, part) {
    for (const step of ['start', 'pack'])
      expect((await farm.client.post(`/api/allocations/${part.id}/${step}`)).status).toBe(200);
  }

  async function plan(farm, part, plannedQty = part.quantity) {
    const result = await write(farm.client, `/api/allocations/${part.id}/shipments`, {
      mode: 'farm_delivery',
      timeSlot: '04:00-07:00',
      changeNote: 'Khách đã đồng ý đổi từ nhận tại vườn sang giao tận nơi.',
      agreedAddress: 'Điểm giao thử tại Hà Nội',
      plannedQty,
    });
    expect(result.status).toBe(201);
    return result.body.id;
  }

  const dispatch = async (actor, id) =>
    expect((await write(actor.client, `/api/shipments/${id}/dispatch`)).status).toBe(200);

  async function photo(client, ownerType, ownerId) {
    const result = await client.request('POST', '/api/media', {
      form: formWith({ ownerType, ownerId }, [await jpeg('a.jpg', { width: 400, height: 300 })]),
    });
    expect(result.status).toBe(201);
  }

  const proof = async (orderId, id) => ({
    otp: (await shipmentOf(orderId, id)).otp,
    recipientName: 'Khách nhận',
  });

  async function handover(actor, orderId, id) {
    await dispatch(actor, id);
    await photo(actor.client, 'shipment-pod', id);
    const done = await write(
      actor.client,
      `/api/shipments/${id}/deliver`,
      await proof(orderId, id),
    );
    expect(done.status).toBe(200);
  }

  const confirm = (orderId, allocationId) =>
    write(buyer.client, `/api/orders/${orderId}/allocations/${allocationId}/confirm`);

  /** Ký quỹ của phần hàng và khớp ví `pendingEscrowVnd` với sổ của từng nhà vườn. */
  async function held(allocationId) {
    const [row] = await ctx.database.query(
      `SELECT "balanceAfterVnd" AS balance FROM escrow_ledger WHERE "allocationId" = $1 ORDER BY sequence DESC LIMIT 1`,
      [allocationId],
    );
    return Number(row?.balance ?? 0);
  }
  async function refunded(allocationId) {
    const [row] = await ctx.database.query(
      `SELECT COALESCE(SUM("amountVnd"), 0) AS total FROM escrow_ledger WHERE "allocationId" = $1 AND "entryType" = 'refund_buyer'`,
      [allocationId],
    );
    return Number(row.total);
  }
  async function expectWalletsMatchLedger() {
    const rows = await ctx.database.query(
      `SELECT w."artisanId", w."pendingEscrowVnd" AS pending, COALESCE(SUM(last.balance), 0) AS ledger
       FROM farm_wallets w
       LEFT JOIN allocations a ON a."artisanId" = w."artisanId"
       LEFT JOIN LATERAL (
         SELECT "balanceAfterVnd" AS balance FROM escrow_ledger
         WHERE "allocationId" = a.id ORDER BY sequence DESC LIMIT 1
       ) last ON true
       WHERE w."artisanId" IN (SELECT id FROM artisan_profiles WHERE slug = ANY($1))
       GROUP BY w."artisanId", w."pendingEscrowVnd"`,
      [[f1.slug, f2.slug]],
    );
    // Chỉ xét hai vườn của file này: ví vườn khác còn gồm ký quỹ đơn lẻ, tham quan.
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(Number(row.pending)).toBe(Number(row.ledger));
  }

  async function advance(hours) {
    ctx.clock.set(new Date(ctx.clock.now().getTime() + hours * HOUR));
    await ctx.sweep();
    // Phiên đăng nhập hết hạn theo đồng hồ giả.
    for (const actor of [buyer, f1, f2, coordinator, finance, shipper])
      await actor.client.login(actor.email, PASSWORD);
    await admin.login(ADMIN.email, ADMIN.password);
  }

  async function claim(orderId, allocationId, remedy, extra = {}) {
    const draft = await write(
      buyer.client,
      `/api/orders/${orderId}/allocations/${allocationId}/disputes`,
      {
        reason: 'damaged_in_transit',
        requestedRemedy: remedy,
        description: 'Hoa dập nát nhiều khi nhận hàng.',
        ...extra,
      },
    );
    expect(draft.status).toBe(201);
    await photo(buyer.client, 'dispute-buyer', draft.body.id);
    const sent = await write(buyer.client, `/api/disputes/${draft.body.id}/submit`, {
      version: draft.body.version,
    });
    expect(sent.status).toBe(200);
    await advance(25);
    return (await buyer.client.get(`/api/disputes/${draft.body.id}`)).body;
  }
  const verdict = (dispute, value, extra = {}) =>
    write(coordinator.client, `/api/disputes/${dispute.id}/verdict`, {
      version: dispute.version,
      verdict: value,
      note: 'Theo ảnh đối chứng',
      ...extra,
    });
  const settle = (dispute) =>
    write(finance.client, `/api/disputes/${dispute.id}/settle`, { version: dispute.version });
  const detail = async (id) => (await buyer.client.get(`/api/disputes/${id}`)).body;

  it('hủy được phần đã đóng gói trong bảng kê khi vườn kia đã giao', async () => {
    const { order, first, second } = await twoFarmSale();
    await pack(f1, first);
    await pack(f2, second);
    const manifest = await write(coordinator.client, `/api/orders/${order.id}/manifests`, {
      allocationIds: [first.id, second.id],
      timeSlot: '04:00-07:00',
      changeNote: 'Khách đã đồng ý đổi từ nhận tại vườn sang giao tận nơi.',
      agreedAddress: 'Điểm giao thử tại Hà Nội',
      shipperId: shipper.id,
    });
    expect(manifest.status).toBe(201);
    const rows = await shipmentsOf(order.id);
    const trip = (part) => rows.find((row) => row.allocationId === part.id).id;
    await handover(shipper, order.id, trip(first));

    const whole = await write(admin, `/api/admin/orders/${order.id}/cancel`, { reason: REASON });
    expect(whole.body.code).toBe('HAS_DELIVERED_PART');
    const path = `/api/admin/allocations/${second.id}/cancel`;
    expect((await write(coordinator.client, path, { reason: REASON })).status).toBe(403);
    expect((await write(admin, path, { reason: REASON })).status).toBe(200);
    expect((await write(admin, path, { reason: REASON })).status).toBe(409);

    expect((await shipmentOf(order.id, trip(second))).status).toBe('cancelled');
    expect(await held(second.id)).toBe(0);
    expect(await refunded(second.id)).toBe(500 * PRICE);
    expect((await orderOf(order.id)).status).toBe('delivered');
    expect((await confirm(order.id, first.id)).status).toBe(200);
    expect(await held(first.id)).toBe(0);
    expect((await orderOf(order.id)).status).toBe('completed');
    await expectWalletsMatchLedger();
  });

  it('hủy cả đơn báo cho người giao của mọi chuyến chưa khởi hành', async () => {
    const { order, first, second } = await twoFarmSale();
    await pack(f1, first);
    await pack(f2, second);
    const manifest = await write(coordinator.client, `/api/orders/${order.id}/manifests`, {
      allocationIds: [first.id, second.id],
      timeSlot: '04:00-07:00',
      changeNote: 'Khách đã đồng ý đổi từ nhận tại vườn sang giao tận nơi.',
      agreedAddress: 'Điểm giao thử tại Hà Nội',
      shipperId: shipper.id,
    });
    expect(manifest.status).toBe(201);
    const cancelled = async () =>
      (await shipper.client.get('/api/notifications')).body.items.filter(
        (item) => item.type === 'shipment.cancelled',
      ).length;
    const before = await cancelled();
    const done = await write(admin, `/api/admin/orders/${order.id}/cancel`, { reason: REASON });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(await cancelled()).toBe(before + 2);
    const messages = (await shipper.client.get('/api/notifications')).body.items;
    for (const id of manifest.body.shipmentIds) {
      expect(messages).toContainEqual(
        expect.objectContaining({ type: 'shipment.cancelled', link: `/giao-hang?chuyen=${id}` }),
      );
      const feed = (await shipper.client.get(`/api/my/shipments?historyPage=1&tripId=${id}`)).body;
      expect(feed.items).toEqual([expect.objectContaining({ id, status: 'cancelled' })]);
    }
    await expectWalletsMatchLedger();
  });

  it('hủy cả đơn có phần đã đóng gói và chuyến chờ, chỉ hoàn số đã đặt cọc', async () => {
    const { order, part } = await sale({ payUpfront: false });
    await pack(f1, part);
    const trip = await plan(f1, part);
    const done = await write(admin, `/api/admin/orders/${order.id}/cancel`, { reason: REASON });
    expect(done.status).toBe(200);
    expect((await shipmentOf(order.id, trip)).status).toBe('cancelled');
    expect((await partOf(order.id, part.id)).status).toBe('cancelled');
    expect(await held(part.id)).toBe(0);
    expect(await refunded(part.id)).toBe((1000 * PRICE * 30) / 100);
    await expectWalletsMatchLedger();
  });

  it('giao không thành công đưa chuyến về chờ, bỏ mã và ảnh cũ rồi giao lại được', async () => {
    const { order, part } = await sale();
    await pack(f1, part);
    const trip = await plan(f1, part);
    const path = `/api/shipments/${trip}/fail`;
    expect((await write(f1.client, path, { reason: REASON })).status).toBe(409);
    await dispatch(f1, trip);
    await photo(f1.client, 'shipment-pod', trip);
    const old = await proof(order.id, trip);
    const wrong = { ...old, otp: old.otp === '0000' ? '1111' : '0000' };
    for (let i = 0; i < 8; i++)
      expect((await write(f1.client, `/api/shipments/${trip}/deliver`, wrong)).status).toBe(403);
    expect((await write(f1.client, `/api/shipments/${trip}/deliver`, old)).status).toBe(429);

    for (const url of [
      `/api/admin/orders/${order.id}/cancel`,
      `/api/admin/allocations/${part.id}/cancel`,
    ]) {
      const blocked = await write(admin, url, { reason: REASON });
      // Đơn một phần: hủy riêng phần cũng phải nói đúng lý do.
      expect(blocked.body.code).toBe('SHIPMENT_IN_TRANSIT');
    }
    const complaint = await write(buyer.client, `/api/allocations/${part.id}/complaints`, {
      content: 'Đã quá khung giờ mà hàng chưa tới.',
    });
    expect(complaint.status).toBe(201);

    expect((await write(buyer.client, path, { reason: REASON })).status).toBe(403);
    expect((await write(f2.client, path, { reason: REASON })).status).toBe(403);
    expect((await write(shipper.client, path, { reason: REASON })).status).toBe(403);
    expect((await write(f1.client, path, { reason: 'x' })).status).toBe(422);
    const key = randomUUID();
    const failed = await write(f1.client, path, { reason: REASON }, key);
    expect(failed.body).toEqual({ status: 'planned', allocationStatus: 'packed' });
    expect((await write(f1.client, path, { reason: REASON }, key)).body).toEqual(failed.body);
    expect((await write(f1.client, path, { reason: REASON })).status).toBe(409);
    const back = await shipmentOf(order.id, trip);
    expect(back).toMatchObject({ status: 'planned', photos: [] });
    expect(back.otp).toBeUndefined();

    await dispatch(f1, trip);
    const next = await proof(order.id, trip);
    const noPhoto = await write(f1.client, `/api/shipments/${trip}/deliver`, next);
    expect(noPhoto.body.code).toBe('POD_PHOTO_REQUIRED');
    await photo(f1.client, 'shipment-pod', trip);
    expect((await write(f1.client, `/api/shipments/${trip}/deliver`, next)).status).toBe(200);
    expect((await confirm(order.id, part.id)).status).toBe(200);
    expect(await held(part.id)).toBe(0);
    await expectWalletsMatchLedger();
  });

  it('hủy chuyến chờ theo đúng quyền rồi lập lại được', async () => {
    const { order, part } = await sale();
    await pack(f1, part);
    const trip = await plan(f1, part);
    const path = `/api/shipments/${trip}/cancel`;
    for (const actor of [buyer, f2, shipper])
      expect((await write(actor.client, path, { reason: REASON })).status).toBe(403);
    expect((await write(f1.client, path, { reason: REASON })).status).toBe(200);
    expect((await write(f1.client, path, { reason: REASON })).status).toBe(409);

    const outsourced = await write(coordinator.client, `/api/allocations/${part.id}/shipments`, {
      mode: '3pl',
      timeSlot: '08:00-11:00',
      changeNote: 'Khách đã đồng ý đổi từ nhận tại vườn sang giao tận nơi.',
      agreedAddress: 'Điểm giao thử tại Hà Nội',
      plannedQty: part.quantity,
      shipperId: shipper.id,
    });
    expect(outsourced.status).toBe(201);
    const second = `/api/shipments/${outsourced.body.id}`;
    expect((await write(f1.client, second + '/cancel', { reason: REASON })).status).toBe(403);
    await dispatch(shipper, outsourced.body.id);
    expect((await write(coordinator.client, second + '/cancel', { reason: REASON })).status).toBe(
      409,
    );
    expect((await write(shipper.client, second + '/fail', { reason: REASON })).status).toBe(200);
    expect((await write(coordinator.client, second + '/cancel', { reason: REASON })).status).toBe(
      200,
    );
    await handover(f1, order.id, await plan(f1, part));
    expect((await confirm(order.id, part.id)).status).toBe(200);
    expect(await held(part.id)).toBe(0);
    await expectWalletsMatchLedger();
  });

  async function shortSale() {
    const { order, part } = await sale();
    await pack(f1, part);
    await handover(f1, order.id, await plan(f1, part, 600));
    return { order, part };
  }
  const closeShort = (client, part, key) =>
    write(client, `/api/admin/allocations/${part.id}/close-short`, { reason: REASON }, key);

  it('chốt giao thiếu rồi kiểm nhận thì hoàn đúng phần chưa giao', async () => {
    const { order, part } = await shortSale();
    const rest = await plan(f1, part, 400);
    expect((await closeShort(coordinator.client, part)).body.code).toBe('SHIPMENT_STILL_OPEN');
    await dispatch(f1, rest);
    const failed = await write(f1.client, `/api/shipments/${rest}/fail`, { reason: REASON });
    // Đã giao một phần nên phần hàng vẫn đang giao.
    expect(failed.body.allocationStatus).toBe('in_transit');
    const hasDelivered = await write(admin, `/api/admin/orders/${order.id}/cancel`, {
      reason: REASON,
    });
    expect(hasDelivered.body.code).toBe('HAS_DELIVERED_PART');
    await write(f1.client, `/api/shipments/${rest}/cancel`, { reason: REASON });

    expect((await closeShort(f1.client, part)).status).toBe(403);
    expect((await closeShort(buyer.client, part)).status).toBe(403);
    const key = randomUUID();
    const closed = await closeShort(coordinator.client, part, key);
    expect(closed.body).toEqual({ status: 'delivered', deliveredQty: 600 });
    expect((await closeShort(coordinator.client, part, key)).body).toEqual(closed.body);
    expect((await closeShort(coordinator.client, part)).status).toBe(409);
    expect(await partOf(order.id, part.id)).toMatchObject({
      status: 'delivered',
      shortfallReason: REASON,
      shortRefundVnd: 400 * PRICE,
    });
    expect(await held(part.id)).toBe(1000 * PRICE);

    await advance(49);
    expect((await partOf(order.id, part.id)).status).toBe('confirmed');
    expect(await refunded(part.id)).toBe(400 * PRICE);
    expect(await held(part.id)).toBe(0);
    await expectWalletsMatchLedger();
  });

  it('phán quyết thấp hơn phần chưa giao vẫn hoàn đủ, cao hơn thì theo phán quyết', async () => {
    for (const [amount, expected] of [
      [null, 400 * PRICE],
      [700 * PRICE, 700 * PRICE],
    ]) {
      const { order, part } = await shortSale();
      expect((await closeShort(coordinator.client, part)).status).toBe(200);
      const dispute = await claim(order.id, part.id, 'full_refund');
      expect(dispute.shortRefundVnd).toBe(String(400 * PRICE));
      const decided = amount
        ? await verdict(dispute, 'partial_refund', { refundVnd: String(amount) })
        : await verdict(dispute, 'rejected');
      expect((await settle(decided.body)).status).toBe(200);
      expect(await refunded(part.id)).toBe(expected);
      expect(await held(part.id)).toBe(0);
    }
    await expectWalletsMatchLedger();
  });

  it('giao bù đúng hạn đưa phần hàng về chờ kiểm nhận, kể cả phần đã chốt thiếu', async () => {
    const { order, part } = await shortSale();
    await closeShort(coordinator.client, part);
    const dispute = await claim(order.id, part.id, 'replacement_delivery');
    const decided = await verdict(dispute, 'replacement');
    const settled = await settle(decided.body);
    expect(settled.body.status).toBe('closed');
    expect(Date.parse(settled.body.replacementDueAt)).toBe(ctx.clock.now().getTime() + 48 * HOUR);
    const trip = (await shipmentsOf(order.id)).find((row) => row.replacementDisputeId);
    expect(trip).toMatchObject({
      plannedQty: 600,
      status: 'planned',
      timeSlot: '04:00-07:00',
      deliveryAddress: 'Điểm giao thử tại Hà Nội',
      replacementDueAt: settled.body.replacementDueAt,
    });
    const work = (await f1.client.get('/api/my/work')).body;
    expect(work.operations).toContainEqual(
      expect.objectContaining({
        id: trip.id,
        action: 'dispatch',
        dueKind: 'replacement',
        dueAt: trip.replacementDueAt,
      }),
    );
    expect((await detail(dispute.id)).replacementStatus).toBe('planned');
    expect(await partOf(order.id, part.id)).toMatchObject({
      disputeId: dispute.id,
      disputeStatus: 'replacement',
      disputeDueAt: trip.replacementDueAt,
      replacementShipmentId: trip.id,
    });
    const cancelled = await write(coordinator.client, `/api/shipments/${trip.id}/cancel`, {
      reason: REASON,
    });
    expect(cancelled.body.code).toBe('REPLACEMENT_SHIPMENT');
    await handover(f1, order.id, trip.id);
    expect((await partOf(order.id, part.id)).status).toBe('delivered');
    // Khi đã giao thì không nhắc giao bù nữa, dù vẫn trong hạn 48 giờ.
    expect((await detail(dispute.id)).replacementStatus).toBe('delivered');
    expect(await partOf(order.id, part.id)).toMatchObject({
      disputeId: dispute.id,
      disputeStatus: 'closed',
      disputeDueAt: null,
      replacementShipmentId: null,
    });
    expect((await f1.client.get('/api/disputes?as=farm')).body).toContainEqual(
      expect.objectContaining({ id: dispute.id, replacementStatus: 'delivered' }),
    );
    await advance(49);
    expect((await detail(dispute.id)).status).toBe('closed');
    expect(await refunded(part.id)).toBe(400 * PRICE);
    expect(await held(part.id)).toBe(0);
    await expectWalletsMatchLedger();
  });

  it('quá hạn giao bù thì hủy chuyến, mở lại khiếu nại và chỉ còn hoàn tiền hoặc bác', async () => {
    const { order, part } = await sale();
    const path = `/api/allocations/${part.id}`;
    expect((await f1.client.post(path + '/start')).status).toBe(200);
    expect((await f1.client.put(path + '/batches', { batchIds: [f1.batch.id] })).status).toBe(200);
    expect((await f1.client.post(path + '/pack')).status).toBe(200);
    await handover(f1, order.id, await plan(f1, part));
    const dispute = await claim(order.id, part.id, 'replacement_delivery');
    const decided = await verdict(dispute, 'replacement');
    await settle(decided.body);
    const trip = (await shipmentsOf(order.id)).find((row) => row.replacementDisputeId);
    const moderation = '/api/admin/batches/' + f1.batch.id;
    expect(
      (await admin.post(moderation + '/revoke', { reason: 'Vườn đang xác minh nguồn gốc hoa.' }))
        .status,
    ).toBe(200);
    expect((await shipmentOf(order.id, trip.id)).blockedReason).toContain('thu hồi');
    expect((await write(f1.client, `/api/shipments/${trip.id}/dispatch`)).body.code).toBe(
      'BATCH_REVOKED',
    );
    expect((await admin.post(moderation + '/restore')).status).toBe(200);
    // Khôi phục nhật ký không tự mở bán lại sản phẩm duy nhất của vườn.
    expect((await f1.client.post(`/api/my/products/${f1.product.id}/show`)).status).toBe(200);
    await dispatch(f1, trip.id);
    const failed = await write(f1.client, `/api/shipments/${trip.id}/fail`, { reason: REASON });
    expect(failed.body).toEqual({ status: 'planned', allocationStatus: 'disputed' });
    await dispatch(f1, trip.id);

    await advance(47.99);
    expect((await detail(dispute.id)).status).toBe('closed');
    const input = await proof(order.id, trip.id);
    await photo(f1.client, 'shipment-pod', trip.id);
    ctx.clock.set(new Date(trip.replacementDueAt));
    const expired = await shipmentOf(order.id, trip.id);
    expect(expired.otp).toBeUndefined();
    expect(expired.blockedReason).toContain('hết hạn giao bù');
    const refused = await write(f1.client, `/api/shipments/${trip.id}/deliver`, input);
    expect(refused).toMatchObject({ status: 409, body: { code: 'REPLACEMENT_EXPIRED' } });
    await advance(2);
    await ctx.sweep();
    const reopened = await detail(dispute.id);
    expect(reopened).toMatchObject({
      status: 'under_mediation',
      replacementStatus: 'cancelled',
      verdict: null,
      refundVnd: null,
    });
    expect(reopened.replacementDueAt).toBeTruthy();
    expect((await shipmentOf(order.id, trip.id)).status).toBe('cancelled');
    expect(await held(part.id)).toBe(1000 * PRICE);
    const freezes = await ctx.database.query(
      `SELECT "idempotencyKey" AS key FROM escrow_ledger WHERE "allocationId" = $1 AND "entryType" = 'freeze' ORDER BY sequence`,
      [part.id],
    );
    expect(freezes.map((row) => row.key)).toEqual([
      `freeze:${dispute.id}`,
      `freeze:${dispute.id}:2`,
    ]);

    const again = await verdict(reopened, 'replacement');
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REPLACEMENT_NOT_ALLOWED');
    const refund = await verdict(reopened, 'full_refund');
    expect(refund.status).toBe(200);
    expect((await settle(refund.body)).status).toBe(200);
    expect((await settle(refund.body)).status).toBe(409);
    expect((await partOf(order.id, part.id)).status).toBe('confirmed');
    expect(await refunded(part.id)).toBe(1000 * PRICE);
    expect(await held(part.id)).toBe(0);
    await expectWalletsMatchLedger();
  });

  it('báo khách khi vườn rút chào giá và chặn chấp nhận khi email chưa xác minh', async () => {
    const request = await openRequest(ctx, buyer, f1.product.categoryId, { quantity: 1000 });
    for (const farm of [f1, f2]) {
      const placed = await placeBid(ctx, farm, request.id, { quantity: 1000, unitPrice: PRICE });
      expect(placed.status, JSON.stringify(placed.body)).toBe(200);
    }
    expect((await f2.client.post(`/api/my/invitations/${request.id}/withdraw`)).status).toBe(200);
    const [notice] = await ctx.database.query(
      `SELECT COUNT(*)::int AS total FROM notifications WHERE type = 'bid.withdrawn' AND link = $1`,
      [`/yeu-cau-bao-gia/${request.id}`],
    );
    expect(notice.total).toBe(1);

    const bid = (await buyer.client.get(`/api/quotation-requests/${request.id}`)).body.bids.find(
      (row) => row.status === 'submitted',
    );
    await ctx.database.query(`UPDATE accounts SET "emailVerifiedAt" = NULL WHERE id = $1`, [
      buyer.id,
    ]);
    for (const [path, body] of [
      ['accept-bid', { bidId: bid.id, bidVersion: bid.version }],
      ['accept-plan', { planId: randomUUID(), planVersion: 1 }],
    ]) {
      const refused = await write(
        buyer.client,
        `/api/quotation-requests/${request.id}/${path}`,
        body,
      );
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('EMAIL_NOT_VERIFIED');
    }
  });
});
