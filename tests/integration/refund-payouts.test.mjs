import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import { totp } from '../../apps/api/dist/modules/auth/factor-crypto.js';
import { gatewaySignature } from '../../apps/api/dist/modules/payments/gateways.js';
import {
  Client,
  PASSWORD,
  adminClient,
  boot,
  day,
  draftBody,
  formWith,
  isolatedTestDatabase,
  jpeg,
  makeArtisan,
  makeBuyer,
  openRequest,
  placeBid,
  uniq,
} from './helpers.mjs';

const webhookKey = randomUUID();
const vnpayKey = randomUUID();
const write = (client, path, json, key = randomUUID()) =>
  client.post(path, json, { headers: { 'Idempotency-Key': key } });

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function decode32(secret) {
  const bits = [...secret]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

describe('Khép khoản hoàn tiền, hàng chờ tài chính và quyền riêng tư', () => {
  let ctx, admin, farm, buyer, finance, moderator, wholesale, db;

  async function operator(role) {
    const email = `${uniq(role)}@test.example`;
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
    return { client, email };
  }

  async function order(who, quantity = 100) {
    const request = await openRequest(ctx, who, farm.product.categoryId, {
      scope: 'targeted',
      targetArtisanSlug: farm.slug,
      quantity,
      unit: 'canh',
    });
    const bid = (await placeBid(ctx, farm, request.id, { quantity, unitPrice: 10000 })).body.myBid;
    const accepted = await write(who.client, `/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    return { ...accepted.body, requestId: request.id };
  }

  const notifications = async (client) => (await client.get('/api/notifications')).body.items;
  const queue = async (status = 'pending') =>
    (await finance.client.get(`/api/admin/refunds?status=${status}`)).body;

  beforeAll(async () => {
    // CSDL riêng: các khẳng định đếm cả hàng chờ, không được lẫn dữ liệu của ca khác.
    db = await isolatedTestDatabase();
    ctx = await boot({
      databaseUrl: db.url,
      env: {
        VIETQR_WEBHOOK_SECRET: webhookKey,
        VNPAY_CHECKOUT_URL: 'https://sandbox.vnpayment.example/pay',
        VNPAY_TMN_CODE: 'VBLOOM01',
        VNPAY_HASH_SECRET: vnpayKey,
      },
    });
    admin = await adminClient(ctx);
    farm = await makeArtisan(ctx, admin, { name: 'Vườn thử hoàn tiền' });
    buyer = await makeBuyer(ctx, 'refund-buyer');
    finance = await operator('finance_admin');
    moderator = await operator('moderator');
  });
  afterAll(async () => {
    await ctx?.close();
    await db?.close();
  });

  it('tiền về sau khi đơn sỉ hủy vào hàng chờ; chỉ tài chính có 2FA mới ghi đã hoàn, một lần', async () => {
    wholesale = await order(buyer);
    const intent = await write(buyer.client, `/api/orders/${wholesale.id}/payments`, {
      provider: 'vietqr',
    });
    expect(intent.status).toBe(201);
    expect((await write(buyer.client, `/api/orders/${wholesale.id}/cancel`)).status).toBeLessThan(
      300,
    );
    const event = {
      paymentRef: intent.body.paymentRef,
      externalEventId: randomUUID(),
      amountVnd: intent.body.amountVnd,
      timestamp: ctx.clock.now().getTime(),
    };
    const callback = await new Client(ctx.url).request('POST', '/api/payments/webhooks/vietqr', {
      csrf: false,
      json: event,
      headers: { 'X-Payment-Signature': gatewaySignature('vietqr', event, webhookKey) },
    });
    expect(callback.body.refundPending).toBe(true);

    const pending = await queue();
    expect(pending.total).toBe(1);
    const [refund] = pending.items;
    expect(refund).toMatchObject({
      channel: 'wholesale',
      amountVnd: intent.body.amountVnd,
      orderId: wholesale.id,
      account: null,
      payout: null,
      customer: { email: buyer.email },
    });
    expect((await finance.client.get('/api/admin/finance')).body.refundsPendingTotal).toBe(1);
    expect((await finance.client.get('/api/admin/work')).body.refunds).toMatchObject({
      total: 1,
      items: [{ id: refund.id, subtitle: expect.stringContaining('chưa có tài khoản nhận') }],
    });
    const mine = (await buyer.client.get('/api/my/refunds')).body;
    expect(mine).toMatchObject({
      pendingTotal: 1,
      hasAccount: false,
      items: [{ id: refund.id, status: 'pending', paidAt: null }],
    });
    const panel = (await buyer.client.get(`/api/orders/${wholesale.id}/payments`)).body;
    expect(panel.needsRefundAccount).toBe(true);

    const complete = `/api/admin/refunds/${refund.id}/complete`;
    const body = { method: 'bank_transfer', bankReference: 'HOAN-001' };
    for (const client of [moderator.client, buyer.client, farm.client]) {
      expect((await write(client, complete, body)).status).toBe(403);
      expect((await client.get('/api/admin/refunds')).status).toBe(403);
    }
    expect(await write(finance.client, complete, body)).toMatchObject({
      status: 403,
      body: { code: 'TWO_FACTOR_REQUIRED' },
    });

    const remind = `/api/admin/refunds/${refund.id}/request-account`;
    expect((await finance.client.post(remind)).status).toBe(204);
    expect((await finance.client.post(remind)).status).toBe(429);
    expect(
      (await notifications(buyer.client)).filter((n) => n.link === '/tai-khoan?muc=hoan-tien'),
    ).toHaveLength(1);

    const setup = await finance.client.post('/api/auth/2fa/setup', { password: PASSWORD });
    finance.secret = setup.body.secret;
    const code = totp(decode32(setup.body.secret), Math.floor(ctx.clock.now().getTime() / 30000));
    expect((await finance.client.post('/api/auth/2fa/enable', { code })).body.verified).toBe(true);
    expect(await write(finance.client, complete, body)).toMatchObject({
      status: 409,
      body: { code: 'REFUND_ACCOUNT_MISSING' },
    });

    const account = { bankCode: 'VCB', accountNumber: '0123456789', accountHolder: 'KHACH THU' };
    expect(
      (await buyer.client.put('/api/my/refund-account', { ...account, accountNumber: '1' })).status,
    ).toBe(422);
    expect((await finance.client.put('/api/my/refund-account', account)).status).toBe(403);
    expect((await buyer.client.put('/api/my/refund-account', account)).status).toBe(200);
    expect((await buyer.client.get('/api/my/refund-account')).body.account).toMatchObject(account);
    expect((await finance.client.post(remind)).body.code).toBe('REFUND_ACCOUNT_EXISTS');
    expect(
      (await write(finance.client, complete, { ...body, accountNumber: '999999' })).body.code,
    ).toBe('REFUND_ACCOUNT_CHANGED');

    // Hai khóa idempotency khác nhau chỉ ghi một bút toán chi.
    const [first, second] = await Promise.all([
      write(finance.client, complete, body),
      write(finance.client, complete, body),
    ]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body.id).toBe(first.body.id);
    expect(
      await write(finance.client, complete, { ...body, bankReference: 'HOAN-002' }),
    ).toMatchObject({ status: 409, body: { code: 'REFUND_ALREADY_PAID' } });
    const rows = await ctx.database.query(
      'SELECT "accountNumber" FROM refund_payouts WHERE "paymentId" = $1',
      [refund.id],
    );
    expect(rows).toEqual([{ accountNumber: '0123456789' }]);
    await expect(
      ctx.database.query('UPDATE refund_payouts SET "bankReference" = \'X\''),
    ).rejects.toThrow('append-only');

    expect((await queue()).total).toBe(0);
    expect((await finance.client.get('/api/admin/work')).body.refunds.total).toBe(0);
    expect((await queue('paid')).items[0]).toMatchObject({
      id: refund.id,
      payout: { method: 'bank_transfer', bankReference: 'HOAN-001' },
    });
    const after = (await buyer.client.get(`/api/orders/${wholesale.id}/payments`)).body;
    expect(after.needsRefundAccount).toBe(false);
    expect(after.history.find((row) => row.id === refund.id).status).toBe('refunded');
    const ledger = async (status) =>
      (await finance.client.get(`/api/admin/finance/transactions?status=${status}`)).body;
    expect((await ledger('refunded')).items).toMatchObject([{ id: refund.id, status: 'refunded' }]);
    expect((await ledger('refund_pending')).total).toBe(0);
    expect((await notifications(buyer.client)).some((n) => n.title.startsWith('Đã hoàn'))).toBe(
      true,
    );
  });

  it('hủy vé tham quan tạo khoản hoàn ở kênh tham quan và ghi được hoàn qua cổng', async () => {
    const experience = await farm.client.post('/api/my/tour-experiences', {
      title: 'Tham quan vườn cúc',
      type: 'photo_pass',
      description: 'Đi dạo vườn cúc, nghe kể chuyện nghề trồng hoa Tây Tựu.',
      durationMinutes: 120,
      pricePerGuestVnd: '100000',
      freeCancelHours: 24,
    });
    expect(experience.status, JSON.stringify(experience.body)).toBe(201);
    const id = experience.body.id;
    const slot = await farm.client.post(`/api/my/tour-experiences/${id}/slots`, {
      visitDate: day(ctx.clock, 5),
      startTime: '09:00',
      endTime: '11:00',
      maxGuests: 4,
    });
    expect(slot.status, JSON.stringify(slot.body)).toBe(201);
    const booked = await write(buyer.client, `/api/tour-slots/${slot.body.id}/bookings`, {
      guests: 1,
      paymentMethod: 'vnpay',
    });
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    await buyer.client.post(`/api/payments/${booked.body.payment.id}/simulate`);
    const path = `/api/tour-bookings/${booked.body.booking.code}`;
    const current = await buyer.client.get(path);
    expect(
      (
        await write(buyer.client, `${path}/cancel`, {
          version: current.body.version,
          reason: 'Đổi lịch',
        })
      ).status,
    ).toBe(200);

    const [refund] = (await queue()).items;
    expect(refund).toMatchObject({
      channel: 'tour',
      code: booked.body.booking.code,
      amountVnd: '100000',
      originProviders: ['vnpay'],
    });
    // Còn khoản chờ hoàn thì chưa ẩn danh được.
    expect(
      await write(buyer.client, '/api/auth/me/anonymize', {
        currentPassword: PASSWORD,
        confirm: true,
      }),
    ).toMatchObject({ status: 409, body: { code: 'ACTIVE_OBLIGATIONS' } });
    const done = await write(finance.client, `/api/admin/refunds/${refund.id}/complete`, {
      method: 'gateway',
      bankReference: 'VNP-RF-1',
    });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toMatchObject({ method: 'gateway', accountNumber: null });
    const mine = (await buyer.client.get('/api/my/refunds')).body;
    expect(mine.pendingTotal).toBe(0);
    expect(mine.items.map((item) => [item.channel, item.status]).sort()).toEqual([
      ['tour', 'paid'],
      ['wholesale', 'paid'],
    ]);
    expect(
      (
        await write(finance.client, `/api/admin/refunds/${randomUUID()}/complete`, {
          method: 'gateway',
          bankReference: 'VNP-RF-2',
        })
      ).status,
    ).toBe(404);
  });

  it('ẩn danh xóa tài khoản nhận hoàn, mã xác minh và liên hệ trên yêu cầu không thành đơn', async () => {
    const draft = await buyer.client.post(
      '/api/quotation-requests',
      draftBody(ctx, farm.product.categoryId, {
        receiveMethod: 'farm_delivery',
        deliveryAddress: '1 Tây Tựu',
      }),
    );
    expect(draft.status).toBe(201);
    await ctx.database.query(
      `INSERT INTO email_verification_tokens ("accountId","tokenHash","expiresAt") VALUES ($1,$2,now())`,
      [buyer.id, randomUUID()],
    );
    const result = await write(buyer.client, '/api/auth/me/anonymize', {
      currentPassword: PASSWORD,
      confirm: true,
    });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    for (const table of ['refund_accounts', 'email_verification_tokens']) {
      const [row] = await ctx.database.query(
        `SELECT count(*) FROM ${table} WHERE "accountId" = $1`,
        [buyer.id],
      );
      expect(row.count).toBe('0');
    }
    const contacts = await ctx.database.query(
      'SELECT id, "contactPhone", "deliveryAddress" FROM quotation_requests WHERE "buyerId" = $1',
      [buyer.id],
    );
    expect(contacts.find((row) => row.id === draft.body.id)).toMatchObject({
      contactPhone: '0000000000',
      deliveryAddress: 'Đã ẩn danh',
    });
    expect(contacts.find((row) => row.id === wholesale.requestId).contactPhone).toBe('0987654321');
  });

  it('biên lai chờ duyệt không bị hơn 100 giao dịch mới hơn đẩy khỏi hàng chờ', async () => {
    const other = await makeBuyer(ctx, 'receipt-buyer');
    const sale = await order(other);
    const intent = await write(other.client, `/api/orders/${sale.id}/payments`, {
      provider: 'manual_bank',
    });
    const upload = await other.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'payment-bank-proof', ownerId: intent.body.id }, [
        await jpeg('bien-lai.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(upload.status).toBe(201);
    await ctx.database.query(
      `INSERT INTO payment_transactions ("orderId",provider,type,status,"amountVnd","paymentRef","expiresAt","createdAt")
       SELECT $1,'vnpay','deposit','initiated',1000,$2||g, now()+interval '1 day', now()+interval '1 minute'
       FROM generate_series(1,101) g`,
      [sale.id, uniq('X')],
    );
    const data = (await finance.client.get('/api/admin/finance')).body;
    expect(data.manualTotal).toBe(1);
    expect(data.manual).toMatchObject([{ id: intent.body.id, proof: expect.any(Object) }]);
  });

  describe('biên lai chuyển khoản luôn có câu trả lời', () => {
    const HOUR = 3_600_000;
    const send = async (who, sale) => {
      const intent = await write(who.client, `/api/orders/${sale.id}/payments`, {
        provider: 'manual_bank',
      });
      expect(intent.status, JSON.stringify(intent.body)).toBe(201);
      await attach(who, intent.body.id);
      return intent.body;
    };
    const attach = async (who, ownerId) => {
      const upload = await who.client.request('POST', '/api/media', {
        form: formWith({ ownerType: 'payment-bank-proof', ownerId }, [
          await jpeg('bien-lai.jpg', { width: 400, height: 300 }),
        ]),
      });
      expect(upload.status, JSON.stringify(upload.body)).toBe(201);
    };
    const waiting = async () =>
      (await finance.client.get('/api/admin/finance')).body.manual.map((row) => row.id);
    const panel = async (who, sale) =>
      (await who.client.get(`/api/orders/${sale.id}/payments`)).body;
    const status = async (who, sale) =>
      (await who.client.get(`/api/orders/${sale.id}`)).body.status;
    /** Đơn còn được mời đặt cọc ở Tổng quan của khách. */
    const invited = async (who) =>
      (await who.client.get('/api/my/buyer-dashboard')).body.deposits.map((row) => row.id);
    /** Phiên hết hạn khi đồng hồ nhảy xa nên những người dùng của ca đăng nhập lại. */
    const later = async (ms, who) => {
      ctx.clock.advance(ms);
      for (const user of [who, farm, moderator, finance]) await user.client.login(user.email);
      const code = totp(decode32(finance.secret), Math.floor(ctx.clock.now().getTime() / 30000));
      expect((await finance.client.post('/api/auth/2fa/verify', { code })).status).toBe(201);
    };

    it('nộp trong hạn mà duyệt muộn vẫn vào đơn; đơn không tự hủy khi biên lai đang chờ', async () => {
      const who = await makeBuyer(ctx, 'late-receipt');
      const sale = await order(who);
      const bare = await order(who);
      const payPath = `/api/orders/${sale.id}/payments`;
      const earlier = await write(who.client, payPath, { provider: 'vietqr' });
      expect(earlier.status).toBe(201);
      const before = (await who.client.get('/api/my/buyer-dashboard')).body;
      expect(before.serverNow).toBe(ctx.clock.now().toISOString());
      expect(before.deposits.find((d) => d.id === sale.id).dueAt).toBe(earlier.body.expiresAt);
      const intent = await send(who, sale);
      const receiptOrders = async () =>
        (await who.client.get('/api/my/buyer-dashboard')).body.receipts.map((r) => r.id);
      expect(await receiptOrders()).toEqual([sale.id]);
      const oldCode = `/api/payments/${earlier.body.id}/status`;
      expect((await who.client.get(oldCode)).body).toMatchObject({
        status: 'pending',
        receiptPending: true,
      });
      expect((await panel(who, sale)).history.every((row) => row.checkoutJson === null)).toBe(true);
      expect(await write(who.client, payPath, { provider: 'vnpay' })).toMatchObject({
        status: 409,
        body: { code: 'RECEIPT_PENDING' },
      });
      expect(await invited(who)).toEqual([bare.id]);
      await later(26 * HOUR, who);
      await ctx.sweep();
      expect(await status(who, sale)).toBe('awaiting_deposit');
      expect(await status(who, bare)).toBe('cancelled');
      expect(await receiptOrders()).toEqual([sale.id]);
      expect(await waiting()).toContain(intent.id);
      const latePanel = await panel(who, sale);
      expect(latePanel).toMatchObject({
        serverNow: ctx.clock.now().toISOString(),
        depositExpired: true,
      });
      expect(latePanel.history.find((row) => row.id === intent.id)).toMatchObject({
        receipt: 'waiting',
        receiptRejectReason: null,
      });

      const verify = `/api/admin/payments/${intent.id}/verify`;
      const done = await write(finance.client, verify);
      expect(done.body, JSON.stringify(done.body)).toMatchObject({ duplicate: false });
      expect((await write(finance.client, verify)).body).toMatchObject({ duplicate: true });
      expect(await status(who, sale)).toBe('in_production');
      expect(await receiptOrders()).toEqual([]);
      expect((await who.client.get(oldCode)).body).toMatchObject({
        paymentClosed: true,
        receiptPending: false,
      });
      expect(await waiting()).not.toContain(intent.id);
    });

    it('đơn đã hủy thì xác nhận biên lai thành khoản chờ hoàn, chỉ một lần', async () => {
      const who = await makeBuyer(ctx, 'cancelled-receipt');
      const sale = await order(who);
      const intent = await send(who, sale);
      expect((await write(who.client, `/api/orders/${sale.id}/cancel`)).status).toBeLessThan(300);
      expect((await who.client.get('/api/my/buyer-dashboard')).body.receipts).toMatchObject([
        { id: sale.id },
      ]);
      expect(await waiting()).toContain(intent.id);
      const verify = `/api/admin/payments/${intent.id}/verify`;
      const before = (await queue()).total;
      const [one, two] = await Promise.all([
        write(finance.client, verify),
        write(finance.client, verify),
      ]);
      expect([one.status, two.status]).toEqual([200, 200]);
      expect(new Set([one.body.id, two.body.id]).size).toBe(1);
      expect([one.body, two.body].filter((row) => row.refundPending)).toHaveLength(1);
      expect((await queue()).total).toBe(before + 1);
      expect(await waiting()).not.toContain(intent.id);
      expect((await notifications(who.client)).some((n) => n.title.startsWith('Sẽ hoàn'))).toBe(
        true,
      );
    });

    it('từ chối giữ ảnh, báo lý do, gia hạn cọc và cho nộp lại', async () => {
      const who = await makeBuyer(ctx, 'rejected-receipt');
      const sale = await order(who);
      const intent = await send(who, sale);
      const reject = `/api/admin/payments/${intent.id}/reject`;
      const body = { reason: 'Tài khoản chưa có khoản tiền này.' };
      for (const client of [moderator.client, who.client])
        expect((await write(client, reject, body)).status).toBe(403);
      expect((await write(finance.client, reject, { reason: 'x' })).status).toBe(422);
      await later(23 * HOUR, who);
      const refused = await write(finance.client, reject, body);
      expect(refused.status, JSON.stringify(refused.body)).toBe(200);
      expect((await write(finance.client, reject, body)).body.code).toBe(
        'RECEIPT_ALREADY_ANSWERED',
      );
      expect((await write(finance.client, `/api/admin/payments/${intent.id}/verify`)).status).toBe(
        422,
      );
      expect(await invited(who)).toEqual([sale.id]);
      expect(await waiting()).not.toContain(intent.id);
      const row = (await panel(who, sale)).history.find((item) => item.id === intent.id);
      expect(row).toMatchObject({ receipt: 'rejected', receiptRejectReason: body.reason });
      expect((await notifications(who.client)).some((n) => n.body?.includes(body.reason))).toBe(
        true,
      );
      const photos = await ctx.database.query(
        'SELECT "ownerType" FROM media_files WHERE "ownerId" = $1',
        [intent.id],
      );
      expect(photos).toEqual([{ ownerType: 'payment-proof-rejected' }]);

      // Hạn cọc gốc đã qua nhưng khách còn thời gian để thanh toán lại.
      await later(2 * HOUR, who);
      await ctx.sweep();
      expect(await status(who, sale)).toBe('awaiting_deposit');
      const again = await send(who, sale);
      const paid = await write(finance.client, `/api/admin/payments/${again.id}/verify`);
      expect(paid.status, JSON.stringify(paid.body)).toBe(200);
      expect(await status(who, sale)).toBe('in_production');
    });
  });

  it('báo nhà vườn khi duyệt và khi từ chối yêu cầu rút, kèm lý do', async () => {
    await ctx.database.query(
      `INSERT INTO farm_wallets ("artisanId","availableBalanceVnd") VALUES ($1, 500000)
       ON CONFLICT ("artisanId") DO UPDATE SET "availableBalanceVnd" = 500000`,
      [farm.profileId],
    );
    const payout = await write(farm.client, '/api/my/wallet/payouts', { amountVnd: '200000' });
    expect(payout.status, JSON.stringify(payout.body)).toBe(201);
    expect((await finance.client.get('/api/admin/finance')).body.payoutsPendingTotal).toBe(1);
    const path = `/api/admin/payouts/${payout.body.id}/transition`;
    await write(finance.client, path, { status: 'approved' });
    await write(finance.client, path, { status: 'rejected', reason: 'Sai tên chủ tài khoản' });
    const items = await notifications(farm.client);
    expect(items.some((n) => n.title.startsWith('Đã duyệt yêu cầu rút'))).toBe(true);
    expect(items.some((n) => n.body?.includes('Sai tên chủ tài khoản'))).toBe(true);
  });

  it('IPN VNPay gửi lại muộn vài giờ vẫn được nhận, thời điểm ở tương lai thì không', async () => {
    const other = await makeBuyer(ctx, 'ipn-buyer');
    const sale = await order(other);
    const intent = await write(other.client, `/api/orders/${sale.id}/payments`, {
      provider: 'vnpay',
    });
    const transactionNo = String(Date.now());
    const ipn = (offset) => {
      const paidAt = new Date(ctx.clock.now().getTime() + offset + 7 * 3600_000)
        .toISOString()
        .slice(0, 19)
        .replace(/[-:T]/g, '');
      const data = {
        vnp_Amount: String(BigInt(intent.body.amountVnd) * 100n),
        vnp_PayDate: paidAt,
        vnp_ResponseCode: '00',
        vnp_TmnCode: 'VBLOOM01',
        vnp_TransactionNo: transactionNo,
        vnp_TransactionStatus: '00',
        vnp_TxnRef: intent.body.paymentRef,
      };
      const canonical = new URLSearchParams(data).toString();
      const hash = createHmac('sha512', vnpayKey).update(canonical).digest('hex');
      return new Client(ctx.url).get(`/api/payments/ipn/vnpay?${canonical}&vnp_SecureHash=${hash}`);
    };
    expect((await ipn(3600_000)).body.RspCode).toBe('97');
    expect((await ipn(-6 * 3600_000)).body.RspCode).toBe('00');
    expect((await ipn(-6 * 3600_000)).body.RspCode).toBe('02');
  });

  it('xác nhận đặt lại mật khẩu bị giới hạn theo IP', async () => {
    const client = new Client(ctx.url);
    const statuses = [];
    for (let i = 0; i < 22; i++)
      statuses.push(
        (
          await client.post('/api/auth/password-reset/confirm', {
            token: 'x'.repeat(43),
            newPassword: 'MatKhauMoi123',
          })
        ).status,
      );
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(400));
    expect(statuses.slice(20)).toEqual([429, 429]);
  });
});
