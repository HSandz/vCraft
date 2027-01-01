import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PaymentsService } from '../../apps/api/dist/modules/payments/payments.service.js';
import {
  adminClient,
  boot,
  Client,
  draftBody,
  placeBid,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  openRequest,
  checkoutFields,
} from './helpers.mjs';

const write = async (client, path, json, key = randomUUID()) =>
  client.post(
    path,
    path === '/api/cart/checkout'
      ? { ...(await checkoutFields(client, json.addressId)), ...json }
      : json,
    { headers: { 'Idempotency-Key': key } },
  );

describe('Phase 3 — Hộp thư thương mại', () => {
  let ctx, buyer, farm, other;
  beforeAll(async () => {
    ctx = await boot();
    const admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'buyer-phase3');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn nhắn tin Tây Tựu' });
    other = await makeArtisan(ctx, admin, { name: 'Vườn thử phân quyền' });
  });
  afterAll(async () => ctx?.close());

  it('cách ly hội thoại theo từng nhà vườn và gửi cập nhật SSE trong 2 giây', async () => {
    const rfq = await openRequest(ctx, buyer, farm.product.categoryId);
    const context = { contextType: 'rfq_thread', contextId: rfq.id };
    const open = await write(buyer.client, '/api/inbox', { ...context, artisanId: farm.profileId });
    expect(open.status).toBe(201);
    const otherThread = await write(buyer.client, '/api/inbox', {
      ...context,
      artisanId: other.profileId,
    });
    expect(otherThread.status).toBe(201);
    expect(otherThread.body.id).not.toBe(open.body.id);
    const path = '/api/inbox/' + open.body.id;
    expect((await other.client.get(path)).status).toBe(404);
    expect(
      (await write(other.client, path + '/messages', { body: 'Không có quyền gửi' })).status,
    ).toBe(404);

    const stream = await fetch(ctx.url + '/api/inbox/stream', {
      headers: { Cookie: farm.client.cookie },
      signal: AbortSignal.timeout(5000),
    });
    expect(stream.status).toBe(200);
    expect(stream.headers.get('x-accel-buffering')).toBe('no');
    const reader = stream.body.getReader();
    const decoder = new TextDecoder();
    let data = '';
    async function receive(term) {
      while (!data.includes(term)) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error('Hộp thư đóng kết nối trước khi nhận sự kiện.');
        data += decoder.decode(chunk.value, { stream: true });
      }
    }
    try {
      await receive('"conversationId":null');
      const start = performance.now();
      const key = randomUUID();
      const payload = {
        body: 'Cho tôi xem quy cách cúc Tây Tựu.',
        card: { type: 'product', id: farm.product.id },
      };
      const message = await write(buyer.client, path + '/messages', payload, key);
      expect(message.status).toBe(201);
      await receive(`"conversationId":"${open.body.id}","unread":1`);
      expect(performance.now() - start).toBeLessThan(2000);
      expect((await write(buyer.client, path + '/messages', payload, key)).body.id).toBe(
        message.body.id,
      );

      const upload = await buyer.client.request('POST', '/api/media', {
        form: formWith({ ownerType: 'message-image', ownerId: message.body.id }, [
          await jpeg('hoa-cuc.jpg', { width: 400, height: 300 }),
        ]),
      });
      expect(upload.status).toBe(201);
      const photo = upload.body.saved[0].thumb;
      expect((await new Client(ctx.url).get(photo)).status).toBe(404);
      expect((await other.client.get(photo)).status).toBe(404);
      expect((await farm.client.get(photo)).status).toBe(200);
      const change = path + '/messages/' + message.body.id;
      const revised = await write(buyer.client, change + '/edit', {
        version: 1,
        body: 'Cho tôi xem 20 bó cúc.',
      });
      expect(revised.body.version).toBe(2);
      ctx.clock.set(new Date(ctx.clock.now().getTime() + 301000));
      expect(
        await write(buyer.client, change + '/edit', {
          version: 2,
          body: 'Nội dung đã hết hạn sửa.',
        }),
      ).toMatchObject({
        status: 409,
        body: { code: 'MESSAGE_EDIT_EXPIRED' },
      });
      expect((await write(buyer.client, change + '/recall', { version: 2 })).status).toBe(201);
      const detail = await farm.client.get(path);
      expect(detail.body.messages).toMatchObject([
        { body: 'Tin nhắn đã thu hồi', cardJson: null, images: [] },
      ]);
      expect((await farm.client.get(photo)).status).toBe(404);
    } finally {
      await reader.cancel();
    }
  });
});

describe('Phase 3 — Chào giá nhiều dòng và đơn bán lẻ', () => {
  let ctx, admin, buyer, farm, other;

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'quan-tri-gio-hang');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn cúc thử đặt sỉ' });
    other = await makeArtisan(ctx, admin, { name: 'Vườn hồng thử hộp mẫu' });
  });
  afterAll(async () => ctx?.close());

  it('SC-05: gửi hai dòng riêng tư, sửa giá và tự chia cho hai nhà vườn', async () => {
    const categoryId = farm.product.categoryId;
    const draft = await write(
      buyer.client,
      '/api/quotation-requests',
      draftBody(ctx, categoryId, {
        lineItems: [
          { categoryId, title: 'Cúc cắt cành', quantity: 3000, unit: 'canh' },
          { categoryId, title: 'Cây giống hoa hồng', quantity: 200, unit: 'cay' },
        ],
        deliveryTimeSlot: '08:00-11:00',
        receiveMethod: 'farm_delivery',
        deliveryAddress: 'Tây Tựu, Hà Nội',
      }),
    );
    expect(draft.status, JSON.stringify(draft.body)).toBe(201);
    const id = draft.body.id;
    const [stems, seedlings] = draft.body.lineItems;
    expect([stems.unit, seedlings.unit]).toEqual(['canh', 'cay']);
    const photo = await buyer.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'quotation-request', ownerId: id }, [
        await jpeg('mau-hoa.jpg', { width: 400, height: 300 }),
        await jpeg('mau-cay.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(photo.status).toBe(201);
    expect((await new Client(ctx.url).get(photo.body.saved[0].large)).status).toBe(404);
    expect((await write(buyer.client, `/api/quotation-requests/${id}/send`)).status).toBe(200);
    await ctx.database.query(
      'UPDATE batches SET "expectedQty"=3000,"expectedUnit"=$2 WHERE id=$1',
      [farm.batch.id, 'canh'],
    );
    const bid1 = await placeBid(ctx, farm, id, {
      lineItems: [
        { rfqLineItemId: stems.id, maxQuantity: 2000, unitPrice: 3200, batchId: farm.batch.id },
      ],
    });
    const bid2 = await placeBid(ctx, other, id, {
      lineItems: [
        { rfqLineItemId: stems.id, maxQuantity: 1000, unitPrice: 3400 },
        { rfqLineItemId: seedlings.id, maxQuantity: 200, unitPrice: 10000 },
      ],
    });
    expect(bid1.status, JSON.stringify(bid1.body)).toBe(200);
    expect(bid2.status, JSON.stringify(bid2.body)).toBe(200);
    expect(bid2.body.bids).toBeUndefined();
    const first = bid1.body.myBid;
    const second = bid2.body.myBid;
    const proposal = await write(
      buyer.client,
      `/api/quotation-requests/${id}/bids/${first.id}/revision`,
      {
        bidVersion: first.version,
        targetDeliverableOn: first.deliverableOn,
        prices: [{ rfqLineItemId: stems.id, targetUnitPrice: 3100 }],
      },
    );
    expect(proposal.status).toBe(201);
    // Đề nghị đọc qua repository: ngày giao là chuỗi YYYY-MM-DD, giá mục tiêu là chuỗi bigint.
    expect(proposal.body).toMatchObject({
      bidId: first.id,
      status: 'pending',
      targetDeliverableOn: first.deliverableOn,
      prices: [{ rfqLineItemId: stems.id, targetUnitPrice: '3100' }],
    });
    const revision = await write(
      farm.client,
      `/api/my/invitations/${id}/bids/${first.id}/revision/respond`,
      {
        action: 'accept',
        bidVersion: first.version,
      },
    );
    expect(revision.body.bidVersion).toBe(first.version + 1);
    const revised = (await buyer.client.get(`/api/quotation-requests/${id}`)).body.bids.find(
      (entry) => entry.id === first.id,
    );
    expect(revised.lineItems.find((line) => line.rfqLineItemId === stems.id).unitPrice).toBe(
      '3100',
    );
    expect(revised.revision).toMatchObject({
      status: 'accepted',
      prices: [{ rfqLineItemId: stems.id, targetUnitPrice: '3100' }],
    });

    const split = {
      allocations: [
        {
          bidId: first.id,
          bidVersion: revision.body.bidVersion,
          rfqLineItemId: stems.id,
          quantity: 2000,
        },
        { bidId: second.id, bidVersion: second.version, rfqLineItemId: stems.id, quantity: 1000 },
        {
          bidId: second.id,
          bidVersion: second.version,
          rfqLineItemId: seedlings.id,
          quantity: 200,
        },
      ],
    };
    const endpoint = `/api/quotation-requests/${id}/accept-split`;
    expect(
      (await write(buyer.client, endpoint, { allocations: split.allocations.slice(0, 2) })).status,
    ).toBe(422);
    expect(
      (
        await write(buyer.client, endpoint, {
          allocations: [...split.allocations, split.allocations[0]],
        })
      ).status,
    ).toBe(422);
    await ctx.database.query('UPDATE batches SET "expectedUnit"=$2 WHERE id=$1', [
      farm.batch.id,
      'bo',
    ]);
    expect((await write(buyer.client, endpoint, split)).body.code).toBe('CONTRACT_BATCH_MISMATCH');
    await ctx.database.query('UPDATE batches SET "expectedUnit"=$2 WHERE id=$1', [
      farm.batch.id,
      'canh',
    ]);
    await ctx.database.query('UPDATE artisan_profiles SET "bankCode"=NULL WHERE id=$1', [
      farm.profileId,
    ]);
    expect((await write(buyer.client, endpoint, split)).body.code).toBe('FARM_NOT_ELIGIBLE');
    await ctx.database.query('UPDATE artisan_profiles SET "bankCode"=$2 WHERE id=$1', [
      farm.profileId,
      'ACB',
    ]);
    const key = randomUUID();
    const [placed, repeat] = await Promise.all([
      write(buyer.client, endpoint, split, key),
      write(buyer.client, endpoint, split, key),
    ]);
    expect(placed.status, JSON.stringify(placed.body)).toBe(200);
    expect(repeat.body.id).toBe(placed.body.id);
    expect(placed.body.status).toBe('awaiting_deposit');
    expect(placed.body.totalValue).toBe(11600000);
    expect(placed.body.allocations).toHaveLength(2);
    expect(
      placed.body.allocations.find((item) => item.artisanId === other.profileId).contractSnapshot
        .lines,
    ).toHaveLength(2);
    const part = placed.body.allocations.find((p) => p.artisanId === farm.profileId);
    for (const items of [
      [],
      [{ batchId: farm.batch.id, allocatedQty: 1 }],
      [{ batchId: other.batch.id, allocatedQty: 2000 }],
    ]) {
      const changed = await farm.client.put('/api/allocations/' + part.id + '/batches', { items });
      expect(changed.body.code, JSON.stringify(changed.body)).toBe('CONTRACT_BATCH_MISMATCH');
    }
    expect(
      (
        await ctx.database.query('SELECT "reservedQty" FROM batches WHERE id=$1', [farm.batch.id])
      )[0].reservedQty,
    ).toBe(2000);
    const payments = await buyer.client.get(`/api/orders/${placed.body.id}/payments`);
    expect(payments.body.documents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'pro_forma', amountVnd: '11600000' }),
      ]),
    );
  });

  it('điều phối nhiều dòng từ phương án đến đơn hàng với đúng giá đã gửi', async () => {
    const categoryId = farm.product.categoryId;
    const draft = await write(
      buyer.client,
      '/api/quotation-requests',
      draftBody(ctx, categoryId, {
        lineItems: [
          { categoryId, title: 'Cúc theo cành', quantity: 20, unit: 'canh' },
          { categoryId, title: 'Cúc trồng chậu', quantity: 5, unit: 'chau' },
        ],
      }),
    );
    expect(draft.status).toBe(201);
    const id = draft.body.id;
    const [stems, pots] = draft.body.lineItems;
    expect((await write(buyer.client, `/api/quotation-requests/${id}/send`)).status).toBe(200);
    const offered = await placeBid(ctx, farm, id, {
      lineItems: [
        { rfqLineItemId: stems.id, maxQuantity: 20, unitPrice: 3000 },
        { rfqLineItemId: pots.id, maxQuantity: 4, unitPrice: 20000 },
      ],
    });
    expect(offered.status).toBe(200);
    expect(
      (await buyer.client.post(`/api/quotation-requests/${id}/request-coordination`)).status,
    ).toBe(200);
    const suggestion = await admin.get(`/api/admin/quotation-requests/${id}/plan-suggestion`);
    expect(suggestion.body.shortfall).toBe(1);
    const plan = await admin.post(`/api/admin/quotation-requests/${id}/plans`, {
      lines: suggestion.body.lines,
      note: 'Nhà vườn còn thiếu một chậu hoa.',
    });
    expect(plan.status, JSON.stringify(plan.body)).toBe(201);
    expect(plan.body.partial).toBe(true);
    const sent = await write(admin, `/api/admin/plans/${plan.body.id}/send`, {
      version: plan.body.version,
    });
    expect(sent.status).toBe(200);
    const path = `/api/quotation-requests/${id}/accept-plan`;
    expect(
      (await write(buyer.client, path, { planId: plan.body.id, planVersion: sent.body.version }))
        .status,
    ).toBe(422);
    const accepted = await write(buyer.client, path, {
      planId: plan.body.id,
      planVersion: sent.body.version,
      confirmPartial: true,
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(accepted.body.totalValue).toBe(140000);
  });

  it('gửi chỉ định nhiều nhà vườn, yêu cầu khóa chống lặp khi tạo bản nháp thương mại', async () => {
    const path = '/api/quotation-requests';
    const dto = draftBody(ctx, farm.product.categoryId, {
      scope: 'targeted',
      targetArtisanSlugs: [farm.slug, other.slug],
    });
    expect((await buyer.client.post(path, dto)).status).toBe(422);
    const key = randomUUID();
    const first = await write(buyer.client, path, dto, key);
    const duplicate = await write(buyer.client, path, dto, key);
    expect(first.status).toBe(201);
    expect(duplicate.body.id).toBe(first.body.id);
    const sent = await write(buyer.client, path + '/' + first.body.id + '/send');
    expect(sent.body.invitedFarms.map((row) => row.id).sort()).toEqual(
      [farm.profileId, other.profileId].sort(),
    );
  });

  async function variant(grower, sample, stock = 5) {
    await ctx.database.query(
      'UPDATE products SET "retailEnabled" = true, "isSampleBox" = $2 WHERE id = $1',
      [grower.product.id, sample],
    );
    const [row] = await ctx.database.query(
      `
      INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty","isSample")
      VALUES ($1,$2,'Hộp hoa thử','canh',100000,$3,$4) RETURNING id`,
      [grower.product.id, randomUUID(), stock, sample],
    );
    return row.id;
  }

  async function address(actor) {
    const [row] = await ctx.database.query(
      `
      INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
      VALUES ($1,'Nhà','Nguyễn Thị Hương','0987654321','32 phố Tây Tựu','Tây Tựu','Hà Nội') RETURNING id`,
      [actor.id],
    );
    return row.id;
  }

  it('giữ lô khi đăng nhập, kiểm giá, địa chỉ, ngân hàng và tồn gộp trước khi tạo đơn', async () => {
    const actor = await makeBuyer(ctx, 'merge-lot');
    const [initial] = await ctx.database.query(
      'WITH changed AS (UPDATE batches SET "expectedQty"=3000,"harvestedQty"=3000,"expectedUnit"=$2 WHERE id=$1 RETURNING "reservedQty") SELECT * FROM changed',
      [farm.batch.id, 'canh'],
    );
    const v = await variant(farm, false, 2);
    const addressId = await address(actor);
    const path = '/api/cart/checkout';
    const args = { addressId, timeSlot: '08:00-11:00', paymentMethod: 'cod' };
    const guest = new Client(ctx.url);
    const item = { variantId: v, quantity: 1 };
    await actor.client.put('/api/cart/items', item);
    await guest.put('/api/cart/items', { ...item, batchId: farm.batch.id });
    await guest.login(actor.email);
    const cart = (await guest.get('/api/cart')).body;
    expect(cart.groups[0].items.map((i) => i.batchId)).toEqual([farm.batch.id, null]);
    const old = await checkoutFields(guest, addressId);
    await ctx.database.query('UPDATE product_variants SET "retailPrice"=120000 WHERE id=$1', [v]);
    expect((await write(guest, path, { ...args, ...old })).body.code).toBe('CHECKOUT_CHANGED');
    expect((await write(guest, path, { ...args, addressSnapshot: 'old' })).body.code).toBe(
      'CHECKOUT_CHANGED',
    );
    await ctx.database.query('UPDATE artisan_profiles SET "bankCode"=NULL WHERE id=$1', [
      farm.profileId,
    ]);
    expect((await write(guest, path, args)).body.code).toBe('FARM_NOT_ELIGIBLE');
    await ctx.database.query('UPDATE artisan_profiles SET "bankCode"=$2 WHERE id=$1', [
      farm.profileId,
      'ACB',
    ]);
    const oversized = await guest.put('/api/cart/items', { ...item, quantity: 2 });
    expect(oversized.body).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      current: { availableQty: 1 },
    });
    // Cả hai dòng hợp lệ lúc thêm. Một người khác mua mất tồn trước khi đặt.
    await ctx.database.query('UPDATE product_variants SET "stockQty"=1 WHERE id=$1', [v]);
    expect((await write(guest, path, args)).body.code).toBe('INSUFFICIENT_STOCK');
    await ctx.database.query('UPDATE product_variants SET "stockQty"=2 WHERE id=$1', [v]);
    expect(
      (await ctx.database.query('SELECT "stockQty" FROM product_variants WHERE id=$1', [v]))[0]
        .stockQty,
    ).toBe(2);
    await guest.put('/api/cart/items', { ...item, quantity: 0 });
    const remaining = (await guest.get('/api/cart')).body.groups[0].items;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].batchId).toBe(farm.batch.id);
    await guest.put('/api/cart/items', item);
    const paid = await write(guest, path, { ...args, paymentMethod: 'vietqr' });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    const detail = (await guest.get('/api/retail-orders/' + paid.body.orders[0].id)).body;
    expect(detail.items.map((i) => i.batchId)).toEqual(
      expect.arrayContaining([null, farm.batch.id]),
    );
    expect(detail.items.find((i) => i.batchId).batchCode).toBeTruthy();
    expect(
      (
        await ctx.database.query('SELECT "reservedQty" FROM batches WHERE id=$1', [farm.batch.id])
      )[0].reservedQty,
    ).toBe(initial.reservedQty + 1);
  });
  it('SC-04: gộp giỏ khách, tách hai đơn, nhận một thanh toán, bàn giao và đổi hộp mẫu thành yêu cầu sỉ', async () => {
    const v1 = await variant(farm, false);
    const v2 = await variant(other, true);
    await ctx.database.query('UPDATE products SET "isSampleBox"=true WHERE id=$1', [
      farm.product.id,
    ]);
    const guest = new Client(ctx.url);
    const add = await guest.put('/api/cart/items', { variantId: v1, quantity: 1 });
    expect(add.status).toBe(200);
    expect(add.body.groups[0].items[0].isSampleBox).toBe(false);
    expect(add.headers.get('set-cookie')).toMatch(/HttpOnly;.*SameSite=Lax/i);
    expect(
      (await guest.put('/api/cart/items', { variantId: v2, quantity: 1 })).body.groups,
    ).toHaveLength(2);
    await guest.login(buyer.email);
    const merged = (await guest.get('/api/cart')).body;
    expect(merged.groups.every((g) => 'farmAvatar' in g)).toBe(true);
    expect(merged.groups).toHaveLength(2);
    // Mỗi dòng giỏ có ảnh đại diện của sản phẩm, hoặc null khi sản phẩm chưa có ảnh.
    const [line] = merged.groups[0].items;
    const detail = (await guest.get('/api/products/' + line.productSlug)).body;
    expect(line.image?.thumb ?? null).toBe(detail.images[0]?.thumb ?? null);
    const order = await write(guest, '/api/cart/checkout', {
      addressId: await address(buyer),
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(order.status, JSON.stringify(order.body)).toBe(201);
    expect(order.body.payment.amountVnd).toBe('260000');
    expect(order.body.orders).toHaveLength(2);
    expect((await guest.get('/api/cart')).body.count).toBe(0);
    const groupPayments = async () =>
      (await guest.get('/api/my/buyer-dashboard')).body.payments.filter((p) =>
        order.body.orders.some((o) => o.id === p.id),
      );
    expect(await groupPayments()).toMatchObject([
      { kind: 'retail', count: 2, amountVnd: '260000' },
    ]);
    const paymentPath = '/api/payments/' + order.body.payment.id + '/simulate';
    expect((await guest.post(paymentPath)).status).toBe(200);
    expect((await guest.post(paymentPath)).body.duplicate).toBe(true);
    expect(await groupPayments()).toEqual([]);
    for (const row of order.body.orders) {
      const notices = await ctx.database.query(
        `SELECT id FROM notifications WHERE type='retail_order.confirmed' AND link=$1`,
        ['/quan-ly/don-ban-le/' + row.id],
      );
      expect(notices).toHaveLength(1);
      const seller = row.artisanId === farm.profileId ? farm : other;
      const path = '/api/retail-orders/' + row.id;
      const paid = await guest.get(path);
      expect(paid.body.status).toBe('confirmed');
      const prepared = await write(seller.client, path + '/prepare', {
        version: paid.body.version,
      });
      expect(prepared.body.status).toBe('preparing');
      const dispatched = await write(seller.client, path + '/dispatch', {
        version: prepared.body.version,
      });
      expect(dispatched.body.status).toBe('in_transit');
      expect((await guest.get('/api/my/buyer-dashboard')).body.inTransit).toContainEqual(
        expect.objectContaining({ id: row.id, kind: 'retail' }),
      );
      const otp = (await guest.get(path)).body.otp;
      expect(otp).toMatch(/^\d{4}$/);
      expect(dispatched.body.otp).toBeUndefined();
      const upload = await seller.client.request('POST', '/api/media', {
        form: formWith({ ownerType: 'retail-pod', ownerId: row.id }, [
          await jpeg('giao-mau.jpg', { width: 400, height: 300 }),
        ]),
      });
      expect(upload.status).toBe(201);
      expect((await new Client(ctx.url).get(upload.body.saved[0].thumb)).status).toBe(404);
      const delivered = await write(seller.client, path + '/deliver', {
        otp,
        version: dispatched.body.version,
        recipientName: 'Nguyễn Thị Hương',
      });
      expect(delivered.body.status).toBe('delivered');
      const waiting = (await guest.get('/api/my/buyer-dashboard')).body;
      expect(waiting.counts.action).toBeGreaterThanOrEqual(1);
      expect(waiting.retailDeliveries).toContainEqual(
        expect.objectContaining({ id: row.id, dueAt: expect.any(String) }),
      );
      if (seller === other) {
        const completed = await write(guest, path + '/confirm', {
          version: delivered.body.version,
        });
        expect(completed.body.status).toBe('completed');
        const review = await write(guest, '/api/reviews', {
          retailOrderId: row.id,
          overallRating: 5,
          freshnessRating: 5,
          packagingRating: 5,
          timelinessRating: 5,
        });
        expect(review.body.contextLabel).toBe('Hộp mẫu');
        expect((await guest.get(path + '/sample-rfq')).body).toMatchObject({
          farmSlug: other.slug,
          productId: other.product.id,
          variantId: v2,
          unit: 'canh',
        });
      }
    }
    // Tổng quan chỉ gồm đơn và tiền của chính khách mua.
    const mine = (await guest.get('/api/my/buyer-dashboard')).body;
    expect(mine.recentOrders.map((item) => item.id)).toEqual(
      expect.arrayContaining(order.body.orders.map((item) => item.id)),
    );
    expect(BigInt(mine.spendMonthVnd)).toBeGreaterThanOrEqual(260_000n);
    const stranger = await makeBuyer(ctx, 'tong-quan-nguoi-khac');
    expect((await stranger.client.get('/api/my/buyer-dashboard')).body).toMatchObject({
      recentOrders: [],
      inTransit: [],
      latestWholesale: null,
      counts: { action: 0, inTransit: 0, tours: 0 },
      spendMonthVnd: '0',
    });
    const unpaid = await write(guest, '/api/cart/checkout', {
      addressId: await address(buyer),
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(unpaid.body.code).toBe('CART_EMPTY');
    await guest.put('/api/cart/items', { variantId: v1, quantity: 1 });
    const expires = await write(guest, '/api/cart/checkout', {
      addressId: await address(buyer),
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(expires.status).toBe(201);
    ctx.clock.set(new Date(ctx.clock.now().getTime() + 31 * 60_000));
    await ctx.sweep();
    expect((await guest.get('/api/retail-orders/' + expires.body.orders[0].id)).body.status).toBe(
      'cancelled',
    );
    expect(
      (await ctx.database.query('SELECT "stockQty" FROM product_variants WHERE id = $1', [v1]))[0]
        .stockQty,
    ).toBe(4);
    ctx.clock.set(new Date(ctx.clock.now().getTime() + 24 * 60 * 60_000));
    await ctx.sweep();
    await guest.login(buyer.email);
    const auto = order.body.orders.find((row) => row.artisanId === farm.profileId);
    expect((await guest.get('/api/retail-orders/' + auto.id)).body.status).toBe('completed');
    const entries = await ctx.database.query(
      'SELECT "entryType","amountVnd" FROM escrow_ledger WHERE "retailOrderId" = $1 ORDER BY sequence',
      [auto.id],
    );
    expect(entries).toEqual([
      { entryType: 'hold', amountVnd: '130000' },
      { entryType: 'commission', amountVnd: '6500' },
      { entryType: 'release_farm', amountVnd: '123500' },
    ]);
  });

  it('cổng thanh toán không tạo được phiên: đơn bị hủy, tồn kho và giỏ hàng được trả lại', async () => {
    const item = await variant(farm, false);
    const shopper = await makeBuyer(ctx, 'cong-thanh-toan-loi');
    const { client } = shopper;
    await client.put('/api/cart/items', { variantId: item, quantity: 2 });
    const stock = async () =>
      (await ctx.database.query('SELECT "stockQty" FROM product_variants WHERE id = $1', [item]))[0]
        .stockQty;
    const before = await stock();
    const addressId = await address(shopper);
    const payments = ctx.app.get(PaymentsService);
    const prepare = vi
      .spyOn(payments, 'prepareLocalCheckout')
      .mockResolvedValue({ sandbox: false, pendingRemoteCheckout: true });
    const complete = vi
      .spyOn(payments, 'completeRemoteCheckout')
      .mockRejectedValue(new Error('MoMo không phản hồi'));
    try {
      const failed = await write(client, '/api/cart/checkout', {
        addressId,
        timeSlot: '08:00-11:00',
        paymentMethod: 'momo',
      });
      expect(failed.status).toBeGreaterThanOrEqual(500);
      expect(complete).toHaveBeenCalledTimes(1);
    } finally {
      prepare.mockRestore();
      complete.mockRestore();
    }
    expect(await stock()).toBe(before);
    const cart = (await client.get('/api/cart')).body;
    expect(cart.count).toBeGreaterThan(0);
    expect(cart.groups[0].items[0].quantity).toBe(2);
  });

  it('chỉ đặt sỉ từ dòng mẫu đã chọn trong đơn có nhiều quy cách', async () => {
    const actor = await makeBuyer(ctx, 'two-samples');
    await farm.client.login(farm.email);
    const variants = [
      await variant(farm, false),
      await variant(farm, true),
      await variant(farm, true),
    ];
    for (const variantId of variants)
      await actor.client.put('/api/cart/items', { variantId, quantity: 1 });
    const checkout = await write(actor.client, '/api/cart/checkout', {
      addressId: await address(actor),
      timeSlot: '08:00-11:00',
      paymentMethod: 'cod',
    });
    const path = '/api/retail-orders/' + checkout.body.orders[0].id;
    const initial = await farm.client.get(path);
    const packing = await write(farm.client, path + '/prepare', { version: initial.body.version });
    const dispatch = await write(farm.client, path + '/dispatch', {
      version: packing.body.version,
    });
    await farm.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-pod', ownerId: initial.body.id }, [
        await jpeg('mau.jpg', { width: 400, height: 300 }),
      ]),
    });
    const delivery = await write(farm.client, path + '/deliver', {
      version: dispatch.body.version,
      otp: (await actor.client.get(path)).body.otp,
      recipientName: 'Người nhận',
    });
    const completed = await write(actor.client, path + '/confirm', {
      version: delivery.body.version,
    });
    expect(completed.body.status).toBe('completed');
    expect((await actor.client.get(path + '/sample-rfq')).status).toBe(409);
    for (const line of completed.body.items) {
      const prefill = await actor.client.get(path + '/sample-rfq?line=' + line.id);
      if (line.variantId === variants[0]) expect(prefill.status).toBe(404);
      else expect(prefill.body.variantId).toBe(line.variantId);
    }
  });
  it('SC-10: hai giỏ cạnh tranh một biến thể chỉ còn một sản phẩm', async () => {
    const item = await variant(farm, false, 1);
    const first = await makeBuyer(ctx, 'canh-tranh-a');
    const second = await makeBuyer(ctx, 'canh-tranh-b');
    for (const actor of [first, second])
      expect(
        (await actor.client.put('/api/cart/items', { variantId: item, quantity: 1 })).status,
      ).toBe(200);
    const attempts = await Promise.all(
      [first, second].map(async (actor) =>
        write(actor.client, '/api/cart/checkout', {
          addressId: await address(actor),
          timeSlot: '08:00-11:00',
          paymentMethod: 'cod',
        }),
      ),
    );
    expect(attempts.map((attempt) => attempt.status).sort()).toEqual([201, 409]);
    expect(attempts.find((attempt) => attempt.status === 409).body.code).toBe('INSUFFICIENT_STOCK');
    expect(attempts.find((attempt) => attempt.status === 201).body.orders[0].status).toBe(
      'confirmed',
    );
  });
  it('đóng băng ký quỹ đơn lẻ khi gửi ảnh khiếu nại và hoàn tiền khi nhà vườn chấp nhận', async () => {
    const actor = await makeBuyer(ctx, 'khieu-nai-ban-le');
    await farm.client.login(farm.email);
    const item = await variant(farm, false);
    await actor.client.put('/api/cart/items', { variantId: item, quantity: 1 });
    const checkout = await write(actor.client, '/api/cart/checkout', {
      addressId: await address(actor),
      timeSlot: '08:00-11:00',
      paymentMethod: 'cod',
    });
    expect(checkout.status).toBe(201);
    const order = checkout.body.orders[0];
    const path = '/api/retail-orders/' + order.id;
    const initial = await farm.client.get(path);
    const packing = await write(farm.client, path + '/prepare', { version: initial.body.version });
    const dispatch = await write(farm.client, path + '/dispatch', {
      version: packing.body.version,
    });
    const previous = (await actor.client.get(path)).body.otp;
    const verify = (otp, version) =>
      write(farm.client, path + '/deliver', { otp, version, recipientName: 'Khách nhận' });
    for (let i = 0; i < 5; i++)
      expect(
        (await verify(previous === '0000' ? '1111' : '0000', dispatch.body.version)).status,
      ).toBe(422);
    expect((await verify(previous, dispatch.body.version)).body.code).toBe('OTP_LOCKED');
    const reissue = path + '/reissue';
    const version = { version: dispatch.body.version };
    expect((await write(farm.client, reissue, version)).status).toBe(403);
    expect((await write(actor.client, reissue, version)).status).toBe(200);
    expect((await write(actor.client, reissue, version)).status).toBe(409);
    const refreshed = (await actor.client.get(path)).body;
    const otp = refreshed.otp;
    expect(otp).not.toBe(previous);
    expect((await verify(previous, refreshed.version)).status).toBe(422);
    const photo = await jpeg('doi-chung-giao.jpg', { width: 400, height: 300 });
    await farm.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-pod', ownerId: order.id }, [photo]),
    });
    const delivery = await write(farm.client, path + '/deliver', {
      version: refreshed.version,
      otp,
      recipientName: 'Khách nhận',
    });
    expect(delivery.body.status).toBe('delivered');
    const draft = await write(actor.client, path + '/disputes', {
      reason: 'short_quantity',
      requestedRemedy: 'full_refund',
      description: 'Kiện hoa nhận được thiếu một bó hoa.',
    });
    expect(draft.status).toBe(201);
    const claim = '/api/retail-disputes/' + draft.body.id;
    expect((await farm.client.get(path)).body.disputeId).toBeNull();
    expect((await actor.client.get(path)).body.disputeId).toBe(draft.body.id);
    expect(await write(actor.client, claim + '/submit', { version: 1 })).toMatchObject({
      status: 422,
    });
    const uploaded = await actor.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-dispute-buyer', ownerId: draft.body.id }, [photo]),
    });
    expect(uploaded.status).toBe(201);
    expect((await new Client(ctx.url).get(uploaded.body.saved[0].large)).status).toBe(404);
    const submitted = await write(actor.client, claim + '/submit', { version: 1 });
    expect(submitted.body.status).toBe('awaiting_vendor_response');
    expect((await farm.client.get(path)).body.disputeId).toBe(draft.body.id);
    expect((await actor.client.get(path)).body.status).toBe('disputed');
    expect(
      (await write(actor.client, path + '/confirm', { version: delivery.body.version })).status,
    ).toBe(409);
    const accepted = await write(farm.client, claim + '/respond', {
      version: submitted.body.version,
      action: 'accept',
      response: 'Đồng ý hoàn toàn bộ tiền đơn hàng.',
    });
    expect(accepted.body.status).toBe('closed');
    expect((await actor.client.get(path)).body.status).toBe('refunded');
    expect(
      await ctx.database.query(
        'SELECT "entryType" FROM escrow_ledger WHERE "retailOrderId" = $1 ORDER BY sequence',
        [order.id],
      ),
    ).toEqual(
      // Đơn thu hộ: chỉ giữ ký quỹ lúc quyết toán, rồi trừ lại tiền mặt nhà vườn đã thu.
      [
        'freeze',
        'hold',
        'unfreeze',
        'refund_buyer',
        'commission',
        'release_farm',
        'adjustment',
      ].map((entryType) => ({ entryType })),
    );
  });
});
