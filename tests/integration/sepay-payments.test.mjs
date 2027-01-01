import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  adminClient,
  boot,
  checkoutFields,
  day,
  makeArtisan,
  makeBuyer,
  openRequest,
  placeBid,
} from './helpers.mjs';

const KEY = 'sepay-test-key-0123456789abcdef';
const ACCOUNT = '0123456789';
const write = async (client, path, json) =>
  client.post(
    path,
    path === '/api/cart/checkout'
      ? { ...(await checkoutFields(client, json.addressId)), ...json }
      : json,
    { headers: { 'Idempotency-Key': randomUUID() } },
  );

describe('Thanh toán SePay: webhook, đối soát và trạng thái', () => {
  let ctx, buyer, farm, other, seq;
  const anonymous = () => new Client(ctx.url);
  const hook = (body, { auth = `Apikey ${KEY}` } = {}) =>
    anonymous().request('POST', '/api/payments/ipn/sepay', {
      csrf: false,
      json: body,
      headers: auth === null ? {} : { Authorization: auth },
    });
  /** Một giao dịch như SePay gửi: nhiều trường thừa mà ValidationPipe toàn cục sẽ từ chối nếu đi qua DTO. */
  const transfer = (ref, amount, extra = {}) => ({
    id: ++seq,
    gateway: 'VPBank',
    transactionDate: '2026-12-19 09:30:00',
    accountNumber: ACCOUNT,
    subAccount: null,
    code: ref,
    content: `${ref} thanh toan`,
    transferType: 'in',
    description: 'BankAPINotify',
    transferAmount: Number(amount),
    referenceCode: 'FT26000000001',
    accumulated: 0,
    ...extra,
  });
  const rows = (ref) =>
    ctx.database.query(
      'SELECT status,type,provider,"amountVnd","externalEventId" FROM payment_transactions WHERE "paymentRef"=$1 ORDER BY "createdAt"',
      [ref],
    );

  async function wholesaleDeposit() {
    const request = await openRequest(ctx, buyer, farm.product.categoryId, {
      scope: 'targeted',
      targetArtisanSlug: farm.slug,
      quantity: 1000,
      unit: 'canh',
    });
    const bid = (await placeBid(ctx, farm, request.id, { quantity: 1000, unitPrice: 10000 })).body
      .myBid;
    const accepted = await write(buyer.client, `/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
      payUpfront: false,
    });
    expect(accepted.status).toBe(200);
    const created = await write(buyer.client, `/api/orders/${accepted.body.id}/payments`, {
      provider: 'sepay',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return { orderId: accepted.body.id, intent: created.body };
  }

  async function retailCheckout(label) {
    const actor = await makeBuyer(ctx, label);
    const [variant] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty")
       VALUES ($1,$2,'Bó cúc bán lẻ','bo',120000,10) RETURNING id`,
      [other.product.id, randomUUID()],
    );
    const [address] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Cửa hàng','Trần Lan Anh','0988888888','12 Tây Tựu','Tây Tựu','Bắc Từ Liêm') RETURNING id`,
      [actor.id],
    );
    await actor.client.put('/api/cart/items', { variantId: variant.id, quantity: 1 });
    const checkout = await write(actor.client, '/api/cart/checkout', {
      addressId: address.id,
      timeSlot: '08:00-11:00',
      paymentMethod: 'sepay',
    });
    expect(checkout.status, JSON.stringify(checkout.body)).toBe(201);
    return { actor, checkout: checkout.body };
  }

  beforeAll(async () => {
    seq = Math.floor(Math.random() * 1_000_000) + 1000;
    ctx = await boot({
      env: {
        SEPAY_WEBHOOK_API_KEY: KEY,
        SEPAY_BANK_CODE: 'VPBank',
        SEPAY_ACCOUNT_NUMBER: ACCOUNT,
        SEPAY_ACCOUNT_NAME: 'NGUYEN VAN A',
      },
    });
    const admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'sepay-buyer');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn SePay sỉ' });
    other = await makeArtisan(ctx, admin, { name: 'Vườn SePay lẻ' });
    await ctx.database.query('UPDATE products SET "retailEnabled" = true WHERE id = $1', [
      other.product.id,
    ]);
  });
  afterAll(async () => ctx?.close());

  it('mở phương thức khi đã cấu hình và sinh hướng dẫn chuyển khoản có mã liền chữ-số', async () => {
    expect((await buyer.client.get('/api/payments/methods')).body).toMatchObject({ sepay: true });
    expect((await anonymous().get('/api/payments/methods')).status).toBe(401);
    const { intent } = await wholesaleDeposit();
    expect(intent.paymentRef).toMatch(/^VBL[A-Z0-9]{10}$/);
    expect(intent).toMatchObject({ provider: 'sepay', type: 'deposit', amountVnd: '3000000' });
    expect(intent.transfer).toMatchObject({
      bankCode: 'VPBank',
      accountNumber: ACCOUNT,
      accountName: 'NGUYEN VAN A',
      amountVnd: '3000000',
      content: intent.paymentRef,
    });
    const qr = new URL(intent.transfer.qrUrl);
    expect(qr.origin + qr.pathname).toBe('https://qr.sepay.vn/img');
    expect(Object.fromEntries(qr.searchParams)).toEqual({
      acc: ACCOUNT,
      bank: 'VPBank',
      amount: '3000000',
      des: intent.paymentRef,
    });
  });

  it('từ chối thiếu hoặc sai khóa API, không tác động giao dịch', async () => {
    const { intent } = await wholesaleDeposit();
    const body = transfer(intent.paymentRef, intent.amountVnd);
    for (const auth of [null, 'Apikey sai-khoa', `Bearer ${KEY}`, KEY, 'Apikey ']) {
      const res = await hook(body, { auth });
      expect(res.status, String(auth)).toBe(401);
    }
    expect(await rows(intent.paymentRef)).toHaveLength(1);
  });

  it('bỏ qua tiền ra, tài khoản khác, thiếu mã và mã lạ nhưng vẫn trả success', async () => {
    const { intent } = await wholesaleDeposit();
    const ref = intent.paymentRef;
    const cases = [
      [transfer(ref, intent.amountVnd, { transferType: 'out' }), 'not_incoming'],
      [transfer(ref, intent.amountVnd, { accountNumber: '9999999' }), 'other_account'],
      [
        transfer(null, intent.amountVnd, { code: null, content: 'DH123456 mua hang' }),
        'no_payment_code',
      ],
      [transfer('VBLZZZZZZZZZZ', '5000'), 'unknown_payment_code'],
    ];
    for (const [body, reason] of cases) {
      const res = await hook(body);
      expect(res.status, reason).toBe(200);
      expect(res.body).toEqual({ success: true, ignored: reason });
    }
    expect((await hook({ id: 'x' })).status).toBe(422);
    expect((await hook({})).status).toBe(422);
    expect(await rows(ref)).toHaveLength(1);
  });

  it('chỉ đối soát khi đúng số tiền: thiếu/thừa được ghi nhận chờ hoàn, không đánh dấu đã trả', async () => {
    const { orderId, intent } = await wholesaleDeposit();
    const short = await hook(transfer(intent.paymentRef, '2999999'));
    expect(short.body).toMatchObject({ success: true, reviewPending: true });
    const over = await hook(transfer(intent.paymentRef, '3000001'));
    expect(over.body).toMatchObject({ success: true, reviewPending: true });
    const states = await rows(intent.paymentRef);
    expect(states.map((row) => row.status).sort()).toEqual([
      'initiated',
      'refund_pending',
      'refund_pending',
    ]);
    expect(states.some((row) => row.status === 'settled')).toBe(false);
    const status = await buyer.client.get(`/api/payments/${intent.id}/status`);
    expect(status.body).toMatchObject({ status: 'pending', reviewPending: true });
    const panel = await buyer.client.get(`/api/orders/${orderId}/payments`);
    expect(panel.body.status).toBe('awaiting_deposit');
    // Gửi lại đúng số tiền sau đó vẫn đối soát được.
    const exact = await hook(transfer(intent.paymentRef, intent.amountVnd));
    expect(exact.body).toMatchObject({ success: true, duplicate: false });
  });

  it('đối soát cọc đơn sỉ, idempotent theo id giao dịch và chặn người khác xem trạng thái', async () => {
    const { orderId, intent } = await wholesaleDeposit();
    const another = await write(buyer.client, `/api/orders/${orderId}/payments`, {
      provider: 'sepay',
    });
    expect(another.status).toBe(201);
    expect(another.body.id).not.toBe(intent.id);
    const recreate = (id) => write(buyer.client, `/api/payments/${id}/recreate`, {});
    expect(await recreate(intent.id)).toMatchObject({
      status: 409,
      body: { code: 'PAYMENT_STILL_VALID' },
    });
    const otherStatus = () => buyer.client.get(`/api/payments/${another.body.id}/status`);
    expect((await otherStatus()).body).toMatchObject({ status: 'pending', paymentClosed: false });
    expect((await buyer.client.get(`/api/payments/${intent.id}/status`)).body.status).toBe(
      'pending',
    );
    const pendingBefore = BigInt(
      (await farm.client.get('/api/my/wallet')).body.wallet.pendingEscrowVnd,
    );
    const body = transfer(intent.paymentRef, intent.amountVnd, {
      content: `Chuyen tien ${intent.paymentRef.toLowerCase()}`,
      code: null,
    });
    const first = await hook(body);
    expect(first).toMatchObject({ status: 200, body: { success: true, duplicate: false } });
    const again = await hook(body);
    expect(again).toMatchObject({ status: 200, body: { success: true, duplicate: true } });
    const parallel = await Promise.all([hook(body), hook(body)]);
    expect(parallel.map((res) => res.status)).toEqual([200, 200]);
    const states = await rows(intent.paymentRef);
    expect(states.filter((row) => row.status === 'settled')).toHaveLength(1);
    expect(states.find((row) => row.status === 'settled')).toMatchObject({
      provider: 'sepay',
      externalEventId: `sepay-${body.id}`,
    });
    expect((await buyer.client.get(`/api/orders/${orderId}/payments`)).body.status).toBe(
      'in_production',
    );
    expect((await farm.client.get('/api/my/wallet')).body.wallet.pendingEscrowVnd).toBe(
      String(pendingBefore + 3000000n),
    );
    expect((await buyer.client.get(`/api/payments/${intent.id}/status`)).body.status).toBe('paid');
    expect((await otherStatus()).body).toMatchObject({
      paymentClosed: true,
      paymentBlocked: false,
    });
    expect(await recreate(intent.id)).toMatchObject({
      status: 409,
      body: { code: 'PAYMENT_ALREADY_SETTLED' },
    });
    expect(await recreate(another.body.id)).toMatchObject({
      status: 409,
      body: { code: 'PAYMENT_AMOUNT_CHANGED' },
    });
    const panel = async () => (await buyer.client.get(`/api/orders/${orderId}/payments`)).body;
    expect((await panel()).history.filter((entry) => entry.type === 'balance')).toHaveLength(0);
    const balance = await write(buyer.client, `/api/orders/${orderId}/payments`, {
      provider: 'sepay',
    });
    expect(balance).toMatchObject({ status: 201, body: { type: 'balance', amountVnd: '7000000' } });
    ctx.clock.advance(31 * 60_000);
    const renewed = await recreate(balance.body.id);
    expect(renewed).toMatchObject({
      status: 201,
      body: { type: 'balance', amountVnd: '7000000' },
    });
    expect(renewed.body.id).not.toBe(balance.body.id);
    expect((await other.client.get(`/api/payments/${intent.id}/status`)).status).toBe(403);
    // Chuyển thêm lần nữa cho cùng mã: ghi nhận chờ hoàn thay vì cộng ký quỹ lần hai.
    const extra = await hook(transfer(intent.paymentRef, intent.amountVnd));
    expect(extra.body).toMatchObject({ success: true, reviewPending: true });
    expect((await farm.client.get('/api/my/wallet')).body.wallet.pendingEscrowVnd).toBe(
      String(pendingBefore + 3000000n),
    );
  });

  it('đối soát nhóm đơn bán lẻ', async () => {
    const { actor, checkout } = await retailCheckout('sepay-retail');
    const { payment } = checkout;
    expect(payment.paymentRef).toMatch(/^VBL[A-Z0-9]{10}$/);
    expect(payment.transfer.amountVnd).toBe(payment.amountVnd);
    const order = `/api/retail-orders/${checkout.orders[0].id}`;
    expect((await actor.client.get(order)).body.status).toBe('pending_payment');
    const wrong = await hook(transfer(payment.paymentRef, '1000'));
    expect(wrong.body).toMatchObject({ success: true, reviewPending: true });
    expect((await actor.client.get(order)).body.status).toBe('pending_payment');
    const body = transfer(payment.paymentRef, payment.amountVnd);
    expect((await hook(body)).body).toMatchObject({ success: true, duplicate: false });
    expect((await hook(body)).body).toMatchObject({ success: true, duplicate: true });
    expect((await actor.client.get(order)).body.status).toBe('confirmed');
    expect((await actor.client.get(`/api/payments/${payment.id}/status`)).body.status).toBe('paid');
  });

  it('đối soát vé tham quan', async () => {
    const actor = await makeBuyer(ctx, 'sepay-tour');
    const exp = await other.client.post('/api/my/tour-experiences', {
      title: 'Tham quan cúc Tây Tựu SePay',
      type: 'photo_pass',
      description: 'Vé tham quan và chụp ảnh tại luống cúc đại đóa đang nở rộ ở Tây Tựu.',
      durationMinutes: 90,
      pricePerGuestVnd: '100000',
      groupDiscountMinGuests: 4,
      groupDiscountBps: 1000,
      freeCancelHours: 24,
    });
    expect(exp.status, JSON.stringify(exp.body)).toBe(201);
    const slot = await other.client.post(`/api/my/tour-experiences/${exp.body.id}/slots`, {
      visitDate: day(ctx.clock, 3),
      startTime: '08:00',
      endTime: '10:00',
      maxGuests: 5,
    });
    expect(slot.status, JSON.stringify(slot.body)).toBe(201);
    const booked = await write(actor.client, `/api/tour-slots/${slot.body.id}/bookings`, {
      guests: 2,
      paymentMethod: 'sepay',
    });
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    const { payment, booking } = booked.body;
    expect(payment.paymentRef).toMatch(/^VBL[A-Z0-9]{10}$/);
    expect(payment.transfer.content).toBe(payment.paymentRef);
    const path = `/api/tour-bookings/${booking.code}`;
    expect((await hook(transfer(payment.paymentRef, '1'))).body.reviewPending).toBe(true);
    expect((await actor.client.get(path)).body.status).toBe('pending_payment');
    expect((await hook(transfer(payment.paymentRef, payment.amountVnd))).body).toMatchObject({
      success: true,
      duplicate: false,
    });
    expect((await actor.client.get(path)).body.status).toBe('confirmed');
  });

  it('không dùng được mô phỏng cho người khác và không có đường tự đánh dấu đã trả', async () => {
    const { intent } = await wholesaleDeposit();
    expect((await other.client.post(`/api/payments/${intent.id}/simulate`)).status).toBe(403);
    // Webhook chuẩn hóa HMAC không nhận SePay.
    const res = await anonymous().request('POST', '/api/payments/webhooks/sepay', {
      csrf: false,
      json: {
        paymentRef: intent.paymentRef,
        externalEventId: 'x',
        amountVnd: intent.amountVnd,
        timestamp: Date.now(),
      },
    });
    expect(res.status).not.toBe(200);
    expect(await rows(intent.paymentRef)).toHaveLength(1);
  });
});

describe('SePay chưa cấu hình', () => {
  let unconfigured;
  beforeAll(async () => {
    unconfigured = await boot();
  });
  afterAll(async () => unconfigured?.close());

  it('không cung cấp phương thức, không tạo yêu cầu và từ chối webhook', async () => {
    const admin = await adminClient(unconfigured);
    const buyer = await makeBuyer(unconfigured, 'sepay-off');
    const farm = await makeArtisan(unconfigured, admin, { name: 'Vườn SePay tắt' });
    expect((await buyer.client.get('/api/payments/methods')).body.sepay).toBe(false);
    const request = await openRequest(unconfigured, buyer, farm.product.categoryId, {
      scope: 'targeted',
      targetArtisanSlug: farm.slug,
      quantity: 1000,
      unit: 'canh',
    });
    const bid = (
      await placeBid(unconfigured, farm, request.id, { quantity: 1000, unitPrice: 10000 })
    ).body.myBid;
    const accepted = await write(buyer.client, `/api/quotation-requests/${request.id}/accept-bid`, {
      bidId: bid.id,
      bidVersion: bid.version,
      payUpfront: false,
    });
    const created = await write(buyer.client, `/api/orders/${accepted.body.id}/payments`, {
      provider: 'sepay',
    });
    expect(created.status).toBe(503);
    const res = await new Client(unconfigured.url).request('POST', '/api/payments/ipn/sepay', {
      csrf: false,
      json: { id: 1 },
      headers: { Authorization: 'Apikey bat-ky-khoa-nao-do-1234' },
    });
    expect(res.status).toBe(401);
  });
});
