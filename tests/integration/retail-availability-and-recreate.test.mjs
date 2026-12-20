import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminClient, boot, checkoutFields, makeArtisan, makeBuyer } from './helpers.mjs';

const KEY = 'sepay-test-key-0123456789abcdef';
const ACCOUNT = '0123456789';

const write = async (client, path, json, key = randomUUID()) =>
  client.post(
    path,
    path === '/api/cart/checkout'
      ? { ...(await checkoutFields(client, json.addressId)), ...json }
      : json,
    { headers: { 'Idempotency-Key': key } },
  );

describe('Bán lẻ: điều kiện giao dịch của nhà vườn và tạo lại yêu cầu thanh toán', () => {
  let ctx, eligibleFarm, blockedFarm;

  beforeAll(async () => {
    ctx = await boot({
      env: {
        SEPAY_WEBHOOK_API_KEY: KEY,
        SEPAY_BANK_CODE: 'VPBank',
        SEPAY_ACCOUNT_NUMBER: ACCOUNT,
        SEPAY_ACCOUNT_NAME: 'CONG TY TEST VBLOOM',
        SEPAY_PAYMENT_PREFIX: 'VBL',
        PAYMENT_SANDBOX: 'true',
      },
    });
    const admin = await adminClient(ctx);
    eligibleFarm = await makeArtisan(ctx, admin, 'vuon-du-dieu-kien');
    blockedFarm = await makeArtisan(ctx, admin, 'vuon-thieu-ngan-hang');
    await ctx.database.query(
      `UPDATE artisan_profiles SET "bankCode"='', "bankAccountNumber"='', "bankAccountHolder"='' WHERE id=$1`,
      [blockedFarm.profileId],
    );
    await ctx.database.query(
      `UPDATE products SET "retailEnabled"=true, "retailPrice"=50000 WHERE id IN ($1, $2)`,
      [eligibleFarm.product.id, blockedFarm.product.id],
    );
    await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty")
       VALUES ($1,$2,'Bó hoa đủ điều kiện','bo',50000,20), ($3,$4,'Bó hoa thiếu ngân hàng','bo',60000,20)`,
      [eligibleFarm.product.id, randomUUID(), blockedFarm.product.id, randomUUID()],
    );
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('ẩn vườn chưa đủ điều kiện khỏi lọc mua lẻ, báo cờ ở chi tiết và chặn thêm vào giỏ kèm tên vườn', async () => {
    const buyer = await makeBuyer(ctx, 'khach-chan-gio');
    const retailList = await buyer.client.get('/api/products?channel=retail');
    expect(retailList.status).toBe(200);
    const slugs = retailList.body.items.map((item) => item.slug);
    expect(slugs).toContain(eligibleFarm.product.slug);
    expect(slugs).not.toContain(blockedFarm.product.slug);

    const detail = await buyer.client.get(`/api/products/${blockedFarm.product.slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.canTransact).toBe(false);
    expect(detail.body.retailAvailable).toBe(false);
    expect(detail.body.variants[0].farmCanTransact).toBe(false);

    const add = await buyer.client.put('/api/cart/items', {
      variantId: detail.body.variants[0].id,
      quantity: 1,
    });
    expect(add.status).toBe(409);
    expect(add.body.code).toBe('FARM_NOT_ELIGIBLE');
    expect(add.body.message).toContain(detail.body.artisan.name);
  });

  it('gắn cờ nhóm không đủ điều kiện trong giỏ, loại khỏi tổng tiền và cho phép thanh toán các vườn còn lại', async () => {
    const admin = await adminClient(ctx);
    const laterBlocked = await makeArtisan(ctx, admin, 'vuon-bi-go-ngan-hang');
    await ctx.database.query(
      `UPDATE products SET "retailEnabled"=true, "retailPrice"=70000 WHERE id=$1`,
      [laterBlocked.product.id],
    );
    const [laterVariant] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty")
       VALUES ($1,$2,'Bó cúc','bo',70000,10) RETURNING id`,
      [laterBlocked.product.id, randomUUID()],
    );
    const [eligibleVariant] = await ctx.database.query(
      `SELECT id FROM product_variants WHERE "productId"=$1 LIMIT 1`,
      [eligibleFarm.product.id],
    );
    const buyer = await makeBuyer(ctx, 'khach-gio-hon-hop');
    const [address] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Nhà','Nguyễn Văn A','0988888888','12 Tây Tựu','Tây Tựu','Bắc Từ Liêm') RETURNING id`,
      [buyer.id],
    );

    // Thêm cả hai vườn khi đều đủ điều kiện.
    expect(
      (await buyer.client.put('/api/cart/items', { variantId: laterVariant.id, quantity: 1 }))
        .status,
    ).toBe(200);
    expect(
      (await buyer.client.put('/api/cart/items', { variantId: eligibleVariant.id, quantity: 1 }))
        .status,
    ).toBe(200);

    // Sau đó gỡ thông tin ngân hàng của `laterBlocked`.
    await ctx.database.query(
      `UPDATE artisan_profiles SET "bankCode"='', "bankAccountNumber"='', "bankAccountHolder"='' WHERE id=$1`,
      [laterBlocked.profileId],
    );

    const cart = await buyer.client.get('/api/cart');
    expect(cart.status).toBe(200);
    const badGroup = cart.body.groups.find((g) => g.artisanId === laterBlocked.profileId);
    const okGroup = cart.body.groups.find((g) => g.artisanId === eligibleFarm.profileId);
    expect(badGroup.canTransact).toBe(false);
    expect(badGroup.unavailableReason).toContain('tài khoản ngân hàng');
    expect(okGroup.canTransact).toBe(true);
    // Tổng tiền chỉ tính vườn đủ điều kiện (50.000 + 30.000 phí giao).
    expect(cart.body.totalVnd).toBe('80000');
    expect(cart.body.payableCount).toBe(1);

    // Thanh toán bỏ qua vườn không đủ điều kiện và tạo đơn cho vườn hợp lệ.
    const checkout = await write(buyer.client, '/api/cart/checkout', {
      addressId: address.id,
      timeSlot: '08:00-11:00',
      paymentMethod: 'sepay',
    });
    expect(checkout.status, JSON.stringify(checkout.body)).toBe(201);
    expect(checkout.body.orders).toHaveLength(1);
    expect(checkout.body.orders[0].artisanId).toBe(eligibleFarm.profileId);
    expect(checkout.body.skippedFarms).toEqual([badGroup.farmName]);

    // Vườn bị bỏ qua vẫn còn trong giỏ; nếu đặt mua tiếp khi chỉ còn vườn đó thì trả 409 kèm tên vườn.
    const retryOnlyBad = await buyer.client.post(
      '/api/cart/checkout',
      {
        addressId: address.id,
        revision: 'any',
        addressSnapshot: 'any',
        timeSlot: '08:00-11:00',
        paymentMethod: 'sepay',
      },
      { headers: { 'Idempotency-Key': randomUUID() } },
    );
    expect(retryOnlyBad.status).toBe(409);
    expect(retryOnlyBad.body.code).toBe('FARM_NOT_ELIGIBLE');
    expect(retryOnlyBad.body.message).toContain(badGroup.farmName);
  });

  it('tạo lại yêu cầu thanh toán khi hết hạn: kiểm tra chủ sở hữu, idempotency và chặn khi đã trả', async () => {
    const buyer = await makeBuyer(ctx, 'khach-tao-lai-sepay');
    const stranger = await makeBuyer(ctx, 'khach-khac-sepay');
    const [eligibleVariant] = await ctx.database.query(
      `SELECT id FROM product_variants WHERE "productId"=$1 LIMIT 1`,
      [eligibleFarm.product.id],
    );
    const [address] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Nhà','Nguyễn Văn B','0988888889','15 Tây Tựu','Tây Tựu','Bắc Từ Liêm') RETURNING id`,
      [buyer.id],
    );
    await buyer.client.put('/api/cart/items', { variantId: eligibleVariant.id, quantity: 1 });
    const checkout = await write(buyer.client, '/api/cart/checkout', {
      addressId: address.id,
      timeSlot: '08:00-11:00',
      paymentMethod: 'sepay',
    });
    expect(checkout.status).toBe(201);
    const oldPayment = checkout.body.payment;

    // Mã còn hạn thì không cho tạo mã mới (tránh khách chuyển vào mã cũ rồi bị chuyển hoàn).
    const tooEarly = await write(buyer.client, `/api/payments/${oldPayment.id}/recreate`, {});
    expect(tooEarly.status).toBe(409);
    expect(tooEarly.body.code).toBe('PAYMENT_STILL_VALID');

    // Đẩy đồng hồ tiến thêm 35 phút để giao dịch cũ hết hạn (30 phút).
    ctx.clock.advance(35 * 60_000);
    const expiredStatus = await buyer.client.get(`/api/payments/${oldPayment.id}/status`);
    expect(expiredStatus.body.status).toBe('expired');

    // Người khác không được tạo lại.
    const denied = await write(stranger.client, `/api/payments/${oldPayment.id}/recreate`, {});
    expect(denied.status).toBe(403);

    // Chủ đơn tạo lại kèm Idempotency-Key.
    const idemKey = randomUUID();
    const recreated = await write(
      buyer.client,
      `/api/payments/${oldPayment.id}/recreate`,
      {},
      idemKey,
    );
    expect(recreated.status, JSON.stringify(recreated.body)).toBe(201);
    expect(recreated.body.id).not.toBe(oldPayment.id);
    expect(recreated.body.paymentRef).not.toBe(oldPayment.paymentRef);
    expect(recreated.body.transfer.content).toBe(recreated.body.paymentRef);
    expect(new Date(recreated.body.expiresAt).getTime()).toBeGreaterThan(Date.now());

    // Gọi lại cùng Idempotency-Key trả cùng kết quả, không tạo thêm giao dịch.
    const replay = await write(
      buyer.client,
      `/api/payments/${oldPayment.id}/recreate`,
      {},
      idemKey,
    );
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(recreated.body.id);

    // Sau khi thanh toán thành công (mô phỏng), không cho tạo lại nữa.
    const sim = await buyer.client.post(`/api/payments/${recreated.body.id}/simulate`, {});
    expect(sim.status).toBe(200);
    const afterPaid = await write(buyer.client, `/api/payments/${recreated.body.id}/recreate`, {});
    expect(afterPaid.status).toBe(409);
    expect(afterPaid.body.code).toBe('PAYMENT_ALREADY_SETTLED');
  });
});
