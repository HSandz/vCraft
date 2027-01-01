import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import {
  adminClient,
  boot,
  Client,
  day,
  isolatedTestDatabase,
  makeArtisan,
  makeBuyer,
  makeHistoricalOrder,
  PASSWORD,
} from './helpers.mjs';

/**
 * Kỳ trước và chuỗi ngày theo kênh của GET /api/admin/analytics. CSDL riêng nên so được số tuyệt đối;
 * bút toán được chèn đúng từng mốc biên (sổ ký quỹ chỉ cấm sửa/xóa).
 */
describe('Thống kê BQL: kỳ trước và doanh thu theo ngày, theo kênh', () => {
  // Kỳ 7 ngày tính tại 12:00 ngày 15/03/2031 giờ Việt Nam: 09/03 00:00 đến hết 15/03.
  const NOW = new Date('2031-03-15T05:00:00.000Z');
  const FROM = new Date('2031-03-08T17:00:00.000Z');
  const TO = new Date('2031-03-15T16:59:59.999Z');
  const PREVIOUS_FROM = new Date('2031-03-01T17:00:00.000Z');
  const ms = (date, amount) => new Date(date.getTime() + amount);
  let isolated, ctx, admin;

  async function staff(role) {
    const email = `${role}-${randomUUID().slice(0, 6)}@test.example`;
    await ctx.database.transaction((manager) =>
      ctx.app.get(AuthService).createAccount(manager, {
        role,
        email,
        fullName: 'Cán bộ thử',
        password: PASSWORD,
        status: 'active',
      }),
    );
    const client = new Client(ctx.url);
    await client.login(email, PASSWORD);
    return client;
  }

  beforeAll(async () => {
    isolated = await isolatedTestDatabase();
    ctx = await boot({ databaseUrl: isolated.url });
    ctx.clock.set(NOW);
    admin = await adminClient(ctx);
    const buyer = await makeBuyer(ctx, 'analytics-window');
    const farm = await makeArtisan(ctx, admin, { name: 'Vườn kiểm tra kỳ thống kê' });

    const { order } = await makeHistoricalOrder(ctx, {
      admin,
      buyer,
      categoryId: farm.product.categoryId,
      bids: [{ artisan: farm, quantity: 1000, unitPrice: 3000 }],
      lines: [{ bid: 0, quantity: 1000 }],
    });
    const [allocation] = await ctx.database.query(
      'SELECT id, "orderId" FROM allocations WHERE "orderId" = $1',
      [order.id],
    );
    await ctx.database.query('UPDATE orders SET "createdAt" = $1 WHERE id = $2', [
      ms(FROM, -1),
      order.id,
    ]);

    const retailIds = [];
    for (const createdAt of [ms(PREVIOUS_FROM, -1), PREVIOUS_FROM, ms(FROM, -1), FROM]) {
      const [group] = await ctx.database.query(
        'INSERT INTO retail_checkout_groups ("buyerId") VALUES ($1) RETURNING id',
        [buyer.id],
      );
      const [row] = await ctx.database.query(
        `INSERT INTO retail_orders ("buyerId","artisanId","checkoutGroupId",status,"paymentMethod",
           "deliveryAddressSnapshot","timeSlot","subtotalVnd","shippingFeeVnd","totalVnd","createdAt")
         VALUES ($1,$2,$3,'completed','cod','{}','08:00-11:00',100000,0,100000,$4) RETURNING id`,
        [buyer.id, farm.profileId, group.id, createdAt],
      );
      retailIds.push(row.id);
    }

    // Vé đặt 2 ngày trước `FROM`, tức trong kỳ trước.
    ctx.clock.set(ms(FROM, -2 * 86_400_000));
    await Promise.all([
      admin.login('quantri-test@vbloom.example', 'Admin12345'),
      buyer.client.login(buyer.email, PASSWORD),
      farm.client.login(farm.email, PASSWORD),
    ]);
    const experience = await farm.client.post('/api/my/tour-experiences', {
      title: 'Tham quan vườn thử',
      type: 'photo_pass',
      description: 'Tham quan và chụp ảnh tại vườn hoa trong buổi sáng.',
      durationMinutes: 60,
      pricePerGuestVnd: '50000',
      freeCancelHours: 24,
    });
    const slot = await farm.client.post(`/api/my/tour-experiences/${experience.body.id}/slots`, {
      visitDate: day(ctx.clock, 3),
      startTime: '09:00',
      endTime: '10:00',
      maxGuests: 4,
    });
    const booked = await buyer.client.post(
      `/api/tour-slots/${slot.body.id}/bookings`,
      { guests: 1, paymentMethod: 'vnpay' },
      { headers: { 'Idempotency-Key': randomUUID() } },
    );
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    const tourId = booked.body.booking.id;
    ctx.clock.set(NOW);
    await admin.login('quantri-test@vbloom.example', 'Admin12345');

    const context = {
      wholesale: [allocation.orderId, allocation.id, null, null],
      retail: [null, null, retailIds[0], null],
      tourism: [null, null, null, tourId],
    };
    for (const [channel, entryType, amount, createdAt] of [
      // Ngoài cả hai kỳ.
      ['wholesale', 'release_farm', 7, ms(PREVIOUS_FROM, -1)],
      // Kỳ trước: đúng hai mốc biên.
      ['retail', 'release_farm', 1000, PREVIOUS_FROM],
      ['tourism', 'commission', 200, ms(FROM, -1)],
      // Kỳ này: hai mốc biên và một ngày giữa kỳ (23:30 UTC đã sang ngày sau theo giờ Việt Nam).
      ['wholesale', 'release_farm', 9_007_199_254_740_993n, FROM],
      ['wholesale', 'commission', 30, new Date('2031-03-10T23:30:00.000Z')],
      ['retail', 'release_farm', 400, new Date('2031-03-11T02:00:00.000Z')],
      ['retail', 'commission', 20, TO],
      ['tourism', 'release_farm', 500, TO],
      // Tiền giữ và hoàn không phải GMV.
      ['tourism', 'hold', 999, FROM],
      ['retail', 'refund_buyer', 999, FROM],
    ]) {
      await ctx.database.query(
        `INSERT INTO escrow_ledger ("orderId","allocationId","retailOrderId","tourBookingId",
           "entryType","amountVnd","balanceAfterVnd","idempotencyKey","createdAt")
         VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8)`,
        [...context[channel], entryType, String(amount), randomUUID(), createdAt],
      );
    }
  }, 120_000);

  afterAll(async () => {
    await ctx?.close();
    await isolated?.close();
  });

  it('kỳ trước liền kề, cùng độ dài; chuỗi ngày đủ ngày và khớp tổng từng kênh', async () => {
    const { status, body } = await admin.get('/api/admin/analytics?period=7d');
    expect(status, JSON.stringify(body)).toBe(200);
    expect([body.from, body.to]).toEqual([FROM.toISOString(), TO.toISOString()]);
    expect(body.previous).toEqual({
      from: PREVIOUS_FROM.toISOString(),
      to: ms(FROM, -1).toISOString(),
      gmvVnd: '1200',
      wholesaleOrders: 1,
      retailOrders: 2,
      tourBookings: 1,
    });
    expect(body.overview).toMatchObject({ wholesaleOrders: 0, retailOrders: 1, tourBookings: 0 });

    const daily = body.finance.dailyByChannel;
    expect(daily.map((row) => row.day)).toEqual(
      ['09', '10', '11', '12', '13', '14', '15'].map((d) => `2031-03-${d}`),
    );
    expect(daily[0]).toEqual({
      day: '2031-03-09',
      wholesaleVnd: '9007199254740993',
      retailVnd: '0',
      tourismVnd: '0',
    });
    expect(daily[2]).toMatchObject({ wholesaleVnd: '30', retailVnd: '400' });
    expect(daily[3]).toMatchObject({ wholesaleVnd: '0', retailVnd: '0', tourismVnd: '0' });
    expect(daily[6]).toMatchObject({ retailVnd: '20', tourismVnd: '500' });
    for (const channel of ['wholesale', 'retail', 'tourism']) {
      const sum = daily.reduce((total, row) => total + BigInt(row[`${channel}Vnd`]), 0n);
      expect(sum.toString()).toBe(body.finance.channels[channel].gmvVnd);
    }
    expect(body.finance.channels.total.gmvVnd).toBe('9007199254741943');
  });

  it('12 tháng và CSV dùng chung biên lịch Việt Nam, kỳ trước đủ năm', async () => {
    const { body } = await admin.get('/api/admin/analytics?period=12m');
    expect(body.from).toBe('2030-03-31T17:00:00.000Z');
    expect(body.to).toBe(TO.toISOString());
    expect(body.previous.from).toBe('2029-03-31T17:00:00.000Z');
    expect(body.previous.to).toBe('2030-03-31T16:59:59.999Z');
    expect(new Set(body.finance.dailyByChannel.map((r) => r.day.slice(0, 7))).size).toBe(12);
    const csv = await fetch(ctx.url + '/api/admin/analytics/export.csv?period=12m', {
      headers: { Cookie: admin.cookie },
    });
    expect(await csv.text()).toContain('2030-04-01,2031-03-15');
  });

  it('kiểm duyệt và điều phối không thấy GMV kỳ trước hay chuỗi tài chính', async () => {
    for (const role of ['moderator', 'coordinator']) {
      const client = await staff(role);
      const { status, body } = await client.get('/api/admin/analytics?period=7d');
      expect(status).toBe(200);
      expect(body.finance).toBeNull();
      expect(body.previous).toMatchObject({
        gmvVnd: null,
        wholesaleOrders: 1,
        retailOrders: 2,
        tourBookings: 1,
      });
    }
    const finance = await staff('finance_admin');
    expect((await finance.get('/api/admin/analytics?period=7d')).body.previous.gmvVnd).toBe('1200');
  });
});
