import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { FlowerCategory, Product } from '../../apps/api/dist/modules/catalog/catalog.entities.js';
import { adminClient, boot, makeArtisan, makeBuyer, day, checkoutFields } from './helpers.mjs';

describe('Hẹn giao khi đặt đích danh lô', () => {
  let ctx, farm, variantA, variantB, buyer, other, category;
  const cart = (member = buyer) => member.client.get('/api/cart').then((r) => r.body);
  const change = (quantity, variant = variantA, member = buyer) =>
    member.client.put('/api/cart/items', {
      variantId: variant.id,
      batchId: farm.batch.id,
      quantity,
    });
  const prepare = async (member = buyer) => ({
    ...(await checkoutFields(member.client, member.addressId)),
    deliveryOn: (await cart(member)).deliveryOn,
    addressId: member.addressId,
    paymentMethod: 'cod',
    timeSlot: '08:00-11:00',
  });
  const place = (member, fields) =>
    member.client.post('/api/cart/checkout', fields, {
      headers: { 'Idempotency-Key': randomUUID() },
    });
  async function customer() {
    const member = await makeBuyer(ctx, 'mua-lo');
    const [address] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Nhà','Hương','0987654321','32 phố Tây Tựu','Tây Tựu','Hà Nội') RETURNING id`,
      [member.id],
    );
    return { ...member, addressId: address.id };
  }
  beforeAll(async () => {
    ctx = await boot();
    ctx.clock.set(new Date(day(ctx.clock, 1) + 'T15:59:59+07:00'));
    category = await ctx.database.getRepository(FlowerCategory).save({
      name: 'Hoa hẹn giao',
      slug: 'hen-giao-' + randomUUID(),
      position: 100,
    });
    farm = await makeArtisan(ctx, await adminClient(ctx), {
      name: 'Vườn hẹn giao',
      category: category.slug,
    });
    buyer = await customer();
    other = await customer();
    await ctx.database.query('UPDATE artisan_profiles SET "codEnabled"=true WHERE id=$1', [
      farm.profileId,
    ]);
    await ctx.database
      .getRepository(Product)
      .update(farm.product.id, { retailEnabled: true, seasonMonths: [1, 2] });
    await ctx.database.query(
      `UPDATE batches SET "expectedUnit"='canh', "expectedQty"=3, "expectedHarvestOn"=$2 WHERE id=$1`,
      [farm.batch.id, day(ctx.clock, 1)],
    );
    [variantA, variantB] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty") VALUES ($1,$2,'A','canh',10000,30), ($1,$3,'B','canh',6000,8) RETURNING id`,
      [farm.product.id, randomUUID(), randomUUID()],
    );
  });
  afterAll(async () => ctx?.close());

  it('đếm và lọc cả đơn chưa giao nằm ngoài 500 đơn gần nhất của đúng khách và vườn', async () => {
    const person = await customer();
    await ctx.database.query(
      `WITH groups AS (
         INSERT INTO retail_checkout_groups ("buyerId")
         SELECT $1 FROM generate_series(1, 501) RETURNING id
       ), numbered AS (SELECT id, row_number() OVER () AS n FROM groups)
       INSERT INTO retail_orders ("checkoutGroupId","buyerId","artisanId",status,"paymentMethod",
         "deliveryAddressSnapshot","timeSlot","subtotalVnd","shippingFeeVnd","totalVnd","createdAt")
       SELECT id,$1,$2, CASE WHEN n=1 THEN 'in_transit' ELSE 'cancelled' END, 'cod',
         '{}'::jsonb,'08:00-11:00',10000,0,10000, $3::timestamptz + n * interval '1 minute'
       FROM numbered`,
      [person.id, farm.profileId, ctx.clock.now()],
    );
    for (const [client, path] of [
      [person.client, '/api/retail-orders'],
      [farm.client, '/api/my/retail-orders'],
    ]) {
      const active = await client.get(path + '?group=processing');
      expect(active.status).toBe(200);
      expect(active.body).toMatchObject({
        total: 1,
        counts: { all: 501, processing: 1, closed: 500 },
        items: [{ status: 'in_transit' }],
      });
      const first = await client.get(path);
      expect(first.body.items).toHaveLength(20);
      expect(first.body.items.every((item) => item.status === 'cancelled')).toBe(true);
      const end = await client.get(path + '?page=26');
      expect(end.body.items).toEqual(active.body.items);
      expect((await client.get(path + '?group=unknown')).status).toBe(422);
    }
    expect((await other.client.get('/api/retail-orders')).body.counts.all).toBe(0);
  });

  it('thay quy cách bó yêu cầu duyệt lại giỏ, đơn đã chốt giữ đúng số cành', async () => {
    const person = await customer();
    const [bundle] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"bundleSize","retailPrice","stockQty") VALUES ($1,$2,'Bó tiêu chuẩn','bo',12,15000,50) RETURNING id`,
      [farm.product.id, randomUUID()],
    );
    const added = await person.client.put('/api/cart/items', { variantId: bundle.id, quantity: 2 });
    expect(added.body.groups[0].items[0].bundleSize).toBe(12);
    const old = await prepare(person);
    const resize = (qty) =>
      ctx.database.query('UPDATE product_variants SET "bundleSize"=$2 WHERE id=$1', [
        bundle.id,
        qty,
      ]);
    await resize(10);
    expect((await place(person, old)).body.code).toBe('CHECKOUT_CHANGED');
    const result = await place(person, await prepare(person));
    expect(result.status).toBe(201);
    await resize(8);
    const report = (await farm.client.get('/api/my/analytics?period=12m')).body;
    expect(report.channels.retail.gmvVnd).toBe('0');
    expect(report.topProducts).toContainEqual(
      expect.objectContaining({ unit: 'bo', unitsSold: 2, revenueVnd: '30000' }),
    );
    const detail = await person.client.get('/api/retail-orders/' + result.body.orders[0].id);
    expect(detail.body.items[0]).toMatchObject({
      unitSnapshot: 'bo',
      bundleSizeSnapshot: 10,
      quantity: 2,
    });
  });

  it('thống kê dùng số thực thu cả khi bằng 0, bỏ lô hết hạn nhận', async () => {
    const set = async (qty, sale = null) => {
      await ctx.database.query(
        'UPDATE batches SET "expectedQty"=20, "harvestedQty"=$2,"saleEndsOn"=$3 WHERE id=$1',
        [farm.batch.id, qty, sale],
      );
      const stats = await farm.client.get('/api/my/analytics?period=7d');
      return stats.body.lowStockBatches.find((l) => l.id === farm.batch.id);
    };
    expect(await set(null)).toMatchObject({ capacityQty: 20, availableQty: 20, actual: false });
    expect(await set(0)).toMatchObject({ capacityQty: 0, availableQty: 0, actual: true });
    expect(await set(12)).toMatchObject({ capacityQty: 12, availableQty: 12, actual: true });
    expect(await set(0, day(ctx.clock, -1))).toBeUndefined();
    await ctx.database.query(
      'UPDATE batches SET "expectedQty"=3,"harvestedQty"=NULL,"saleEndsOn"=NULL WHERE id=$1',
      [farm.batch.id],
    );
  });

  it('chưa có ngày thu và chưa xác nhận sản lượng thì chưa thể mua đích danh lô', async () => {
    const season = async () =>
      (await buyer.client.get('/api/home')).body.seasonCalendar.find(
        (item) => item.slug === category.slug,
      );
    expect(await season()).toMatchObject({ months: [1, 2], openLotMonths: [1, 2] });
    await ctx.database.query('UPDATE batches SET "expectedHarvestOn"=NULL WHERE id=$1', [
      farm.batch.id,
    ]);
    try {
      expect(await season()).toMatchObject({ months: [1, 2], openLotMonths: [] });
      const missing = await change(1);
      expect(missing.status).toBe(409);
      expect(missing.body).toMatchObject({
        code: 'BATCH_NOT_READY',
        message: expect.stringContaining('chưa xác nhận ngày thu hoạch'),
      });
      expect((await cart()).count).toBe(0);
    } finally {
      await ctx.database.query('UPDATE batches SET "expectedHarvestOn"=$2 WHERE id=$1', [
        farm.batch.id,
        day(ctx.clock, 1),
      ]);
    }
  });

  it('giao đúng ngày thu, sức chứa của hai quy cách dùng chung lô, qua giờ chốt cần duyệt lại', async () => {
    expect((await change(2)).status).toBe(200);
    expect((await change(2, variantB)).body.code).toBe('INSUFFICIENT_STOCK');
    const res = await change(1, variantB);
    expect(res.body.groups[0].items.map((i) => i.maxQuantity).sort()).toEqual([1, 2]);
    expect(res.body).toMatchObject({
      needsReview: false,
      afterCutoff: false,
      deliveryOn: day(ctx.clock, 1),
    });
    const fields = await prepare();
    ctx.clock.set(new Date(day(ctx.clock) + 'T16:00:00+07:00'));
    expect((await place(buyer, fields)).body.code).toBe('DELIVERY_DATE_CHANGED');
    expect(await cart()).toMatchObject({
      afterCutoff: true,
      deliveryOn: day(ctx.clock, 2),
      count: 2,
    });
    expect((await change(0, variantB)).status).toBe(200);
  });

  it('hoãn thu chặn cả dòng đã có trong giỏ, số thực thu bằng 0 khác chưa biết, thu sớm cho đặt lại', async () => {
    const later = day(ctx.clock, 28);
    const fields = await prepare();
    await ctx.database.query('UPDATE batches SET "expectedHarvestOn"=$2 WHERE id=$1', [
      farm.batch.id,
      later,
    ]);
    expect((await change(1)).body.code).toBe('BATCH_NOT_READY');
    expect((await place(buyer, fields)).body.code).toBe('BATCH_NOT_READY');
    expect((await cart()).needsReview).toBe(true);
    await ctx.database.query('UPDATE batches SET "harvestedQty"=0 WHERE id=$1', [farm.batch.id]);
    expect((await cart()).groups[0].items[0]).toMatchObject({
      maxQuantity: 0,
      available: false,
      availabilityReason: 'Lô này không còn sản lượng để giao. Vui lòng chọn lô khác.',
    });
    expect((await change(1)).body.code).toBe('INSUFFICIENT_STOCK');
    await ctx.database.query('UPDATE batches SET "harvestedQty"=1 WHERE id=$1', [farm.batch.id]);
    expect((await change(1)).body.needsReview).toBe(false);
    expect((await change(1, variantB, other)).status).toBe(200);
  });

  it('hai khách cùng chốt cành cuối, lô hết hạn và lô đóng vẫn đọc QR, giữ đơn trước khi đóng', async () => {
    const a = await prepare(),
      b = await prepare(other);
    const responses = await Promise.all([place(buyer, a), place(other, b)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const win = responses.find((r) => r.status === 201).body.orders[0];
    const loser = responses[0].status === 409 ? buyer : other;
    expect((await cart(loser)).needsReview).toBe(true);
    const trace = () => buyer.client.get('/api/trace/' + farm.batch.code).then((r) => r.body);
    expect((await trace()).availableQty).toBe(0);
    await ctx.database.query('UPDATE batches SET "harvestedQty"=2,"saleEndsOn"=$2 WHERE id=$1', [
      farm.batch.id,
      day(ctx.clock, -1),
    ]);
    expect(await trace()).toMatchObject({ availableQty: 1, acceptsNewOrders: false });
    expect((await change(1)).body.code).toBe('BATCH_NOT_FOR_SALE');
    await ctx.database.query('UPDATE batches SET "saleEndsOn"=$2 WHERE id=$1', [
      farm.batch.id,
      day(ctx.clock),
    ]);
    expect((await trace()).acceptsNewOrders).toBe(true);
    expect((await farm.client.post('/api/my/batches/' + farm.batch.id + '/close')).status).toBe(
      200,
    );
    expect(await trace()).toMatchObject({ status: 'closed', acceptsNewOrders: false });
    expect((await change(1)).body.code).toBe('BATCH_NOT_FOR_SALE');
    const path = '/api/retail-orders/' + win.id;
    const detail = await farm.client.get(path);
    expect(
      (
        await farm.client.post(
          path + '/prepare',
          { version: detail.body.version },
          { headers: { 'Idempotency-Key': randomUUID() } },
        )
      ).status,
    ).toBe(200);
  });
});
