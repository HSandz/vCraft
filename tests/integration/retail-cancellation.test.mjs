import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import { RetailSettlementService } from '../../apps/api/dist/modules/retail/retail-settlement.service.js';
import { RetailOrder } from '../../apps/api/dist/modules/retail/retail.entities.js';
import {
  addStaff,
  adminClient,
  boot,
  checkoutFields,
  Client,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  PASSWORD,
  uniq,
} from './helpers.mjs';

const HOUR = 3_600_000;
// Đơn 100.000 đ hàng + 30.000 đ giao; phí sàn 5%.
const TOTAL = 130_000;
const FEE = 6_500;

const write = (client, path, json, key = randomUUID()) =>
  client.post(path, json, { headers: { 'Idempotency-Key': key } });

describe('Đơn bán lẻ — hủy, giao không thành công và thu hộ', () => {
  let ctx, admin, buyer, farm, staff, stranger, moderator, coordinator;

  async function operator(role) {
    const email = `${uniq('nb')}@test.example`;
    await ctx.database.transaction((manager) =>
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
    await client.login(email);
    return { client, email };
  }

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'huy-don');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn hủy đơn' });
    staff = await makeBuyer(ctx, 'nhan-vien');
    await addStaff(farm, staff.email);
    await staff.client.login(staff.email);
    stranger = await makeBuyer(ctx, 'nguoi-la');
    moderator = await operator('moderator');
    coordinator = await operator('coordinator');
    await ctx.database.query('UPDATE artisan_profiles SET "codEnabled"=true WHERE id=$1', [
      farm.profileId,
    ]);
    await ctx.database.query('UPDATE products SET "retailEnabled"=true WHERE id=$1', [
      farm.product.id,
    ]);
    await ctx.database.query(
      `UPDATE batches SET "expectedQty"=1000,"harvestedQty"=1000,"expectedUnit"='canh' WHERE id=$1`,
      [farm.batch.id],
    );
  });
  afterAll(async () => ctx?.close());

  /** Đồng hồ giả đi xa làm phiên hết hạn nên đăng nhập lại mọi người. */
  async function later(hours) {
    ctx.clock.set(new Date(ctx.clock.now().getTime() + hours * HOUR));
    await relogin();
  }
  async function relogin() {
    for (const who of [buyer, farm, staff, stranger]) await who.client.login(who.email);
  }

  async function order(method, pay = true) {
    const [variant] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty","isSample")
       VALUES ($1,$2,'Bó','canh',100000,5,false) RETURNING id`,
      [farm.product.id, randomUUID()],
    );
    const [address] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Nhà','Hương','0987654321','32 phố Tây Tựu','Tây Tựu','Hà Nội') RETURNING id`,
      [buyer.id],
    );
    const added = await buyer.client.put('/api/cart/items', {
      variantId: variant.id,
      batchId: farm.batch.id,
      quantity: 1,
    });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    const result = await write(buyer.client, '/api/cart/checkout', {
      ...(await checkoutFields(buyer.client, address.id)),
      addressId: address.id,
      timeSlot: '08:00-11:00',
      paymentMethod: method,
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    if (!pay) return result.body;
    if (method !== 'cod') {
      const paid = await buyer.client.post(`/api/payments/${result.body.payment.id}/simulate`);
      expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    }
    const { id } = result.body.orders[0];
    return { id, variantId: variant.id, path: '/api/retail-orders/' + id };
  }

  const view = async (client, o) => (await client.get(o.path)).body;
  async function step(o, action, body = {}, client = farm.client) {
    const { version } = await view(client, o);
    const result = await write(client, o.path + '/' + action, { version, ...body });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    return result.body;
  }
  async function deliver(o) {
    await step(o, 'prepare');
    const moving = await step(o, 'dispatch');
    const photo = await farm.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-pod', ownerId: o.id }, [
        await jpeg('giao.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(photo.status).toBe(201);
    const { otp } = await view(buyer.client, o);
    return step(o, 'deliver', { version: moving.version, otp, recipientName: 'Hương' });
  }
  const wallet = async () => {
    const { pendingEscrowVnd, availableBalanceVnd } = (await farm.client.get('/api/my/wallet')).body
      .wallet;
    return { pending: Number(pendingEscrowVnd), available: Number(availableBalanceVnd) };
  };
  const ledger = async (o) =>
    (
      await ctx.database.query(
        `SELECT "entryType","amountVnd","balanceAfterVnd" FROM escrow_ledger
         WHERE "retailOrderId"=$1 ORDER BY sequence`,
        [o.id],
      )
    ).map((r) => [r.entryType, Number(r.amountVnd), Number(r.balanceAfterVnd)]);
  const refunds = async (o) => {
    const { code } = await view(buyer.client, o);
    return ctx.database.query(
      `SELECT status,"amountVnd" FROM payment_transactions WHERE type='refund' AND "paymentRef"=$1`,
      ['VBLOOM-' + code],
    );
  };
  const stock = async (o) => {
    const [variant] = await ctx.database.query(
      'SELECT "stockQty" FROM product_variants WHERE id=$1',
      [o.variantId],
    );
    const [batch] = await ctx.database.query('SELECT "reservedQty" FROM batches WHERE id=$1', [
      farm.batch.id,
    ]);
    return { stock: variant.stockQty, reserved: batch.reservedQty };
  };
  const notified = async (accountEmail, o, type) =>
    (
      await ctx.database.query(
        `SELECT count(*)::int AS n FROM notifications n JOIN accounts a ON a.id=n."accountId"
         WHERE a.email=$1 AND n.type=$2 AND n.link LIKE '%' || $3`,
        [accountEmail.toLowerCase(), type, o.id],
      )
    )[0].n;
  const mismatch = async () => {
    const [row] = await ctx.database.query(
      `SELECT (SELECT COALESCE(SUM("pendingEscrowVnd"),0) FROM farm_wallets) -
              (SELECT COALESCE(SUM("balanceAfterVnd"),0) FROM escrow_ledger l WHERE sequence =
                 (SELECT MAX(sequence) FROM escrow_ledger x
                  WHERE COALESCE(x."allocationId",x."retailOrderId",x."tourBookingId") =
                        COALESCE(l."allocationId",l."retailOrderId",l."tourBookingId"))) AS diff`,
    );
    return Number(row.diff);
  };

  it('chỉ khách mua được xác nhận đã nhận hàng', async () => {
    const o = await order('vietqr');
    const delivered = await deliver(o);
    const before = await wallet();
    const body = { version: delivered.version };
    for (const client of [farm.client, staff.client])
      expect((await write(client, o.path + '/confirm', body)).status).toBe(403);
    expect((await write(stranger.client, o.path + '/confirm', body)).status).toBe(404);
    expect(await wallet()).toEqual(before);
    expect((await view(farm.client, o)).canConfirm).toBe(false);
    expect((await view(buyer.client, o)).canConfirm).toBe(true);
    expect((await write(buyer.client, o.path + '/confirm', body)).status).toBe(200);
    expect(await wallet()).toEqual({
      pending: before.pending - TOTAL,
      available: before.available + TOTAL - FEE,
    });
  });

  it('thu hộ: không giữ ký quỹ lúc giao, hoàn tất chỉ trừ phí sàn và cho phép ví âm', async () => {
    const before = await wallet();
    const o = await order('cod');
    expect((await view(farm.client, o)).codFeeVnd).toBe(String(FEE));
    expect((await view(buyer.client, o)).codFeeVnd).toBeNull();
    const delivered = await deliver(o);
    expect(await ledger(o)).toEqual([]);
    expect(await wallet()).toEqual(before);
    const key = randomUUID();
    const body = { version: delivered.version };
    expect((await write(buyer.client, o.path + '/confirm', body, key)).status).toBe(200);
    expect((await write(buyer.client, o.path + '/confirm', body, key)).status).toBe(200);
    expect((await write(buyer.client, o.path + '/confirm', body)).status).toBe(409);
    expect(await ledger(o)).toEqual([
      ['hold', TOTAL, TOTAL],
      ['commission', FEE, TOTAL - FEE],
      ['release_farm', TOTAL - FEE, 0],
      ['adjustment', TOTAL, 0],
    ]);
    expect(await wallet()).toEqual({
      pending: before.pending,
      available: before.available - FEE,
    });
    expect(await mismatch()).toBe(0);
  });

  it('đơn thu hộ cũ đã giữ ký quỹ từ lúc giao thì không giữ lần nữa', async () => {
    const before = await wallet();
    const o = await order('cod');
    await deliver(o);
    await ctx.database.transaction(async (manager) => {
      const row = await manager.findOneByOrFail(RetailOrder, { id: o.id });
      await ctx.app.get(RetailSettlementService).captureCod(manager, row, row.buyerId);
    });
    await step(o, 'confirm', {}, buyer.client);
    expect((await ledger(o)).map(([type]) => type)).toEqual([
      'hold',
      'commission',
      'release_farm',
      'adjustment',
    ]);
    expect(await wallet()).toEqual({
      pending: before.pending,
      available: before.available - FEE,
    });
  });

  it('khiếu nại đơn thu hộ hoàn một phần: chỉ chủ vườn phản hồi, ví trừ phí và tiền hoàn', async () => {
    const before = await wallet();
    const o = await order('cod');
    await deliver(o);
    const draft = await write(buyer.client, o.path + '/disputes', {
      reason: 'wilted_or_poor_quality',
      requestedRemedy: 'partial_refund',
      requestedRefundVnd: '30000',
      description: 'Một số cành cúc bị dập khi nhận hàng.',
    });
    expect(draft.status, JSON.stringify(draft.body)).toBe(201);
    const claim = '/api/retail-disputes/' + draft.body.id;
    const visible = async (client, side) => {
      const list = await client.get('/api/retail-disputes?as=' + side);
      expect(list.status).toBe(200);
      return list.body.items.find((row) => row.id === draft.body.id);
    };
    expect(await visible(buyer.client, 'buyer')).toMatchObject({ status: 'draft' });
    expect(await visible(staff.client, 'farm')).toBeUndefined();
    await buyer.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-dispute-buyer', ownerId: draft.body.id }, [
        await jpeg('dap.jpg', { width: 400, height: 300 }),
      ]),
    });
    const sent = await write(buyer.client, claim + '/submit', { version: draft.body.version });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const thread = await write(buyer.client, '/api/inbox', {
      contextType: 'dispute_thread',
      contextId: draft.body.id,
      artisanId: farm.profileId,
    });
    expect(thread.status, JSON.stringify(thread.body)).toBe(201);
    const inbox = async (viewer) =>
      (await viewer.get('/api/inbox')).body.items.find((t) => t.id === thread.body.id);
    expect(await inbox(stranger.client)).toBeUndefined();
    for (const viewer of [buyer.client, staff.client, coordinator.client]) {
      expect(await inbox(viewer)).toMatchObject({
        contextId: draft.body.id,
        retailDispute: true,
        disputeStatus: 'awaiting_vendor_response',
      });
    }
    for (const viewer of [staff.client, farm.client]) {
      expect(await visible(viewer, 'farm')).toMatchObject({
        status: 'awaiting_vendor_response',
        vendorResponseDueAt: expect.any(String),
        buyerName: expect.any(String),
        farmName: expect.any(String),
      });
      expect(await visible(viewer, 'buyer')).toBeUndefined();
    }
    expect(await visible(stranger.client, 'farm')).toBeUndefined();
    expect(await visible(buyer.client, 'farm')).toBeUndefined();
    expect(await ledger(o)).toEqual([['freeze', 0, 0]]);
    expect(await mismatch()).toBe(0);
    const reply = { version: sent.body.version, action: 'accept', response: 'Vườn đồng ý hoàn.' };
    expect((await write(staff.client, claim + '/respond', reply)).status).toBe(403);
    const accepted = await write(farm.client, claim + '/respond', reply);
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(await inbox(coordinator.client)).toMatchObject({ disputeStatus: 'closed' });
    expect((await staff.client.get('/api/inbox/' + thread.body.id)).body.thread.disputeStatus).toBe(
      'closed',
    );
    for (const viewer of [buyer.client, farm.client]) {
      expect(await view(viewer, o)).toMatchObject({
        status: 'completed',
        refund: { amountVnd: '30000', createdAt: expect.any(String), paidAt: null },
      });
    }
    const history = await buyer.client.get('/api/my/refunds');
    expect(history.body.items).toContainEqual(
      expect.objectContaining({ retailOrderId: o.id, amountVnd: '30000', status: 'pending' }),
    );
    const fee = (TOTAL - 30_000) / 20;
    expect(await ledger(o)).toEqual([
      ['freeze', 0, 0],
      ['hold', TOTAL, TOTAL],
      ['unfreeze', TOTAL, TOTAL],
      ['refund_buyer', 30_000, TOTAL - 30_000],
      ['commission', fee, TOTAL - 30_000 - fee],
      ['release_farm', TOTAL - 30_000 - fee, 0],
      ['adjustment', TOTAL, 0],
    ]);
    expect(await wallet()).toEqual({
      pending: before.pending,
      available: before.available - fee - 30_000,
    });
    expect(await mismatch()).toBe(0);
  });

  it('biến động ví và đối soát tính cả tiền mặt vườn đã thu của đơn COD', async () => {
    const { movements, wallet: current } = (await farm.client.get('/api/my/wallet')).body;
    expect(movements[0].balanceVnd).toBe(current.availableBalanceVnd);
    const cash = movements.filter((row) => row.kind === 'cod_cash');
    expect(cash.length).toBeGreaterThan(0);
    for (const row of cash) expect(row.amountVnd).toBe(String(-TOTAL));
    const report = await farm.client.get('/api/my/analytics?period=30d');
    expect(report.body.wallet.walletMatchesLedger).toBe(true);
  });

  it('khách hủy đơn trả trước: trả tồn, hoàn đủ, không thu phí và gọi lại không nhân đôi', async () => {
    const before = await wallet();
    const spent = async () => {
      const result = await buyer.client.get('/api/my/buyer-dashboard');
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      return BigInt(result.body.spendMonthVnd);
    };
    const spentBefore = await spent();
    const o = await order('vietqr');
    expect(await spent()).toBe(spentBefore + BigInt(TOTAL));
    const reserved = await stock(o);
    const current = await view(buyer.client, o);
    expect(current).toMatchObject({ canCancel: true, canReportFailure: false, overdue: false });
    const body = { version: current.version, reason: 'Đổi kế hoạch, không cần hoa nữa.' };
    const path = o.path + '/cancel';
    expect((await write(stranger.client, path, body)).status).toBe(404);
    expect((await write(buyer.client, path, { ...body, reason: 'ngắn' })).status).toBe(422);
    expect((await write(buyer.client, path, { ...body, version: 1 })).status).toBe(409);
    const key = randomUUID();
    const cancelled = await write(buyer.client, path, body, key);
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body).toMatchObject({
      status: 'cancelled',
      cancelReason: body.reason,
      refund: { amountVnd: String(TOTAL), createdAt: expect.any(String), paidAt: null },
      canCancel: false,
    });
    expect((await write(buyer.client, path, body, key)).status).toBe(200);
    expect((await write(buyer.client, path, body)).status).toBe(409);
    expect(await ledger(o)).toEqual([
      ['hold', TOTAL, TOTAL],
      ['refund_buyer', TOTAL, 0],
    ]);
    expect(await refunds(o)).toEqual([{ status: 'refund_pending', amountVnd: String(TOTAL) }]);
    expect(await wallet()).toEqual(before);
    expect(await stock(o)).toEqual({ stock: 5, reserved: reserved.reserved - 1 });
    expect(await notified(farm.email, o, 'retail_order.cancelled')).toBe(1);
    expect(await notified(buyer.email, o, 'retail_order.cancelled')).toBe(0);
    expect(await spent()).toBe(spentBefore);
    expect(await mismatch()).toBe(0);
  });

  it('đang chuẩn bị: khách chỉ hủy khi quá hẹn, vườn hủy được ngay; thu hộ không tạo khoản hoàn', async () => {
    const o = await order('cod');
    await step(o, 'prepare');
    const current = await view(buyer.client, o);
    expect(current.canCancel).toBe(false);
    const body = { version: current.version, reason: 'Vườn chuẩn bị quá lâu.' };
    expect((await write(buyer.client, o.path + '/cancel', body)).status).toBe(409);
    const other = await order('cod');
    await step(other, 'prepare');
    const reserved = await stock(other);
    const byStaff = await step(other, 'cancel', { reason: 'Hoa hỏng do mưa.' }, staff.client);
    expect(byStaff).toMatchObject({ status: 'cancelled', refund: null });
    expect(await ledger(other)).toEqual([]);
    expect(await refunds(other)).toEqual([]);
    expect(await stock(other)).toEqual({ stock: 5, reserved: reserved.reserved - 1 });
    expect(await notified(buyer.email, other, 'retail_order.cancelled')).toBe(1);

    await later(80);
    expect(await view(buyer.client, o)).toMatchObject({ overdue: true, canCancel: true });
    const done = await write(buyer.client, o.path + '/cancel', body);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
  });

  it('giao không thành công đưa đơn về chuẩn bị; đang giao chỉ Ban quản lý hủy được', async () => {
    const o = await order('vietqr');
    await step(o, 'prepare');
    const moving = await step(o, 'dispatch');
    await moderator.client.login(moderator.email);
    await coordinator.client.login(coordinator.email);
    const report = { version: moving.version, reason: 'Khách không nghe máy.' };
    expect((await write(buyer.client, o.path + '/delivery-failed', report)).status).toBe(403);
    expect((await write(stranger.client, o.path + '/delivery-failed', report)).status).toBe(403);
    for (const client of [buyer.client, farm.client]) {
      const refused = await write(client, o.path + '/cancel', report);
      expect(refused.status, JSON.stringify(refused.body)).toBe(409);
    }
    const back = await step(o, 'delivery-failed', { reason: report.reason });
    expect(back).toMatchObject({ status: 'preparing', deliveryFailedReason: report.reason });
    expect((await write(farm.client, o.path + '/delivery-failed', report)).status).toBe(409);
    const [row] = await ctx.database.query(
      'SELECT "otpHash","otpEncrypted","otpAttempts" FROM retail_orders WHERE id=$1',
      [o.id],
    );
    expect(row).toEqual({ otpHash: null, otpEncrypted: null, otpAttempts: 0 });
    expect(await notified(buyer.email, o, 'retail_order.delivery_failed')).toBe(1);
    const again = await step(o, 'dispatch');

    const adminPath = `/api/admin/retail-orders/${o.id}/cancel`;
    const body = { version: again.version, reason: 'Vườn mất liên lạc với khách.' };
    for (const client of [buyer.client, farm.client, moderator.client])
      expect((await write(client, adminPath, body)).status).toBe(403);
    const listed = async (client) =>
      (await client.get('/api/admin/retail-orders?pageSize=100')).body.items.find(
        (item) => item.id === o.id,
      );
    expect(await listed(coordinator.client)).toMatchObject({
      canCancel: true,
      version: again.version,
    });
    const key = randomUUID();
    const done = await write(coordinator.client, adminPath, body, key);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect((await write(coordinator.client, adminPath, body, key)).body).toEqual(done.body);
    expect(await listed(coordinator.client)).toMatchObject({
      canCancel: false,
      status: 'cancelled',
    });
    expect(await refunds(o)).toHaveLength(1);
    expect(await notified(buyer.email, o, 'retail_order.cancelled')).toBe(1);
    expect(await notified(farm.email, o, 'retail_order.cancelled')).toBe(1);
    expect(await mismatch()).toBe(0);
  });

  it('báo việc khi đủ điều kiện, thu hồi chặn cả mã cũ và điều phối xem được đúng các đơn bị ảnh hưởng', async () => {
    const cod = await order('cod');
    const paid = await order('vietqr');
    const boss = await adminClient(ctx);
    const second = await makeArtisan(ctx, boss, { name: 'Vườn cùng nhóm thanh toán' });
    await ctx.database.query('UPDATE products SET "retailEnabled"=true WHERE id=$1', [
      second.product.id,
    ]);
    const [extra] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty","isSample")
       VALUES ($1,$2,'Cúc lẻ','canh',4000,5,false) RETURNING id`,
      [second.product.id, randomUUID()],
    );
    expect(
      (await buyer.client.put('/api/cart/items', { variantId: extra.id, quantity: 1 })).status,
    ).toBe(200);
    const pending = await order('vietqr', false);
    expect(pending.orders).toHaveLength(2);
    const paths = pending.orders.map(({ id }) => '/api/retail-orders/' + id);
    const paymentPath = '/api/payments/' + pending.payment.id;
    const jobs = async () => (await staff.client.get('/api/my/work')).body.operations;
    for (const sale of [cod, paid]) {
      expect(await jobs()).toContainEqual(
        expect.objectContaining({ id: sale.id, action: 'prepare', kind: 'retail' }),
      );
      expect(await notified(farm.email, sale, 'retail_order.confirmed')).toBe(1);
      expect(await notified(staff.email, sale, 'retail_order.confirmed')).toBe(1);
      expect(await notified(stranger.email, sale, 'retail_order.confirmed')).toBe(0);
    }
    await step(paid, 'prepare');
    const dispatched = await step(paid, 'dispatch');
    const { otp } = await view(buyer.client, paid);
    expect(otp).toMatch(/^\d{4}$/);
    const path = '/api/admin/batches/' + farm.batch.id;
    const before = (await boss.get('/api/admin/batches?q=' + farm.batch.code)).body.items.find(
      (b) => b.id === farm.batch.id,
    );
    expect(before.affectedRetail).toBeGreaterThanOrEqual(2);
    expect(
      (await boss.post(path + '/revoke', { reason: 'Đang xác minh nhật ký tại vườn.' })).status,
    ).toBe(200);
    for (const detail of paths) {
      expect((await buyer.client.get(detail)).body).toMatchObject({
        paymentBlocked: true,
        payment: null,
      });
    }
    const simulated = await buyer.client.post(paymentPath + '/simulate');
    expect(simulated.body).toMatchObject({ refundPending: true, duplicate: false });
    expect((await buyer.client.post(paymentPath + '/simulate')).body).toMatchObject({
      refundPending: true,
      duplicate: true,
    });
    expect((await buyer.client.get(paymentPath + '/status')).body).toMatchObject({
      status: 'pending',
      paymentBlocked: true,
      reviewPending: true,
    });
    for (const detail of paths)
      expect((await buyer.client.get(detail)).body.status).toBe('pending_payment');
    expect(
      (
        await write(farm.client, cod.path + '/prepare', {
          version: (await view(farm.client, cod)).version,
        })
      ).body.code,
    ).toBe('BATCH_REVOKED');
    expect(
      (
        await write(farm.client, paid.path + '/deliver', {
          version: dispatched.version,
          otp,
          recipientName: 'Hương',
        })
      ).body.code,
    ).toBe('BATCH_REVOKED');
    expect(
      (await write(buyer.client, paid.path + '/reissue', { version: dispatched.version })).body
        .code,
    ).toBe('BATCH_REVOKED');
    expect(await jobs()).toContainEqual(
      expect.objectContaining({ id: paid.id, action: 'revoked', state: 'issue' }),
    );
    const blocked = await view(buyer.client, paid);
    expect(blocked.batchRevoked).toBe(true);
    expect(blocked.otp).toBeUndefined();
    expect(await notified(buyer.email, paid, 'retail_order.batch_revoked')).toBe(1);
    const list = await boss.get('/api/admin/retail-orders?issue=revoked');
    expect(list.body.items.map((i) => i.id)).toEqual(expect.arrayContaining([cod.id, paid.id]));
    ctx.clock.set(new Date(Date.parse(pending.payment.expiresAt) + 100));
    expect((await write(buyer.client, paymentPath + '/recreate', {})).body.code).toBe(
      'BATCH_REVOKED',
    );
    expect((await boss.post(path + '/restore')).status).toBe(200);
    expect((await view(buyer.client, paid)).otp).toBe(otp);
    await step(paid, 'delivery-failed', { reason: 'Hẹn lại sau khi xác minh.' });
    for (const sale of [cod, paid])
      await step(sale, 'cancel', { reason: 'Vườn chưa thể giao đơn này.' });
    await ctx.database.query("UPDATE products SET status='visible' WHERE id=$1", [farm.product.id]);
  });

  it('báo chưa nhận sau 24 giờ, nhắc điều phối đúng một lần, không tự hoàn khi đang đi', async () => {
    const o = await order('vietqr');
    await step(o, 'prepare');
    const moving = await step(o, 'dispatch');
    const report = o.path + '/report-missing',
      ack = '/api/admin/retail-orders/' + o.id + '/acknowledge';
    const body = { version: moving.version };
    const limit = Date.parse(moving.expectedDeliveryEnd) + 24 * HOUR;
    ctx.clock.set(new Date(limit));
    await relogin();
    expect((await write(buyer.client, report, body)).status).toBe(409);
    ctx.clock.set(new Date(limit + 1));
    await coordinator.client.login(coordinator.email);
    expect((await view(buyer.client, o)).canReportMissing).toBe(true);
    const dashboard = async () => (await buyer.client.get('/api/my/buyer-dashboard')).body;
    expect((await dashboard()).overdueDeliveries.some((row) => row.id === o.id)).toBe(true);
    expect((await write(stranger.client, report, body)).status).toBe(404);
    expect((await write(farm.client, report, body)).status).toBe(404);
    const key = randomUUID();
    const res = await write(buyer.client, report, body, key);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await write(buyer.client, report, body, key)).body).toEqual(res.body);
    expect((await dashboard()).overdueDeliveries.some((row) => row.id === o.id)).toBe(false);
    expect((await write(buyer.client, report, body)).status).toBe(409);
    const lookup = async (issue) =>
      (
        await coordinator.client.get(
          '/api/admin/retail-orders?issue=' + issue + '&q=' + moving.code,
        )
      ).body.items;
    expect(await lookup('missing')).toMatchObject([{ id: o.id, canAcknowledge: true }]);
    expect(await lookup('overdue')).toMatchObject([{ id: o.id, overdue: true }]);
    expect(await lookup('suspended')).toEqual([]);
    expect((await write(buyer.client, ack, { version: res.body.version })).status).toBe(403);
    await later(74);
    await coordinator.client.login(coordinator.email);
    await ctx.sweep();
    await ctx.sweep();
    const [notice] = await ctx.database.query(
      `SELECT count(*)::int AS n FROM notifications n JOIN accounts a ON a.id=n."accountId" WHERE a.email=$1 AND n.type='retail_order.missing_reminder' AND n.link=$2`,
      [coordinator.email, '/quan-tri/don-ban-le?tim=' + moving.code],
    );
    expect(notice.n).toBe(1);
    expect(await refunds(o)).toHaveLength(0);
    const next = await write(coordinator.client, ack, { version: res.body.version });
    expect(next.status, JSON.stringify(next.body)).toBe(200);
    expect((await view(buyer.client, o)).missingAcknowledgedAt).toBeTruthy();
    expect(await lookup('missing')).toMatchObject([{ id: o.id, canAcknowledge: false }]);
    await step(o, 'delivery-failed', { reason: 'Khách muốn hẹn giao ngày khác.' });
    expect(await lookup('missing')).toEqual([]);
    expect((await write(coordinator.client, ack, { version: next.body.version })).status).toBe(409);
    expect((await step(o, 'dispatch')).reportedMissingAt).toBeNull();
    await step(o, 'delivery-failed', { reason: 'Không thể giao lại cho khách.' });
    await step(o, 'cancel', { reason: 'Khách đề nghị hủy và hoàn tiền.' });
  });

  it('quét nền tự hủy đơn trễ hẹn hơn 72 giờ, một đơn lỗi không chặn đơn khác', async () => {
    // Đơn hỏng: trả trước nhưng không có ký quỹ, đứng đầu hàng đợi vì tạo trước.
    const broken = await order('cod');
    await ctx.database.query(`UPDATE retail_orders SET "paymentMethod"='vietqr' WHERE id=$1`, [
      broken.id,
    ]);
    await later(1);
    const before = await wallet();
    const o = await order('vietqr');
    const expected = Date.parse((await view(buyer.client, o)).expectedDeliveryEnd);
    ctx.clock.set(new Date(expected + 72 * HOUR - 60_000));
    await ctx.sweep();
    await relogin();
    expect((await view(buyer.client, o)).status).toBe('confirmed');
    await later(1);
    await ctx.sweep();
    await ctx.sweep();
    expect(await view(buyer.client, o)).toMatchObject({
      status: 'cancelled',
      refund: { amountVnd: String(TOTAL), paidAt: null },
    });
    expect((await view(buyer.client, broken)).status).toBe('confirmed');
    expect(await refunds(o)).toHaveLength(1);
    expect(await wallet()).toEqual(before);
    expect(await notified(buyer.email, o, 'retail_order.cancelled')).toBe(1);
    expect(await notified(farm.email, o, 'retail_order.cancelled')).toBe(1);
  });
});
