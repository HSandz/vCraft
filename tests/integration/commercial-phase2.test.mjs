import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import { totp } from '../../apps/api/dist/modules/auth/factor-crypto.js';
import { Notification } from '../../apps/api/dist/modules/notifications/notification.entity.js';
import { gatewaySignature } from '../../apps/api/dist/modules/payments/gateways.js';
import {
  Client,
  PASSWORD,
  adminClient,
  boot,
  day,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  openRequest,
  placeBid,
  uniq,
} from './helpers.mjs';

const write = (client, path, json) =>
  client.request('POST', path, { headers: { 'Idempotency-Key': randomUUID() }, json });
const HOURLY = 60 * 60_000;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function decode32(secret) {
  const bits = [...secret]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

const webhookKey = randomUUID();

describe('Phase 2 — Đặt cọc, bàn giao, quyết toán và khiếu nại', () => {
  let ctx, admin, buyer, farm, finance, moderator, coordinator, shipper, otherFarm, thirdFarm;
  let staff, image;

  async function operator(role) {
    const email = `${uniq(role)}@test.example`;
    const record = await ctx.database.transaction((manager) =>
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
    return { client, id: record.id, email };
  }

  async function order({
    quantity = 1000,
    unitPrice = 10000,
    grower = farm,
    payUpfront = false,
  } = {}) {
    const request = await openRequest(ctx, buyer, grower.product.categoryId, {
      scope: 'targeted',
      targetArtisanSlug: grower.slug,
      quantity,
      unit: 'canh',
    });
    const bid = (await placeBid(ctx, grower, request.id, { quantity, unitPrice })).body.myBid;
    const accepted = await write(buyer.client, `/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
      payUpfront,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('awaiting_deposit');
    return accepted.body;
  }

  async function pay(orderId, provider = 'vnpay') {
    const created = await write(buyer.client, `/api/orders/${orderId}/payments`, { provider });
    expect(created.status).toBe(201);
    expect((await buyer.client.post(`/api/payments/${created.body.id}/simulate`)).status).toBe(200);
    return created.body;
  }

  async function startAndPack(orderView, grower = farm) {
    const [part] = orderView.allocations;
    expect((await grower.client.post(`/api/allocations/${part.id}/start`)).status).toBe(200);
    expect((await grower.client.post(`/api/allocations/${part.id}/pack`)).status).toBe(200);
    return part;
  }

  async function upload(client, type, id) {
    const res = await client.request('POST', '/api/media', {
      form: formWith({ ownerType: type, ownerId: id }, [image]),
    });
    expect(res.status).toBe(201);
    expect(res.body.failed).toEqual([]);
    return res.body.saved[0];
  }

  async function handover(orderView, id, actor = farm.client) {
    expect((await write(actor, `/api/shipments/${id}/dispatch`)).status).toBe(200);
    const shipments = await buyer.client.get(`/api/orders/${orderView.id}/shipments`);
    const { otp } = shipments.body.find((row) => row.id === id);
    expect(otp).toMatch(/^\d{4}$/);
    const input = { otp, recipientName: 'Khách nhận hoa' };
    const missing = await write(actor, `/api/shipments/${id}/deliver`, input);
    expect(missing).toMatchObject({ status: 422, body: { code: 'POD_PHOTO_REQUIRED' } });
    const photo = await upload(actor, 'shipment-pod', id);
    expect((await new Client(ctx.url).get(photo.thumb)).status).toBe(404);
    expect((await buyer.client.get(photo.thumb)).status).toBe(200);
    const saved = await write(actor, `/api/shipments/${id}/deliver`, input);
    expect(saved.status).toBe(200);
    return saved.body;
  }

  async function deliver(orderView, count = 1) {
    const part = orderView.allocations[0];
    const first = Math.floor(part.quantity / count);
    for (let i = 0; i < count; i++) {
      const planned = await write(farm.client, `/api/allocations/${part.id}/shipments`, {
        mode: 'farm_delivery',
        timeSlot: '04:00-07:00',
        changeNote: 'Khách đã đồng ý đổi từ nhận tại vườn sang giao tận nơi.',
        agreedAddress: 'Điểm giao thử tại Hà Nội',
        plannedQty: i + 1 === count ? part.quantity - first * i : first,
      });
      expect(planned.status).toBe(201);
      const state = await handover(orderView, planned.body.id);
      expect(state.allocationStatus).toBe(i + 1 === count ? 'delivered' : 'in_transit');
    }
    return part;
  }

  async function relogin() {
    for (const member of [
      buyer,
      farm,
      otherFarm,
      thirdFarm,
      finance,
      coordinator,
      moderator,
      shipper,
    ]) {
      await member.client.login(member.email, PASSWORD);
    }
  }

  async function enableFactor(actor) {
    const setup = await actor.client.post('/api/auth/2fa/setup', { password: PASSWORD });
    expect(setup.status).toBe(201);
    const secret = decode32(setup.body.secret);
    const code = totp(secret, Math.floor(ctx.clock.now().getTime() / 30000));
    expect((await actor.client.post('/api/auth/2fa/enable', { code })).body.verified).toBe(true);
    return secret;
  }

  // Cho phép chạy riêng từng ca sau SC-07, vẫn xác minh email trên một phiên mới.
  async function verifyFinanceByEmail() {
    const { body } = await finance.client.get('/api/auth/2fa');
    if (!body.enabled) {
      await enableFactor(finance);
      await finance.client.login(finance.email, PASSWORD);
    }
    expect((await finance.client.post('/api/auth/2fa/email')).status).toBe(204);
    const code = ctx.mail.at(-1).text.match(/\b\d{6}\b/)[0];
    expect(
      (await finance.client.post('/api/auth/2fa/verify', { code, method: 'email' })).body.verified,
    ).toBe(true);
  }

  beforeAll(async () => {
    ctx = await boot({ env: { VIETQR_WEBHOOK_SECRET: webhookKey } });
    admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'phase2-buyer');
    farm = await makeArtisan(ctx, admin, {
      name: 'Vườn Phase 2 chính',
      productName: 'Hoa giao ký quỹ',
    });
    otherFarm = await makeArtisan(ctx, admin, { name: 'Vườn Phase 2 thứ hai' });
    thirdFarm = await makeArtisan(ctx, admin, { name: 'Vườn Phase 2 thứ ba' });
    finance = await operator('finance_admin');
    coordinator = await operator('coordinator');
    moderator = await operator('moderator');
    shipper = await operator('shipper');
    image = await jpeg('hoa-giao.jpg', { width: 600, height: 400 });
    await ctx.database.query(
      'UPDATE artisan_profiles SET "bankCode" = \'VCB\', "bankAccountNumber" = \'0000000000\', "bankAccountHolder" = \'MINH HOA\' WHERE id = $1',
      [farm.profileId],
    );
    const email = (await makeBuyer(ctx, 'phase2-staff')).email;
    expect(
      (await farm.client.post('/api/artisans/me/staff', { email, title: 'Đóng gói' })).status,
    ).toBe(201);
    staff = new Client(ctx.url);
    await staff.login(email, PASSWORD);
  });

  afterAll(async () => ctx?.close());

  it('SC-07: 30/70, webhook đồng thời, hai chuyến PoD, PDF, kiểm nhận và rút qua 2FA', async () => {
    const sale = await order();
    const part = sale.allocations[0];
    const dashboard = async () => (await buyer.client.get('/api/my/buyer-dashboard')).body;
    const work = async () => (await staff.get('/api/my/work')).body;
    expect((await work()).allocations.items.some((a) => a.id === part.id)).toBe(false);
    expect((await work()).operations).toContainEqual(
      expect.objectContaining({ orderId: sale.id, state: 'waiting', action: 'deposit' }),
    );
    expect((await dashboard()).deposits).toContainEqual(
      expect.objectContaining({ id: sale.id, amountVnd: '3000000' }),
    );
    expect(await farm.client.post(`/api/allocations/${part.id}/start`)).toMatchObject({
      status: 409,
      body: { code: 'DEPOSIT_REQUIRED' },
    });
    const qr = await write(buyer.client, `/api/orders/${sale.id}/payments`, { provider: 'vietqr' });
    expect(qr.body).toMatchObject({ type: 'deposit', amountVnd: '3000000', sandbox: true });
    expect(qr.body.qrImage).toMatch(/^data:image\/png/);
    const event = {
      paymentRef: qr.body.paymentRef,
      externalEventId: randomUUID(),
      amountVnd: '3000000',
      timestamp: ctx.clock.now().getTime(),
    };
    const ipn = () =>
      new Client(ctx.url).request('POST', '/api/payments/webhooks/vietqr', {
        csrf: false,
        json: event,
        headers: { 'X-Payment-Signature': gatewaySignature('vietqr', event, webhookKey) },
      });
    const results = await Promise.all([ipn(), ipn()]);
    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(results.map((res) => res.body.duplicate).sort()).toEqual([false, true]);
    expect((await farm.client.get('/api/my/wallet')).body.wallet.pendingEscrowVnd).toBe('3000000');

    // Hai yêu cầu webhook đồng thời chỉ ghi một thông báo cho mỗi bên, với đúng kênh.
    const notices = ctx.database.getRepository(Notification);
    const buyerUrl = `/don-hang/${sale.id}`;
    const farmUrl = `/quan-ly/phan-viec/${sale.id}`;
    const paid = await notices.findBy([
      { type: 'payment.settled', link: buyerUrl },
      { type: 'payment.settled', link: farmUrl },
    ]);
    expect(paid).toHaveLength(2);
    const ownerId = (await farm.client.get('/api/auth/me')).body.user.id;
    expect(paid).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountId: buyer.id, link: buyerUrl }),
        expect.objectContaining({ accountId: ownerId, link: farmUrl }),
      ]),
    );
    // Giả lập lịch sử lưu chung URL khách. Đọc chuông chỉ đổi đích trả về, không sửa bản ghi.
    const old = paid.find((n) => n.accountId === ownerId);
    await notices.update(old.id, { link: buyerUrl });
    const history = (await farm.client.get('/api/notifications?pageSize=50')).body.items;
    expect(history.find((n) => n.id === old.id)).toMatchObject({
      link: farmUrl,
      contextLabel: expect.stringMatching(/^Đơn YC-/),
    });
    expect((await notices.findOneByOrFail({ id: old.id })).link).toBe(buyerUrl);
    const received = (await buyer.client.get('/api/notifications?pageSize=50')).body.items;
    expect(received.find((n) => n.type === 'payment.settled')).toMatchObject({ link: buyerUrl });
    expect(received.some((n) => n.id === old.id)).toBe(false);
    await startAndPack(sale);
    expect((await work()).allocations.items).toContainEqual(
      expect.objectContaining({ id: part.id, status: 'packed' }),
    );
    expect((await dashboard()).payments).toContainEqual(
      expect.objectContaining({ kind: 'wholesale', id: sale.id, amountVnd: '7000000' }),
    );
    const planned = await write(farm.client, `/api/allocations/${part.id}/shipments`, {
      mode: 'pickup',
      timeSlot: '08:00-11:00',
      scheduledOn: day(ctx.clock),
      plannedQty: 400,
    });
    expect(await write(farm.client, `/api/shipments/${planned.body.id}/dispatch`)).toMatchObject({
      status: 409,
      body: { code: 'BALANCE_REQUIRED' },
    });
    expect((await work()).operations).toContainEqual(
      expect.objectContaining({ id: planned.body.id, state: 'waiting', action: 'balance' }),
    );
    expect((await pay(sale.id, 'momo')).amountVnd).toBe('7000000');
    expect((await dashboard()).payments.some((p) => p.id === sale.id)).toBe(false);
    const second = await write(farm.client, `/api/allocations/${part.id}/shipments`, {
      mode: 'pickup',
      timeSlot: '14:00-17:00',
      scheduledOn: day(ctx.clock),
      plannedQty: 600,
    });
    expect(second.status).toBe(201);
    const assigned = await work();
    expect(assigned.allocations.items.some((a) => a.id === part.id)).toBe(false);
    expect(
      assigned.operations.filter((j) => j.orderId === sale.id && j.action === 'ready'),
    ).toHaveLength(2);
    expect((await handover(sale, planned.body.id)).allocationStatus).toBe('in_transit');
    expect((await handover(sale, second.body.id)).allocationStatus).toBe('delivered');
    expect((await farm.client.get('/api/my/wallet')).body.wallet).toMatchObject({
      pendingEscrowVnd: '10000000',
      availableBalanceVnd: '0',
    });
    expect(
      (await write(buyer.client, `/api/orders/${sale.id}/allocations/${part.id}/confirm`)).body
        .status,
    ).toBe('confirmed');
    for (const [accountId, link] of [
      [ownerId, farmUrl],
      [buyer.id, buyerUrl],
    ]) {
      expect(await notices.countBy({ accountId, link, type: 'allocation.confirmed' })).toBe(1);
    }
    const wallet = (await farm.client.get('/api/my/wallet')).body;
    expect(wallet.wallet).toMatchObject({ pendingEscrowVnd: '0', availableBalanceVnd: '9700000' });
    expect(wallet.ledger).toContainEqual(
      expect.objectContaining({ entryType: 'commission', amountVnd: '300000' }),
    );
    const panel = (await buyer.client.get(`/api/orders/${sale.id}/payments`)).body;
    const receipt = panel.documents.find((item) => item.type === 'payment_receipt');
    const file = await fetch(`${ctx.url}/api/invoices/${receipt.id}`, {
      headers: { Cookie: buyer.client.cookie },
    });
    expect(file.status).toBe(200);
    expect(
      Buffer.from(await file.arrayBuffer())
        .subarray(0, 4)
        .toString(),
    ).toBe('%PDF');
    // Chứng từ GTGT: cần hồ sơ doanh nghiệp, tổng tiền bằng hoa hồng + tiền chuyển cho nhà vườn, xuất được JSON.
    const noBusiness = await write(buyer.client, `/api/orders/${sale.id}/invoices/vat-request`);
    expect(noBusiness.status).toBe(409);
    await buyer.client.put('/api/auth/business-profile', {
      companyName: 'Hoa Tây Tựu',
      taxCode: '0123456789012',
      billingAddress: '12 đường Tây Tựu',
      invoiceEmail: 'hoadon@test.example',
    });
    expect((await write(buyer.client, `/api/orders/${sale.id}/invoices/vat-request`)).body).toEqual(
      { requested: true },
    );
    const vat = (await buyer.client.get(`/api/orders/${sale.id}/payments`)).body.documents.find(
      (item) => item.type === 'vat_request',
    );
    expect(vat.amountVnd).toBe('10000000');
    const vatJson = await (
      await fetch(`${ctx.url}/api/invoices/${vat.id}?format=json`, {
        headers: { Cookie: buyer.client.cookie },
      })
    ).json();
    expect(vatJson.snapshot).toMatchObject({
      business: { taxCode: '0123456789012' },
      lines: expect.arrayContaining([expect.objectContaining({ quantity: expect.any(Number) })]),
    });
    expect(vatJson.snapshot.lines.length).toBeGreaterThan(0);
    const financeList = (await finance.client.get('/api/admin/finance')).body.invoices;
    const record = financeList.find((i) => i.id === vat.id);
    expect(record).toMatchObject({
      orderId: sale.id,
      orderCode: vatJson.snapshot.code,
      createdAt: expect.any(String),
      type: 'vat_request',
    });
    expect(record).not.toHaveProperty('snapshot');
    const payout = await write(farm.client, '/api/my/wallet/payouts', { amountVnd: '500000' });
    expect(payout.status).toBe(201);
    const path = `/api/admin/payouts/${payout.body.id}/transition`;
    for (const blocked of [moderator.client, coordinator.client, staff]) {
      expect((await write(blocked, path, { status: 'approved' })).status).toBe(403);
    }
    expect(await write(finance.client, path, { status: 'approved' })).toMatchObject({
      status: 403,
      body: { code: 'TWO_FACTOR_REQUIRED' },
    });
    await enableFactor(finance);
    expect((await write(finance.client, path, { status: 'approved' })).body.status).toBe(
      'approved',
    );
    expect(
      await write(finance.client, path, { status: 'paid', bankRefCode: uniq('NB-2026') }),
    ).toMatchObject({ status: 200, body: { status: 'paid' } });
    expect((await farm.client.get('/api/my/wallet')).body.wallet).toMatchObject({
      availableBalanceVnd: '9200000',
      totalWithdrawnVnd: '500000',
    });
    // Sổ số dư khả dụng: mới nhất trước, số dư sau từng dòng khớp ví, từ chối thì trả lại tiền.
    const refused = await write(farm.client, '/api/my/wallet/payouts', { amountVnd: '200000' });
    expect(
      (
        await write(finance.client, `/api/admin/payouts/${refused.body.id}/transition`, {
          status: 'rejected',
          reason: 'x'.repeat(501),
        })
      ).status,
    ).toBe(422);
    await write(finance.client, `/api/admin/payouts/${refused.body.id}/transition`, {
      status: 'rejected',
      reason: 'Sai tên chủ tài khoản.',
    });
    const book = (await farm.client.get('/api/my/wallet')).body;
    expect(book.movements.map((m) => [m.kind, m.amountVnd, m.balanceVnd])).toEqual([
      ['withdraw_rejected', '200000', '9200000'],
      ['withdraw', '-200000', '9000000'],
      ['withdraw', '-500000', '9200000'],
      ['release', '9700000', '9700000'],
    ]);
    expect(book.movements[3]).toMatchObject({ orderId: sale.id, code: expect.any(String) });
    expect(book.payouts.map((p) => p.rejectReason)).toEqual(['Sai tên chủ tài khoản.', null]);
    const queue = (await finance.client.get('/api/admin/finance')).body.payouts;
    expect(queue.find((p) => p.id === refused.body.id)).toMatchObject({
      farmName: expect.any(String),
      rejectReason: 'Sai tên chủ tài khoản.',
    });
    expect(book.bank).toEqual({ code: 'VCB', accountLast4: '0000', holder: 'MINH HOA' });
    expect(JSON.stringify(book.bank)).not.toContain('0000000000');
    const stranger = (await otherFarm.client.get('/api/my/wallet')).body;
    expect(stranger).toMatchObject({
      movements: [],
      bank: { code: 'ACB', accountLast4: '1111', holder: 'VUON THU' },
    });
  });

  it('lưu phản hồi chấp nhận khiếu nại và yêu cầu xác thực hai bước nếu chủ vườn đã bật', async () => {
    const sale = await order({ quantity: 100 });
    await pay(sale.id);
    await startAndPack(sale);
    await pay(sale.id);
    const part = await deliver(sale);
    const draft = await write(
      buyer.client,
      `/api/orders/${sale.id}/allocations/${part.id}/disputes`,
      {
        reason: 'short_quantity',
        requestedRemedy: 'full_refund',
        description: 'Yêu cầu kiểm tra số lượng hoa đã giao.',
      },
    );
    expect(draft.status).toBe(201);
    await upload(buyer.client, 'dispute-buyer', draft.body.id);
    const path = `/api/disputes/${draft.body.id}`;
    const submitted = await write(buyer.client, path + '/submit', { version: 1 });
    expect(submitted.body.status).toBe('awaiting_vendor_response');
    const reply = {
      action: 'accept',
      version: submitted.body.version,
      response: 'Nhà vườn đồng ý hoàn tiền cho khách.',
    };

    await enableFactor(farm);
    try {
      await farm.client.login(farm.email, PASSWORD);
      expect(await write(farm.client, path + '/respond', reply)).toMatchObject({
        status: 403,
        body: { code: 'TWO_FACTOR_REQUIRED' },
      });
      expect((await buyer.client.get(path)).body.vendorResponse).toBeNull();

      await farm.client.post('/api/auth/2fa/email');
      const code = ctx.mail.at(-1).text.match(/\b\d{6}\b/)[0];
      expect(
        (await farm.client.post('/api/auth/2fa/verify', { code, method: 'email' })).body.verified,
      ).toBe(true);
      expect(await write(farm.client, path + '/respond', reply)).toMatchObject({
        status: 200,
        body: { status: 'closed', vendorResponse: reply.response },
      });
      expect((await buyer.client.get(path)).body.vendorResponse).toBe(reply.response);
    } finally {
      await ctx.database.query(
        'DELETE FROM account_factors WHERE "accountId" = (SELECT id FROM accounts WHERE email = $1)',
        [farm.email],
      );
    }
  });

  it('SC-08: đóng băng, đối chứng, quá hạn phản hồi và quyết toán phân tách', async () => {
    const sale = await order();
    await pay(sale.id);
    await startAndPack(sale);
    await pay(sale.id);
    const part = await deliver(sale);
    const draft = await write(
      buyer.client,
      `/api/orders/${sale.id}/allocations/${part.id}/disputes`,
      {
        reason: 'wilted_or_poor_quality',
        requestedRemedy: 'partial_refund',
        requestedRefundVnd: '3000000',
        description: 'Ba bó bị héo khi mở thùng giao sáng nay.',
      },
    );
    expect(draft.status).toBe(201);
    const claimPath = `/api/disputes/${draft.body.id}`;
    const orderPart = async (client) =>
      (await client.get(`/api/orders/${sale.id}`)).body.allocations.find(
        (row) => row.id === part.id,
      );
    expect(await orderPart(farm.client)).toMatchObject({
      disputeId: null,
      disputeStatus: null,
      disputeDueAt: null,
    });
    expect(await write(buyer.client, claimPath + '/submit', { version: 1 })).toMatchObject({
      status: 422,
      body: { code: 'DISPUTE_EVIDENCE_REQUIRED' },
    });
    const photo = await upload(buyer.client, 'dispute-buyer', draft.body.id);
    const submitted = await write(buyer.client, claimPath + '/submit', { version: 1 });
    expect(submitted.body.status).toBe('awaiting_vendor_response');
    for (const { client } of [farm, buyer, coordinator, finance]) {
      expect(await orderPart(client)).toMatchObject({
        disputeId: draft.body.id,
        disputeStatus: 'awaiting_vendor_response',
        disputeDueAt: submitted.body.vendorResponseDueAt,
      });
    }
    expect((await farm.client.get('/api/notifications')).body.items).toContainEqual(
      expect.objectContaining({
        type: 'dispute.opened',
        link: `/quan-ly/khieu-nai/${draft.body.id}`,
      }),
    );
    const match = expect.objectContaining({
      id: draft.body.id,
      buyerName: expect.any(String),
      farmName: expect.any(String),
    });
    expect(await orderPart(staff)).toMatchObject({
      disputeId: null,
      disputeStatus: 'awaiting_vendor_response',
      disputeDueAt: submitted.body.vendorResponseDueAt,
    });
    expect((await staff.get(claimPath)).status).toBe(403);
    expect((await farm.client.get('/api/disputes?as=farm')).body).toContainEqual(match);
    expect((await farm.client.get('/api/disputes?as=buyer')).body).not.toContainEqual(match);
    expect((await buyer.client.get('/api/disputes?as=buyer')).body).toContainEqual(match);
    expect((await buyer.client.get('/api/disputes?as=farm')).body).not.toContainEqual(match);
    expect((await farm.client.get(photo.thumb)).status).toBe(200);
    expect((await moderator.client.get(photo.thumb)).status).toBe(404);
    await upload(farm.client, 'dispute-vendor', draft.body.id);
    const contested = await write(farm.client, claimPath + '/respond', {
      version: submitted.body.version,
      action: 'contest',
      response: 'Thùng đã được kê ẩm và chụp trước khi gửi.',
    });
    expect(contested.body.status).toBe('under_mediation');
    expect(await orderPart(buyer.client)).toMatchObject({
      disputeStatus: 'under_mediation',
      disputeDueAt: null,
    });
    ctx.clock.set(new Date(ctx.clock.now().getTime() + 49 * HOURLY));
    await ctx.sweep();
    await relogin();
    expect((await buyer.client.get(`/api/orders/${sale.id}`)).body.status).toBe('disputed');
    const verdict = await write(coordinator.client, claimPath + '/verdict', {
      version: contested.body.version,
      verdict: 'partial_refund',
      refundVnd: '3000000',
      note: 'Đối chiếu ảnh bàn giao và ảnh đối chứng.',
    });
    expect(verdict.body.status).toBe('resolved');
    await verifyFinanceByEmail();
    expect(
      (await write(finance.client, claimPath + '/settle', { version: verdict.body.version })).body
        .status,
    ).toBe('closed');
    expect(await orderPart(farm.client)).toMatchObject({
      disputeId: draft.body.id,
      disputeStatus: 'closed',
      disputeDueAt: null,
    });
    for (const [client, prefix] of [
      [buyer.client, '/khieu-nai/'],
      [farm.client, '/quan-ly/khieu-nai/'],
    ]) {
      const closed = (await client.get('/api/notifications?pageSize=50')).body.items;
      expect(closed).toContainEqual(
        expect.objectContaining({ type: 'dispute.closed', link: prefix + draft.body.id }),
      );
    }
    const ledger = (await farm.client.get('/api/my/wallet')).body.ledger.filter(
      (row) => row.orderId === sale.id,
    );
    for (const [entryType, amountVnd] of [
      ['refund_buyer', '3000000'],
      ['commission', '210000'],
      ['release_farm', '6790000'],
    ]) {
      expect(ledger).toContainEqual(expect.objectContaining({ entryType, amountVnd }));
    }
    await expect(
      ctx.database.query('DELETE FROM escrow_ledger WHERE "orderId" = $1', [sale.id]),
    ).rejects.toMatchObject({ code: '55000' });

    const next = await order({ quantity: 200 });
    await pay(next.id);
    await startAndPack(next);
    await pay(next.id);
    const nextPart = await deliver(next);
    const second = await write(
      buyer.client,
      `/api/orders/${next.id}/allocations/${nextPart.id}/disputes`,
      {
        reason: 'short_quantity',
        requestedRemedy: 'full_refund',
        description: 'Yêu cầu kiểm tra các thùng giao trong buổi sáng.',
      },
    );
    await upload(buyer.client, 'dispute-buyer', second.body.id);
    await write(buyer.client, `/api/disputes/${second.body.id}/submit`, { version: 1 });
    ctx.clock.set(new Date(ctx.clock.now().getTime() + 25 * HOURLY));
    await ctx.sweep();
    await relogin();
    expect((await coordinator.client.get(`/api/disputes/${second.body.id}`)).body.status).toBe(
      'under_mediation',
    );
  });

  it('SC-06 & SC-10: xe lạnh gộp ba vườn, xác nhận sau 48h và hủy đặt cọc quá hạn', async () => {
    const sale = await order({ quantity: 300 });
    await pay(sale.id);
    await startAndPack(sale);
    await pay(sale.id);
    await deliver(sale);
    const awaiting = await order({ quantity: 500 });
    const update = await farm.client.put(`/api/my/batches/${farm.batch.id}`, {
      name: farm.batch.name,
      startDate: farm.batch.startDate,
      expectedQty: 500,
      expectedUnit: 'canh',
    });
    expect(update.status).toBe(200);
    const reserved = await farm.client.put(
      `/api/allocations/${awaiting.allocations[0].id}/batches`,
      {
        items: [{ batchId: farm.batch.id, allocatedQty: 500 }],
      },
    );
    expect(reserved.status).toBe(200);
    expect((await new Client(ctx.url).get(`/api/trace/${farm.batch.code}`)).body.availableQty).toBe(
      0,
    );
    const expireAt = new Date(ctx.clock.now().getTime() + 49 * HOURLY);
    ctx.clock.set(expireAt);
    await ctx.sweep();
    await ctx.sweep();
    await relogin();
    expect((await buyer.client.get(`/api/orders/${awaiting.id}`)).body.status).toBe('cancelled');
    expect((await buyer.client.get(`/api/orders/${sale.id}`)).body.status).toBe('completed');

    expect((await new Client(ctx.url).get(`/api/trace/${farm.batch.code}`)).body.availableQty).toBe(
      500,
    );

    const request = await openRequest(ctx, buyer, farm.product.categoryId, {
      scope: 'general',
      quantity: 300,
      neededOn: day(ctx.clock, 15),
    });
    const bids = [];
    for (const grower of [farm, otherFarm, thirdFarm]) {
      const reply = await placeBid(ctx, grower, request.id, { quantity: 100, unitPrice: 10000 });
      expect(reply.status).toBe(200);
      bids.push(reply.body.myBid);
    }
    expect(
      (await buyer.client.post(`/api/quotation-requests/${request.id}/request-coordination`, {}))
        .status,
    ).toBe(200);
    const plan = await coordinator.client.post(
      `/api/admin/quotation-requests/${request.id}/plans`,
      { lines: bids.map((bid) => ({ bidId: bid.id, quantity: 100 })) },
    );
    expect(plan.status).toBe(201);
    const sent = await write(coordinator.client, `/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    const accepted = await write(
      buyer.client,
      `/api/quotation-requests/${request.id}/accept-plan`,
      { planId: plan.body.id, planVersion: sent.body.version },
    );
    expect(accepted.status).toBe(200);
    const multi = accepted.body;
    await pay(multi.id);
    for (const part of multi.allocations)
      await startAndPack(
        { allocations: [part] },
        [farm, otherFarm, thirdFarm].find((grower) => grower.slug === part.artisan.slug),
      );
    await pay(multi.id);
    const manifest = await write(coordinator.client, `/api/orders/${multi.id}/manifests`, {
      allocationIds: multi.allocations.map((part) => part.id),
      timeSlot: '04:00-07:00',
      changeNote: 'Khách đã đồng ý đổi từ nhận tại vườn sang giao tận nơi.',
      agreedAddress: 'Điểm giao thử tại Hà Nội',
      shipperId: shipper.id,
    });
    expect(manifest.status).toBe(201);
    const assigned = await shipper.client.get('/api/my/shipments');
    const manifestRows = assigned.body.filter(
      (row) => row.manifestCode === manifest.body.manifestCode,
    );
    expect(manifestRows).toHaveLength(3);
    expect(manifestRows[0]).toEqual(
      expect.objectContaining({
        farmAddress: expect.any(String),
        farmLat: expect.anything(),
        farmLng: expect.anything(),
      }),
    );
    await handover(multi, manifestRows[0].id, shipper.client);
    const waiting = async () =>
      (await buyer.client.get('/api/my/buyer-dashboard')).body.wholesaleDeliveries.filter(
        (row) => row.id === multi.id,
      );
    expect(await waiting()).toMatchObject([
      { allocationId: manifestRows[0].allocationId, unitTotals: [{ unit: 'canh', quantity: 100 }] },
    ]);
    expect((await buyer.client.get('/api/orders/' + multi.id)).body.status).toBe('in_production');
    await handover(multi, manifestRows[1].id, shipper.client);
    const both = await waiting();
    expect(both).toHaveLength(2);
    expect(new Set(both.map((i) => i.allocationId)).size).toBe(2);
    expect(Date.parse(both[0].dueAt)).toBeLessThanOrEqual(Date.parse(both[1].dueAt));
  });
  it('chuyển khoản có biên lai riêng tư chỉ được đối soát với phiên tài chính đã xác thực', async () => {
    const sale = await order({ quantity: 100, payUpfront: true });
    const manual = await write(buyer.client, `/api/orders/${sale.id}/payments`, {
      provider: 'manual_bank',
    });
    expect(manual.body).toMatchObject({ type: 'full', amountVnd: '1000000' });
    const path = `/api/admin/payments/${manual.body.id}/verify`;
    expect((await write(coordinator.client, path)).status).toBe(403);
    expect(await write(finance.client, path)).toMatchObject({
      status: 403,
      body: { code: 'TWO_FACTOR_REQUIRED' },
    });
    await verifyFinanceByEmail();
    expect(await write(finance.client, path)).toMatchObject({
      status: 422,
      body: { code: 'BANK_PROOF_REQUIRED' },
    });
    const proof = await upload(buyer.client, 'payment-bank-proof', manual.body.id);
    expect((await coordinator.client.get(proof.thumb)).status).toBe(404);
    expect((await finance.client.get(proof.thumb)).status).toBe(200);
    expect((await write(finance.client, path)).body.duplicate).toBe(false);
    expect((await write(finance.client, path)).body.duplicate).toBe(true);
    expect((await buyer.client.get(`/api/orders/${sale.id}`)).body.status).toBe('in_production');
    expect((await buyer.client.get(`/api/orders/${sale.id}/payments`)).body.due.amountVnd).toBe(
      '0',
    );
  });
  it('điều phối lại chuyển ký quỹ, thu phần tăng và ghi hoàn phần giảm', async () => {
    const draft = await openRequest(ctx, buyer, farm.product.categoryId, {
      quantity: 100,
      scope: 'general',
    });
    const candidates = [];
    for (const [grower, unitPrice] of [
      [farm, 10000],
      [otherFarm, 12000],
      [thirdFarm, 9000],
    ]) {
      const result = await placeBid(ctx, grower, draft.id, { quantity: 100, unitPrice });
      expect(result.status).toBe(200);
      candidates.push(result.body.myBid);
    }
    const result = await write(buyer.client, `/api/quotation-requests/${draft.id}/accept-bid`, {
      bidId: candidates[0].id,
      bidVersion: candidates[0].version,
    });
    expect(result.status).toBe(200);
    const sale = result.body;
    await pay(sale.id);
    await pay(sale.id);
    async function move(source, index, target) {
      const proposed = await coordinator.client.post(
        `/api/admin/allocations/${source.id}/reallocations`,
        {
          bidId: candidates[index].id,
          quantity: 100,
          reason: 'Điều phối nhà vườn để bảo đảm chất lượng.',
        },
      );
      expect(proposed.status).toBe(201);
      const path = `/api/reallocations/${proposed.body.id}/accept`;
      const accepted = await write(target.client, path, { version: proposed.body.version });
      expect(accepted.status).toBe(200);
      if (proposed.body.buyerRequired) {
        expect(
          (await write(buyer.client, path, { version: accepted.body.version })).body.status,
        ).toBe('applied');
      }
      const detail = (await buyer.client.get(`/api/orders/${sale.id}`)).body;
      expect(detail.allocations.find((part) => part.id === source.id).status).toBe('reallocated');
      return detail.allocations.find((part) => part.artisan.slug === target.slug);
    }
    const higher = await move(sale.allocations[0], 1, otherFarm);
    expect((await pay(sale.id)).amountVnd).toBe('200000');
    const lower = await move(higher, 2, thirdFarm);
    const activeAdmin = await adminClient(ctx);
    expect(
      await activeAdmin.post(`/api/admin/allocations/${lower.id}/cancel`, {
        reason: 'Kiểm tra phần việc còn hoạt động duy nhất.',
      }),
    ).toMatchObject({ status: 409, body: { code: 'LAST_ALLOCATION' } });
    const [target] = await ctx.database.query(
      'SELECT "balanceAfterVnd" FROM escrow_ledger WHERE "allocationId" = $1 ORDER BY sequence DESC LIMIT 1',
      [lower.id],
    );
    expect(target.balanceAfterVnd).toBe('900000');
    const refunds = await ctx.database.query(
      'SELECT "amountVnd" FROM payment_transactions WHERE "orderId" = $1 AND status = \'refund_pending\'',
      [sale.id],
    );
    expect(refunds).toEqual([{ amountVnd: '300000' }]);
  });

  it('tiền về quá hạn ghi khoản chờ hoàn và không mở khóa đơn đã hủy', async () => {
    const sale = await order({ quantity: 100 });
    const intent = await write(buyer.client, `/api/orders/${sale.id}/payments`, {
      provider: 'vietqr',
    });
    expect(intent.status).toBe(201);
    expect((await write(buyer.client, `/api/orders/${sale.id}/cancel`)).body.status).toBe(
      'cancelled',
    );
    const event = {
      paymentRef: intent.body.paymentRef,
      externalEventId: randomUUID(),
      amountVnd: intent.body.amountVnd,
      timestamp: ctx.clock.now().getTime(),
    };
    const callback = () =>
      new Client(ctx.url).request('POST', '/api/payments/webhooks/vietqr', {
        csrf: false,
        json: event,
        headers: { 'X-Payment-Signature': gatewaySignature('vietqr', event, webhookKey) },
      });
    expect((await callback()).body.refundPending).toBe(true);
    expect((await callback()).body.duplicate).toBe(true);
    const [funds] = await ctx.database.query(
      'SELECT count(*) FROM escrow_ledger WHERE "orderId" = $1',
      [sale.id],
    );
    expect(funds.count).toBe('0');
    expect((await buyer.client.get(`/api/orders/${sale.id}`)).body.status).toBe('cancelled');
  });
});
