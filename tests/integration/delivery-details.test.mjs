import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { gatewaySignature } from '../../apps/api/dist/modules/payments/gateways.js';
import {
  boot,
  Client,
  adminClient,
  makeBuyer,
  makeArtisan,
  draftBody,
  day,
  jpeg,
  formWith,
  uniq,
  placeBid,
} from './helpers.mjs';

describe('Giao sỉ theo đúng mặt hàng, lô và số đã giao', () => {
  const webhookKey = randomUUID();
  let ctx, admin, buyer, farm, fc, bc;
  const post = (c, path, json, key = randomUUID()) =>
    c.post(path, json, { headers: { 'Idempotency-Key': key } });
  async function ok(request) {
    const response = await request;
    expect(response.status, JSON.stringify(response.body)).toBeLessThan(300);
    return response.body;
  }
  beforeAll(async () => {
    ctx = await boot({ env: { VIETQR_WEBHOOK_SECRET: webhookKey } });
    admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'delivery');
    farm = await makeArtisan(ctx, admin, { productName: 'Cúc cành vàng' });
    fc = farm.client;
    bc = buyer.client;
  });
  afterAll(async () => {
    await ctx?.close();
  });

  async function lot(name, product = farm.product, expectedQty = 100) {
    const batch = await ok(
      fc.post('/api/my/batches', {
        productId: product.id,
        name,
        startDate: day(ctx.clock, -12),
        story: 'Chăm sóc tại vườn, kiểm tra và thu hoạch từng đợt tại Tây Tựu.',
        expectedQty,
        expectedUnit: product.unit,
      }),
    );
    await ok(
      fc.request('POST', `/api/my/batches/${batch.id}/milestones`, {
        form: formWith(
          { stage: 'Thu hoạch', doneOn: day(ctx.clock, -1), requestKey: uniq('harvest') + '12345' },
          [await jpeg('cuc.jpg', { width: 400, height: 300 })],
        ),
      }),
    );
    await ok(fc.post(`/api/my/batches/${batch.id}/publish`));
    return batch.id;
  }
  const readLot = (id) => ok(fc.get(`/api/my/batches/${id}`));
  async function orderFor(lines, pay = true, customer = bc) {
    const categoryId = farm.product.categoryId;
    const request = await ok(
      post(
        customer,
        '/api/quotation-requests',
        draftBody(ctx, categoryId, {
          scope: 'targeted',
          targetArtisanSlug: farm.slug,
          deliveryTimeSlot: '14:00-17:00',
          quantity: 100,
          ...(lines
            ? {
                lineItems: lines.map(({ quantity, unit }, index) => ({
                  categoryId,
                  title: 'Cúc loại ' + (index + 1),
                  quantity,
                  unit: unit ?? 'canh',
                })),
              }
            : {}),
        }),
      ),
    );
    await ok(post(customer, `/api/quotation-requests/${request.id}/send`));
    const offer = lines
      ? {
          lineItems: request.lineItems.map((line, i) => ({
            rfqLineItemId: line.id,
            maxQuantity: line.quantity,
            unitPrice: lines[i].price,
            batchId: lines[i].batchId,
          })),
        }
      : { quantity: 100, unitPrice: 5000 };
    const bid = (await ok(placeBid(ctx, farm, request.id, offer))).myBid;
    const order = await ok(
      post(customer, `/api/quotation-requests/${request.id}/accept-bid`, {
        bidId: bid.id,
        bidVersion: bid.version,
        payUpfront: true,
      }),
    );
    const payment = await ok(
      post(customer, `/api/orders/${order.id}/payments`, { provider: pay ? 'vnpay' : 'vietqr' }),
    );
    if (!pay) return { order, payment };
    await ok(customer.post(`/api/payments/${payment.id}/simulate`));
    const part = order.allocations[0],
      base = `/api/allocations/${part.id}`;
    await ok(fc.post(base + '/start'));
    return {
      order,
      part,
      base,
      link: (batchId, allocatedQty = 100) =>
        fc.put(base + '/batches', { items: [{ batchId, allocatedQty }] }),
      pack: () => fc.post(base + '/pack'),
      plan: (plannedQty, extra = {}) =>
        post(fc, base + '/shipments', {
          mode: 'pickup',
          timeSlot: '14:00-17:00',
          scheduledOn: day(ctx.clock, 2),
          plannedQty,
          ...extra,
        }),
    };
  }
  async function prepareDelivery(order, trip, customer = bc) {
    await ok(post(fc, `/api/shipments/${trip.id}/dispatch`));
    await ok(
      fc.request('POST', '/api/media', {
        form: formWith({ ownerType: 'shipment-pod', ownerId: trip.id }, [
          await jpeg('giao.jpg', { width: 400, height: 300 }),
        ]),
      }),
    );
    const { otp } = (await ok(customer.get(`/api/orders/${order.id}/shipments`))).find(
      (s) => s.id === trip.id,
    );
    return () =>
      post(fc, `/api/shipments/${trip.id}/deliver`, { otp, recipientName: 'Khách nhận hoa' });
  }
  async function deliver(order, trip, customer = bc) {
    const handOver = await prepareDelivery(order, trip, customer);
    await ok(handOver());
  }

  it('thu hồi lô đã chốt chặn tạo mã và đưa tiền đến sau thu hồi vào đối soát đúng một lần', async () => {
    const batch = await lot('Cúc chờ xác minh');
    const { order, payment } = await orderFor(
      [
        { quantity: 20, price: 3000, batchId: batch },
        { quantity: 5, price: 5000 },
      ],
      false,
    );
    const path = `/api/orders/${order.id}/payments`;
    const moderation = '/api/admin/batches/' + batch;
    await ok(
      admin.post(moderation + '/revoke', { reason: 'Kiểm tra nhật ký trước khi xuất hàng.' }),
    );
    expect((await ok(bc.get(path))).paymentBlocked).toBe(true);
    expect((await ok(bc.get(`/api/payments/${payment.id}/status`))).paymentBlocked).toBe(true);
    expect((await post(bc, path, { provider: 'vnpay' })).body.code).toBe('BATCH_REVOKED');
    const event = {
      paymentRef: payment.paymentRef,
      externalEventId: randomUUID(),
      amountVnd: payment.amountVnd,
      timestamp: ctx.clock.now().getTime(),
    };
    const callback = () =>
      ok(
        new Client(ctx.url).request('POST', '/api/payments/webhooks/vietqr', {
          csrf: false,
          json: event,
          headers: { 'X-Payment-Signature': gatewaySignature('vietqr', event, webhookKey) },
        }),
      );
    const callbacks = await Promise.all([callback(), callback()]);
    expect(callbacks.map((r) => r.duplicate).sort()).toEqual([false, true]);
    expect(callbacks.every((r) => r.refundPending)).toBe(true);
    const panel = await ok(bc.get(path));
    expect(panel.status).toBe('awaiting_deposit');
    expect(panel.history.filter((item) => item.status === 'refund_pending')).toHaveLength(1);
    await ok(admin.post(moderation + '/restore'));
    expect((await ok(bc.get(path))).paymentBlocked).toBe(false);
  });

  it('giữ nguyên liên kết khi chọn nhầm loại hoặc đơn vị, không đóng gói khi chỉ giữ 40/100', async () => {
    const sale = await orderFor();
    const correct = await lot('Cúc cắt cành');
    await ok(sale.link(correct, 40));
    const ambiguous = await fc.put(sale.base + '/batches', {
      batchIds: [correct],
      items: [{ batchId: correct, allocatedQty: 100 }],
    });
    expect(ambiguous.status).toBe(422);
    const categories = await ok(fc.get('/api/categories'));
    const rose = categories.find((c) => c.slug === 'hoa-hong').id;
    const editProduct = (categoryId, unit = 'canh') =>
      fc.put('/api/my/products/' + farm.product.id, {
        name: farm.product.name,
        categoryId,
        unit,
        form: 'cut',
        referencePrice: 4000,
        description: 'Cúc cắt cành thử nghiệm đang chờ bàn giao tại vườn.',
      });
    expect((await editProduct(rose)).body.code).toBe('PRODUCT_BATCH_RESERVED');
    // Lô từ trước khi khai đơn vị riêng dùng đơn vị của sản phẩm.
    await ctx.database.query('UPDATE batches SET "expectedUnit" = NULL WHERE id=$1', [correct]);
    expect((await editProduct(farm.product.categoryId, 'chau')).body.code).toBe(
      'PRODUCT_BATCH_RESERVED',
    );
    await ok(editProduct(farm.product.categoryId));
    const changeUnit = (expectedUnit) =>
      fc.put('/api/my/batches/' + correct, {
        name: 'Cúc cắt cành',
        startDate: day(ctx.clock, -12),
        expectedQty: 100,
        expectedUnit,
      });
    expect((await changeUnit('chau')).body.code).toBe('BATCH_UNIT_RESERVED');
    await ok(changeUnit('canh'));
    for (const [name, categoryId, form, unit] of [
      ['Hồng cành', rose, 'cut', 'canh'],
      ['Cúc chậu', farm.product.categoryId, 'pot', 'chau'],
    ]) {
      const prod = await ok(
        fc.post('/api/my/products', {
          name,
          categoryId,
          form,
          unit,
          referencePrice: 5000,
          description: 'Hoa thu hái và tuyển lựa sau khi chăm sóc tại vườn.',
        }),
      );
      const wrong = await lot(name, prod);
      expect(await sale.link(wrong)).toMatchObject({
        status: 409,
        body: { code: 'CONTRACT_BATCH_MISMATCH' },
      });
      expect((await readLot(wrong)).reservedQty).toBe(0);
    }
    expect((await readLot(correct)).reservedQty).toBe(40);
    expect(await sale.pack()).toMatchObject({
      status: 409,
      body: { code: 'INSUFFICIENT_BATCH_CAPACITY' },
    });
    await ok(sale.link(correct));
    await ok(sale.pack());
    expect((await sale.plan(100, { mode: 'farm_delivery' })).body.code).toBe(
      'DELIVERY_CHANGE_REQUIRED',
    );
    expect(
      (await sale.plan(100, { mode: 'farm_delivery', changeNote: 'Đã đồng ý giao tận nơi.' })).body
        .code,
    ).toBe('DELIVERY_ADDRESS_REQUIRED');
    expect((await sale.plan(100, { scheduledOn: day(ctx.clock, -1) })).body.code).toBe(
      'INVALID_SHIPMENT_DATE',
    );
    const trip = await ok(sale.plan(100));
    await ok(
      admin.post(`/api/admin/batches/${correct}/revoke`, {
        reason: 'Nguồn gốc lô cần được xác minh.',
      }),
    );
    expect((await post(fc, `/api/shipments/${trip.id}/dispatch`)).body.code).toBe(
      'CONTRACT_BATCH_MISMATCH',
    );
  });

  it('kiểm ngày thu theo đúng dòng của chuyến, chặn cả mã đã cấp khi lô bị thu hồi', async () => {
    const first = await lot('Cúc thu hôm nay'),
      second = await lot('Cúc thu sau');
    const setHarvest = (expectedHarvestOn, harvestedQty) =>
      fc.put('/api/my/batches/' + second, {
        name: 'Cúc thu sau',
        startDate: day(ctx.clock, -12),
        expectedQty: 100,
        expectedUnit: 'canh',
        expectedHarvestOn,
        harvestedQty,
      });
    const later = day(ctx.clock, 5);
    await ok(setHarvest(later));
    const { order, part, pack, plan } = await orderFor([
      { quantity: 20, price: 3000, batchId: first },
      { quantity: 5, price: 5000, batchId: second },
    ]);
    expect((await setHarvest(null)).status).toBe(422);
    await ok(pack());
    const line = (i, quantity) => [
      { refId: part.contractSnapshot.lines[i].rfqLineItemId, quantity },
    ];
    expect((await plan(5, { items: line(1, 5) })).body.code).toBe('BATCH_NOT_READY');
    const now = await ok(plan(20, { items: line(0, 20), scheduledOn: day(ctx.clock) }));
    const laterTrip = await ok(plan(5, { scheduledOn: later }));
    const path = '/api/shipments/' + laterTrip.id;
    const status = async () =>
      (await ok(bc.get('/api/orders/' + order.id + '/shipments'))).find(
        (s) => s.id === laterTrip.id,
      );
    expect((await status()).blockedReason).toContain('thu hoạch');
    const jobs = (await ok(fc.get('/api/my/work'))).operations;
    expect(jobs).toContainEqual(expect.objectContaining({ id: now.id, action: 'ready' }));
    expect(jobs).toContainEqual(expect.objectContaining({ id: laterTrip.id, action: 'harvest' }));
    expect((await post(fc, path + '/dispatch')).body.code).toBe('BATCH_NOT_READY');
    await deliver(order, now);
    await ok(setHarvest(later, 100));
    await ok(post(fc, path + '/dispatch'));
    const { otp } = await status();
    expect(otp).toMatch(/^\d{4}$/);
    const moderation = '/api/admin/batches/' + second;
    await ok(admin.post(moderation + '/revoke', { reason: 'Xác minh xuất xứ của hoa đang giao.' }));
    const held = await status();
    expect(held.otp).toBeUndefined();
    expect(held.blockedReason).toContain('thu hồi');
    expect(held).not.toHaveProperty('contractSnapshot');
    expect((await post(fc, path + '/deliver', { otp, recipientName: 'Người mua' })).status).toBe(
      409,
    );
    await ok(admin.post(moderation + '/restore'));
    expect((await status()).otp).toBe(otp);
  });

  it('giữ chuyến mở sau 151 chuyến hủy, lọc theo người, ngày và phân trang trước khi hiển thị', async () => {
    const sale = await orderFor();
    await ok(sale.pack());
    expect(
      (await sale.plan(50, { scheduledOn: undefined, timeSlot: '04:00-07:00' })).body.code,
    ).toBe('DELIVERY_CHANGE_REQUIRED');
    const first = await ok(sale.plan(50));
    const later = await ok(sale.plan(50, { scheduledOn: day(ctx.clock, 3) }));
    const work = await ok(fc.get('/api/my/work'));
    expect(work.operations).toContainEqual(
      expect.objectContaining({
        id: later.id,
        action: 'scheduled',
        state: 'waiting',
      }),
    );
    await ok(post(fc, `/api/shipments/${first.id}/dispatch`));
    await ctx.database.query(
      `INSERT INTO shipments ("allocationId",mode,"timeSlot","plannedQty",status)
     SELECT $1,'pickup','08:00-11:00',1,'cancelled' FROM generate_series(1,151)`,
      [sale.part.id],
    );
    const page = await ok(fc.get('/api/my/shipments?historyPage=16'));
    expect(page.historyTotal).toBeGreaterThanOrEqual(151);
    expect(page.page).toBe(16);
    expect(page.items.filter((t) => t.status === 'cancelled')).toHaveLength(1);
    expect(page.items.find((t) => t.id === first.id)).toMatchObject({
      scheduledOn: day(ctx.clock, 2),
      status: 'in_transit',
    });
    expect(page.items.find((t) => t.id === later.id)).toMatchObject({
      scheduledOn: day(ctx.clock, 3),
      status: 'planned',
    });
    const date = await ok(
      fc.get('/api/my/shipments?historyPage=1&scheduledOn=' + day(ctx.clock, 3)),
    );
    expect(date.items.map((t) => t.id)).toEqual([later.id]);
    expect(date.historyTotal).toBe(0);
    expect((await ok(fc.get('/api/my/shipments?tripId=' + first.id))).map((t) => t.id)).toEqual([
      first.id,
    ]);
    expect(await ok(fc.get('/api/my/shipments?assignedTo=' + randomUUID()))).toEqual([]);
  });

  it('không giữ thêm khi đóng lô, không vượt tồn khi hai đơn cùng giữ', async () => {
    const a = await orderFor(),
      b = await orderFor();
    const batch = await lot('Cúc cho hai đơn', farm.product, 150);
    const results = await Promise.all([a.link(batch), b.link(batch)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await readLot(batch)).reservedQty).toBe(100);
    await ok(fc.post(`/api/my/batches/${batch}/close`));
    const waiting = results[0].status === 200 ? b : a;
    expect((await waiting.link(batch, 50)).body.code).toBe('BATCH_NOT_FOR_SALE');
    await ok((results[0].status === 200 ? a : b).pack());
  });

  it.each([
    [3000, 20000, 'chau', 100000],
    [20000, 3000, 'canh', 15000],
    [3000, 3000, 'canh', 15000],
  ])(
    'chốt thiếu đúng dòng khi giá %i và %i, đơn vị thứ hai %s',
    async (first, second, unit, refund) => {
      const sale = await orderFor([
        { price: first, quantity: 20 },
        { price: second, quantity: 5, unit },
      ]);
      const { part, order } = sale;
      await ok(sale.pack());
      expect((await sale.plan(20)).body.code).toBe('DELIVERY_ITEMS_REQUIRED');
      const items = [{ refId: part.contractSnapshot.lines[0].rfqLineItemId, quantity: 20 }];
      const trip = await ok(sale.plan(20, { items }));
      expect((await sale.plan(1, { items: [{ ...items[0], quantity: 1 }] })).status).toBe(422);
      await deliver(order, trip);
      const reason = { reason: 'Không đủ hoa giao phần thứ hai.' };
      await ok(post(admin, `/api/admin/allocations/${part.id}/close-short`, reason));
      const view = await ok(bc.get(`/api/orders/${order.id}`));
      expect(view.allocations[0]).toMatchObject({
        deliveredQty: 20,
        shortRefundVnd: refund,
        deliveredItems: items,
      });
      const key = randomUUID();
      const confirm = () =>
        post(bc, `/api/orders/${order.id}/allocations/${part.id}/confirm`, {}, key);
      await ok(confirm());
      await ok(confirm());
      const rows = await ctx.database.query(
        'SELECT "amountVnd" FROM escrow_ledger WHERE "allocationId"=$1 AND "entryType"=$2',
        [part.id, 'refund_buyer'],
      );
      expect(rows).toEqual([{ amountVnd: String(refund) }]);
    },
  );

  it('giao 20 từ lô có mã xếp sau, trả đủ 5 của lô còn lại, khóa nguồn đã chào', async () => {
    const [second, first] = [await lot('Cúc loại một'), await lot('Cúc loại hai')].sort();
    const { order, part, base, pack, plan } = await orderFor([
      { quantity: 20, price: 3000, batchId: first },
      { quantity: 5, price: 20000 },
    ]);
    const [l1, l2] = part.contractSnapshot.lines;
    const assign = (rfqLineItemId, batchId) =>
      fc.put(base + '/batches', { lineSources: [{ rfqLineItemId, batchId }] });
    expect((await assign(l1.rfqLineItemId, second)).status).toBe(409);
    await ok(assign(l2.rfqLineItemId, second));
    expect((await readLot(second)).reservedQty).toBe(5);
    await ok(pack());
    const trip = await ok(plan(20, { items: [{ refId: l1.rfqLineItemId, quantity: 20 }] }));
    await deliver(order, trip);
    await ok(
      post(admin, `/api/admin/allocations/${part.id}/close-short`, {
        reason: 'Thiếu toàn bộ số lượng dòng thứ hai.',
      }),
    );
    expect(await readLot(first)).toMatchObject({ deliveredQty: 20, reservedQty: 20 });
    expect(await readLot(second)).toMatchObject({ deliveredQty: 0, reservedQty: 0 });
    expect((await ok(bc.get(`/api/orders/${order.id}`))).allocations[0].shortRefundVnd).toBe(
      100000,
    );
  });

  it('đóng gói và lập chuyến cùng giao dịch, lỗi trả nguyên trạng và gửi lặp chỉ tạo một chuyến', async () => {
    const customer = (await makeBuyer(ctx, 'pack')).client;
    const sale = await orderFor(undefined, true, customer);
    const batch = await lot('Cúc giao trọn chuyến');
    await ok(sale.link(batch));
    const path = sale.base + '/shipments';
    const trigger = {
      packBeforePlanning: true,
      mode: 'pickup',
      timeSlot: '14:00-17:00',
      plannedQty: 100,
    };
    const read = async () =>
      (await ok(customer.get('/api/orders/' + sale.order.id))).allocations[0];
    expect((await post(customer, path, trigger)).status).toBe(403);
    expect((await post(fc, path, { ...trigger, plannedQty: 50 })).body.code).toBe(
      'SINGLE_DROP_REQUIRED',
    );
    expect((await post(fc, path, { ...trigger, scheduledOn: day(ctx.clock, -1) })).body.code).toBe(
      'INVALID_SHIPMENT_DATE',
    );
    expect(await read()).toMatchObject({ status: 'in_production', hasOpenShipment: false });
    const key = randomUUID();
    const request = () => ok(post(fc, path, trigger, key));
    const first = await request();
    expect(await request()).toEqual(first);
    expect(await read()).toMatchObject({ status: 'packed', hasOpenShipment: true });
    expect(await ok(customer.get('/api/orders/' + sale.order.id + '/shipments'))).toHaveLength(1);
    expect((await sale.link(batch)).status).toBe(409);
    await deliver(sale.order, first, customer);
  });

  it('khi đã đóng gói chỉ cho đổi lô chưa cam kết nếu giữ đủ và không có chuyến mở', async () => {
    const customer = (await makeBuyer(ctx, 'pack')).client;
    const sale = await orderFor(undefined, true, customer);
    const original = await lot('Cúc cần thay lô'),
      replacement = await lot('Cúc thay thế');
    await ok(sale.link(original));
    await ok(sale.pack());
    expect((await sale.link(replacement, 40)).body.code).toBe('INSUFFICIENT_BATCH_CAPACITY');
    expect((await readLot(original)).reservedQty).toBe(100);
    await ok(sale.link(replacement));
    expect((await readLot(original)).reservedQty).toBe(0);
    expect((await readLot(replacement)).reservedQty).toBe(100);
    const planned = await ok(sale.plan(100));
    expect((await sale.link(original)).status).toBe(409);
    await ok(
      post(fc, '/api/shipments/' + planned.id + '/cancel', {
        reason: 'Đổi nguồn trước khi bàn giao.',
      }),
    );
    await ok(sale.link(original));
  });

  it('đơn cũ đã chốt thiếu nhưng chưa rõ từng dòng giữ nguyên ký quỹ cả khi vườn đồng ý giao bù', async () => {
    const customer = (await makeBuyer(ctx, 'unresolved')).client;
    const { order, part, pack, plan } = await orderFor(
      [
        { price: 3000, quantity: 20 },
        { price: 20000, quantity: 5, unit: 'chau' },
      ],
      true,
      customer,
    );
    await ok(pack());
    const items = [{ refId: part.contractSnapshot.lines[0].rfqLineItemId, quantity: 20 }];
    const trip = await ok(plan(20, { items }));
    await deliver(order, trip, customer);
    await ok(
      post(admin, `/api/admin/allocations/${part.id}/close-short`, {
        reason: 'Khách đồng ý chỉ nhận một phần.',
      }),
    );
    // Tái hiện đơn cũ từ trước migration, chưa quyết toán.
    await ctx.database.query('UPDATE shipments SET items = NULL WHERE id=$1', [trip.id]);
    await ctx.database.query('UPDATE allocations SET "deliveredItems" = NULL WHERE id=$1', [
      part.id,
    ]);
    const base = `/api/orders/${order.id}/allocations/${part.id}`;
    expect((await post(customer, base + '/confirm', {})).body.code).toBe('DELIVERY_ITEMS_REQUIRED');
    const draft = await ok(
      post(customer, base + '/disputes', {
        reason: 'damaged_in_transit',
        requestedRemedy: 'replacement_delivery',
        description: 'Cành hoa bị dập khi mở thùng hàng.',
      }),
    );
    const path = '/api/disputes/' + draft.id;
    await ok(
      customer.request('POST', '/api/media', {
        form: formWith({ ownerType: 'dispute-buyer', ownerId: draft.id }, [
          await jpeg('phan-anh.jpg', { width: 400, height: 300 }),
        ]),
      }),
    );
    const sent = await ok(post(customer, path + '/submit', { version: draft.version }));
    expect(sent.shortRefundVnd).toBeNull();
    const accepted = await post(fc, path + '/respond', {
      version: sent.version,
      action: 'accept',
      response: 'Vườn đồng ý giao lại.',
    });
    expect(accepted).toMatchObject({ status: 409, body: { code: 'DELIVERY_ITEMS_REQUIRED' } });
    expect(await ok(customer.get(path))).toMatchObject({
      status: 'awaiting_vendor_response',
      shortRefundVnd: null,
      verdict: null,
    });
    expect(await ok(customer.get(`/api/orders/${order.id}/shipments`))).toHaveLength(1);
    const rows = await ctx.database.query(
      'SELECT "entryType" FROM escrow_ledger WHERE "allocationId"=$1 ORDER BY sequence DESC LIMIT 1',
      [part.id],
    );
    expect(rows).toEqual([{ entryType: 'freeze' }]);
  });

  it('điều phối đối chiếu chuyến cũ theo chứng từ đúng một lần trước khi chốt giá từng dòng', async () => {
    const customer = (await makeBuyer(ctx, 'legacy')).client;
    const { order, part, pack, plan } = await orderFor(
      [
        { price: 3000, quantity: 20 },
        { price: 20000, quantity: 5, unit: 'chau' },
      ],
      true,
      customer,
    );
    const [a, b] = part.contractSnapshot.lines;
    const items = [{ refId: a.rfqLineItemId, quantity: 20 }];
    await ok(pack());
    const trip = await ok(plan(20, { items }));
    await deliver(order, trip, customer);
    const path = `/api/admin/shipments/${trip.id}/reconcile-items`;
    const body = { items, reason: 'Đã đối chiếu chứng từ 20 cành và xác nhận cùng hai bên.' };
    expect((await post(admin, path, body)).body.code).toBe('SHIPMENT_ITEMS_LOCKED');
    // Trạng thái trước migration: chỉ biết tổng số thực giao, chưa ghi vào sổ lô.
    await ctx.database.query('UPDATE shipments SET items = NULL WHERE id=$1', [trip.id]);
    await ctx.database.query('UPDATE allocations SET "deliveredItems" = NULL WHERE id=$1', [
      part.id,
    ]);
    const close = () =>
      post(admin, `/api/admin/allocations/${part.id}/close-short`, {
        reason: 'Không giao thêm được.',
      });
    expect((await close()).body.code).toBe('DELIVERY_ITEMS_REQUIRED');
    for (const actor of [customer, fc]) expect((await post(actor, path, body)).status).toBe(403);
    expect(
      (await post(admin, path, { ...body, items: [{ refId: b.rfqLineItemId, quantity: 20 }] }))
        .status,
    ).toBe(422);
    expect(
      (await post(admin, path, { ...body, items: [{ refId: a.rfqLineItemId, quantity: 19 }] }))
        .status,
    ).toBe(422);
    const key = randomUUID();
    const result = await ok(post(admin, path, body, key));
    expect(result.items).toEqual(items);
    expect(await ok(post(admin, path, body, key))).toEqual(result);
    expect((await post(admin, path, body)).body.code).toBe('SHIPMENT_ITEMS_LOCKED');
    const read = async () => (await ok(customer.get('/api/orders/' + order.id))).allocations[0];
    expect(await read()).toMatchObject({
      status: 'in_transit',
      deliveredQty: 20,
      deliveredItems: items,
    });
    await ok(close());
    expect(await read()).toMatchObject({ status: 'delivered', shortRefundVnd: 100000 });
    expect((await post(admin, path, body)).body.code).toBe('SHIPMENT_ITEMS_LOCKED');
  });

  it('hai chuyến giao đồng thời từ hai lô cùng sản phẩm ghi đủ số bán đúng một lần', async () => {
    const customer = (await makeBuyer(ctx, 'parallel')).client;
    const prepare = async (name) => {
      const batchId = await lot(name);
      const sale = await orderFor(undefined, true, customer);
      await ok(sale.link(batchId));
      await ok(sale.pack());
      const trip = await ok(sale.plan(100));
      return { batchId, handOver: await prepareDelivery(sale.order, trip, customer) };
    };
    const one = await prepare('Cúc giao buổi sáng');
    const two = await prepare('Cúc giao buổi chiều');
    const sold = async () => (await ok(fc.get('/api/my/products/' + farm.product.id))).totalSold;
    const before = await sold();
    const results = await Promise.all([one.handOver(), two.handOver()]);
    for (const response of results) await ok(response);
    expect(await sold()).toBe(before + 200);
    for (const { batchId } of [one, two])
      expect(await readLot(batchId)).toMatchObject({ reservedQty: 100, deliveredQty: 100 });
  });
});
