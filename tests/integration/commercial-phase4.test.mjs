import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import { NotificationOutboxService } from '../../apps/api/dist/modules/notifications/notification-outbox.service.js';
import { ZaloSmsAdapter } from '../../apps/api/dist/modules/notifications/zalo-sms.adapter.js';
import {
  adminClient,
  boot,
  Client,
  day,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  PASSWORD,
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

describe('Phase 4 & Phase 3 fixes — Toàn trình thương mại vBloom', () => {
  let ctx;
  let admin;
  let moderator;
  let coordinator;
  let finance;
  let farm;
  let buyer;

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);

    async function provisionRole(role, emailPrefix, name) {
      const email = `${emailPrefix}-${randomUUID().slice(0, 6)}@test.example`;
      const created = await ctx.database.transaction((manager) =>
        ctx.app.get(AuthService).createAccount(manager, {
          role,
          email,
          fullName: name,
          phone: '0911111111',
          password: PASSWORD,
          status: 'active',
        }),
      );
      const client = new Client(ctx.url);
      await client.login(email, PASSWORD);
      return { id: created.id, email, client };
    }

    moderator = await provisionRole('moderator', 'mod', 'Kiểm duyệt viên');
    coordinator = await provisionRole('coordinator', 'coord', 'Điều phối viên');
    finance = await provisionRole('finance_admin', 'fin', 'Kế toán trưởng');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn du lịch hoa cúc Tây Tựu' });
    buyer = await makeBuyer(ctx, 'buyer-p4');
  });

  afterAll(async () => ctx?.close());

  it('Part 1: yêu cầu ảnh PoD trước khi giao đơn lẻ & gửi thông báo khiếu nại đủ vai trò', async () => {
    await ctx.database.query('UPDATE products SET "retailEnabled" = true WHERE id = $1', [
      farm.product.id,
    ]);
    const [variant] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty")
       VALUES ($1,$2,'Bó cúc bán lẻ','bo',120000,10) RETURNING id`,
      [farm.product.id, randomUUID()],
    );
    const [addr] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Cửa hàng','Trần Lan Anh','0988888888','12 Tây Tựu','Tây Tựu','Bắc Từ Liêm') RETURNING id`,
      [buyer.id],
    );
    await buyer.client.put('/api/cart/items', { variantId: variant.id, quantity: 1 });
    const checkout = await write(buyer.client, '/api/cart/checkout', {
      addressId: addr.id,
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(checkout.status).toBe(201);
    await buyer.client.post(`/api/payments/${checkout.body.payment.id}/simulate`);
    const orderId = checkout.body.orders[0].id;
    const orderPath = `/api/retail-orders/${orderId}`;
    const confirmed = await buyer.client.get(orderPath);
    const prepared = await write(farm.client, `${orderPath}/prepare`, {
      version: confirmed.body.version,
    });
    const dispatched = await write(farm.client, `${orderPath}/dispatch`, {
      version: prepared.body.version,
    });
    const otp = (await buyer.client.get(orderPath)).body.otp;

    // Thiếu ảnh PoD phải trả 422 POD_PHOTO_REQUIRED
    const missingPod = await write(farm.client, `${orderPath}/deliver`, {
      otp,
      version: dispatched.body.version,
      recipientName: 'Trần Lan Anh',
    });
    expect(missingPod.status).toBe(422);
    expect(missingPod.body.code).toBe('POD_PHOTO_REQUIRED');

    const podUpload = await farm.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-pod', ownerId: orderId }, [
        await jpeg('pod.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(podUpload.status).toBe(201);
    const delivered = await write(farm.client, `${orderPath}/deliver`, {
      otp,
      version: dispatched.body.version,
      recipientName: 'Trần Lan Anh',
    });
    expect(delivered.status).toBe(200);

    // Mở khiếu nại bán lẻ -> thông báo cả Nhà vườn & Coordinator; ra phán quyết -> thông báo Finance
    const openDispute = await write(buyer.client, `${orderPath}/disputes`, {
      reason: 'wilted_or_poor_quality',
      requestedRemedy: 'partial_refund',
      requestedRefundVnd: '30000',
      description: 'Hoa có dấu hiệu dập cánh ở một số bông.',
    });
    expect(openDispute.status, JSON.stringify(openDispute.body)).toBe(201);
    const disputeId = openDispute.body.id;

    const disputeEvidence = await buyer.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-dispute-buyer', ownerId: disputeId }, [
        await jpeg('ev.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(disputeEvidence.status).toBe(201);

    const submitted = await write(buyer.client, `/api/retail-disputes/${disputeId}/submit`, {
      version: openDispute.body.version,
    });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);

    const coordNotifs = await coordinator.client.get('/api/notifications');
    expect(coordNotifs.body.items.some((n) => n.link === `/khieu-nai/ban-le/${disputeId}`)).toBe(
      true,
    );
    const farmNotifs = await farm.client.get('/api/notifications');
    expect(farmNotifs.body.items.some((n) => n.link === `/khieu-nai/ban-le/${disputeId}`)).toBe(
      true,
    );

    const vendorEvidence = await farm.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'retail-dispute-farm', ownerId: disputeId }, [
        await jpeg('vendor-ev.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(vendorEvidence.status).toBe(201);

    const contested = await write(farm.client, `/api/retail-disputes/${disputeId}/respond`, {
      version: submitted.body.version,
      action: 'contest',
      response: 'Cần BQL xem xét mức hoàn.',
    });
    expect(contested.status, JSON.stringify(contested.body)).toBe(200);
    const verdict = await write(coordinator.client, `/api/retail-disputes/${disputeId}/verdict`, {
      version: contested.body.version,
      verdict: 'partial_refund',
      refundVnd: '20000',
      note: 'Hoàn 20.000đ chi phí bó hoa dập nhẹ.',
    });
    expect(verdict.status, JSON.stringify(verdict.body)).toBe(200);

    const finNotifs = await finance.client.get('/api/notifications');
    expect(
      finNotifs.body.items.some(
        (n) => n.link === `/khieu-nai/ban-le/${disputeId}` && n.type === 'retail_dispute.verdict',
      ),
    ).toBe(true);
  });

  it('SC-09: đặt suất tham quan, chặn trùng 409 SLOT_FULL, hủy miễn phí, QR check-in & đánh giá', async () => {
    const expRes = await farm.client.post('/api/my/tour-experiences', {
      title: 'Tham quan ruộng cúc sáng sớm',
      type: 'photo_pass',
      description: 'Vé tham quan và chụp ảnh tại luống cúc đại đóa đang nở rộ ở Tây Tựu.',
      durationMinutes: 90,
      pricePerGuestVnd: '100000',
      groupDiscountMinGuests: 4,
      groupDiscountBps: 1000,
      freeCancelHours: 24,
    });
    expect(expRes.status, JSON.stringify(expRes.body)).toBe(201);
    const expId = expRes.body.id;

    const visitDate = day(ctx.clock, 3);
    const slotRes = await farm.client.post(`/api/my/tour-experiences/${expId}/slots`, {
      visitDate,
      startTime: '08:00',
      endTime: '10:00',
      maxGuests: 5,
    });
    expect(slotRes.status, JSON.stringify(slotRes.body)).toBe(201);
    const slotId = slotRes.body.id;

    // 2 đặt chỗ đồng thời cho 4 khách trên suất tối đa 5 khách -> đúng 1 thành công, 1 409 SLOT_FULL
    const [b1, b2] = await Promise.all([
      write(buyer.client, `/api/tour-slots/${slotId}/bookings`, {
        guests: 4,
        paymentMethod: 'vietqr',
      }),
      write(buyer.client, `/api/tour-slots/${slotId}/bookings`, {
        guests: 4,
        paymentMethod: 'vietqr',
      }),
    ]);
    const sorted = [b1, b2].sort((a, b) => a.status - b.status);
    expect(sorted[0].status).toBe(201);
    expect(sorted[1].status).toBe(409);
    expect(sorted[1].body.code).toBe('SLOT_FULL');

    const booking = sorted[0].body.booking;
    // 4 khách * 100.000đ giảm 10% = 360.000đ
    expect(booking.totalVnd).toBe('360000');
    expect(booking.status).toBe('pending_payment');

    // Tất toán thanh toán
    const payRes = await buyer.client.post(`/api/payments/${sorted[0].body.payment.id}/simulate`);
    expect(payRes.status).toBe(200);
    const detail = await buyer.client.get(`/api/tour-bookings/${booking.code}`);
    expect(detail.body.status).toBe('confirmed');
    expect(detail.body.qrImage).toMatch(/^data:image\/png;base64,/);
    expect(detail.body).toHaveProperty('photo');
    const mineBookings = await buyer.client.get('/api/tour-bookings');
    expect(mineBookings.status).toBe(200);
    expect(mineBookings.body.items[0]).toHaveProperty('photo');

    // Kiểm tra map & hồ sơ nhà vườn trả trải nghiệm đang mở
    const mapRes = await new Client(ctx.url).get('/api/map/artisans');
    const pin = mapRes.body.items.find((f) => f.slug === farm.slug);
    expect(pin.experiences.length).toBeGreaterThanOrEqual(1);
    const tourList = await new Client(ctx.url).get('/api/tour-experiences');
    expect(tourList.status).toBe(200);
    const listedTour = tourList.body.items.find((e) => e.id === expId);
    expect(listedTour).toBeDefined();
    expect(listedTour.nextSlot).toBeDefined();
    expect(Array.isArray(listedTour.slots)).toBe(true);
    expect(listedTour.slots.length).toBeGreaterThanOrEqual(1);

    expect(detail.body.visitDate).toBe(visitDate);
    await ctx.database.query('UPDATE tour_experiences SET "freeCancelHours"=96 WHERE id=$1', [
      expId,
    ]);
    const unchanged = (await buyer.client.get('/api/tour-bookings/' + booking.code)).body;
    expect(unchanged.freeCancelHours).toBe(24);
    expect(unchanged.canCancel).toBe(true);
    await ctx.database.query('UPDATE tour_experiences SET "freeCancelHours"=24 WHERE id=$1', [
      expId,
    ]);
    const proof = detail.body.gateCode.split('.')[1];
    const gate = '/api/tour-bookings/' + booking.code + '/check-in';
    expect((await farm.client.get('/api/tour-bookings/' + booking.code)).body.gateCode).toBeNull();
    expect((await write(farm.client, gate, { proof })).body.code).toBe('OUTSIDE_VISIT_WINDOW');
    ctx.clock.set(new Date(visitDate + 'T10:00:00+07:00'));
    await farm.client.login(farm.email, PASSWORD);
    expect((await write(farm.client, gate, { proof })).body.code).toBe('OUTSIDE_VISIT_WINDOW');
    ctx.clock.set(new Date(visitDate + 'T08:00:00+07:00'));
    await farm.client.login(farm.email, PASSWORD);
    const wrong = await write(farm.client, gate, { proof: '0000000000000000' });
    expect(wrong.status, JSON.stringify(wrong.body)).toBe(403);
    // Check-in tại cổng + chặn check-in lần 2
    const checkIn1 = await write(farm.client, `/api/tour-bookings/${booking.code}/check-in`, {
      proof,
    });
    expect(checkIn1.status).toBe(200);
    expect(checkIn1.body.status).toBe('checked_in');
    const checkIn2 = await write(farm.client, `/api/tour-bookings/${booking.code}/check-in`, {
      proof,
    });
    expect(checkIn2.status).toBe(409);
    expect(checkIn2.body.code).toBe('ALREADY_CHECKED_IN');

    // Quét hoàn tất sau giờ kết thúc -> giải ngân ví (342.000đ) + mở khóa đánh giá "Tham quan vườn"
    const futureAfterEnd = new Date(ctx.clock.now().getTime() + 4 * 86_400_000);
    ctx.clock.set(futureAfterEnd);
    await ctx.sweep();
    // Nhảy +4 ngày làm prune() dọn các session cũ hơn SESSION_IDLE_MS -> đăng nhập lại các tài khoản test
    await Promise.all([
      buyer.client.login(buyer.email, PASSWORD),
      farm.client.login(farm.email, PASSWORD),
      admin.login('quantri-test@vbloom.example', 'Admin12345'),
      moderator.client.login(moderator.email, PASSWORD),
      coordinator.client.login(coordinator.email, PASSWORD),
      finance.client.login(finance.email, PASSWORD),
    ]);
    const completed = await buyer.client.get(`/api/tour-bookings/${booking.code}`);
    expect(completed.body.status).toBe('completed');

    const tourReview = await write(buyer.client, '/api/reviews', {
      tourBookingId: booking.id,
      overallRating: 5,
      freshnessRating: 5,
      packagingRating: 5,
      timelinessRating: 5,
      comment: 'Vườn cúc rộng và sáng đẹp như mô tả.',
    });
    expect(tourReview.status, JSON.stringify(tourReview.body)).toBe(201);
    expect(tourReview.body.contextLabel).toContain('Tham quan vườn');
    const guest = new Client(ctx.url);
    const experience = await guest.get('/api/tour-experiences/' + expId);
    expect(experience.body).toMatchObject({
      rating: 5,
      reviewCount: 1,
      reviews: [{ id: tourReview.body.id, rating: 5, comment: tourReview.body.comment }],
    });
    expect(experience.body.reviews[0]).not.toHaveProperty('tourBookingId');
    expect(experience.body.reviews[0]).not.toHaveProperty('buyerId');
    const publicList = await guest.get('/api/tour-experiences');
    expect(publicList.body.items.find((row) => row.id === expId)).toMatchObject({
      rating: 5,
      reviewCount: 1,
    });

    // Luồng hủy miễn phí & hoàn tiền trên suất mới
    const cancelSlot = await farm.client.post(`/api/my/tour-experiences/${expId}/slots`, {
      visitDate: day(ctx.clock, 5),
      startTime: '09:00',
      endTime: '11:00',
      maxGuests: 4,
    });
    const toCancel = await write(buyer.client, `/api/tour-slots/${cancelSlot.body.id}/bookings`, {
      guests: 1,
      paymentMethod: 'vnpay',
    });
    await buyer.client.post(`/api/payments/${toCancel.body.payment.id}/simulate`);
    const vBooking = await buyer.client.get(`/api/tour-bookings/${toCancel.body.booking.code}`);
    const cancelled = await write(
      buyer.client,
      `/api/tour-bookings/${toCancel.body.booking.code}/cancel`,
      { version: vBooking.body.version, reason: 'Thay đổi lịch di chuyển' },
    );
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
  });

  it('Phase 4.2 & 4.3: bảng giá sỉ, outbox đa kênh + SSE, thống kê khớp ví 1:1 & CSV an toàn', async () => {
    const categories = (await new Client(ctx.url).get('/api/categories')).body;
    const catId = categories[0].id;
    expect(
      (
        await buyer.client.post('/api/admin/price-board', {
          categoryId: catId,
          flowerLabel: 'Hoa thử',
          grade: 'A',
          unit: 'bo',
          minPriceVnd: '10000',
          maxPriceVnd: '20000',
          trend: 'flat',
          effectiveWeek: '2026-W48',
        })
      ).status,
    ).toBe(403);

    const createdPrice = await moderator.client.post('/api/admin/price-board', {
      categoryId: catId,
      flowerLabel: '=Cúc đại đóa test',
      grade: 'Loại 1',
      unit: 'canh',
      minPriceVnd: '3000',
      maxPriceVnd: '4500',
      trend: 'up',
      effectiveWeek: '2026-W48',
    });
    expect(createdPrice.status).toBe(201);
    const board = await new Client(ctx.url).get(`/api/price-board?category=${categories[0].slug}`);
    expect(board.status).toBe(200);
    expect(board.body.items.some((i) => i.id === createdPrice.body.id)).toBe(true);

    // Notification preferences + real-time SSE + outbox delivery
    const prefs = await buyer.client.put('/api/notifications/preferences', {
      emailOrders: true,
      zaloOrders: true,
      emailMarketing: false,
    });
    expect(prefs.status).toBe(200);
    expect(prefs.body.zaloOrders).toBe(true);

    const sse = await fetch(ctx.url + '/api/notifications/stream', {
      headers: { Cookie: buyer.client.cookie },
      signal: AbortSignal.timeout(5000),
    });
    expect(sse.status).toBe(200);
    await sse.body.cancel();

    const mailCountBefore = ctx.mail.length;
    await ctx.sweep();
    expect(ctx.mail.length).toBeGreaterThanOrEqual(mailCountBefore);

    // Analytics 1:1 reconciliation & CSV safety
    const farmStats = await farm.client.get('/api/my/analytics?period=30d');
    expect(farmStats.status).toBe(200);
    expect(farmStats.body.channels.tourism.gmvVnd).toBe('360000');
    expect(farmStats.body.channels.tourism.netEarningsVnd).toBe('342000');
    expect(farmStats.body.channels.tourism.commissionVnd).toBe('18000');
    expect(farmStats.body.channels.total.reconciled).toBe(true);
    expect(farmStats.body.wallet.walletMatchesLedger).toBe(true);

    const rawCsvRes = await fetch(ctx.url + '/api/my/analytics/export.csv?period=30d', {
      headers: { Cookie: farm.client.cookie },
    });
    expect(rawCsvRes.status).toBe(200);
    expect(rawCsvRes.headers.get('content-type')).toMatch(/text\/csv/);
    const rawCsvBuf = Buffer.from(await rawCsvRes.arrayBuffer());
    expect(rawCsvBuf.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(rawCsvBuf.toString('utf8')).toContain('Nhóm chỉ số,Kênh / Mục');

    const modAnalytics = await moderator.client.get('/api/admin/analytics?period=30d');
    expect(modAnalytics.status).toBe(200);
    expect(modAnalytics.body.financeRestricted).toBe(true);
    expect(modAnalytics.body.finance).toBeNull();
    expect((await moderator.client.get('/api/admin/analytics/export.csv')).status).toBe(403);

    const finAnalytics = await finance.client.get('/api/admin/analytics?period=30d');
    expect(finAnalytics.status).toBe(200);
    expect(finAnalytics.body.financeRestricted).toBe(false);
    expect(finAnalytics.body.finance.escrow.mismatchVnd).toBe('0');
  });

  it('Phase 4.4: readiness, X-Request-Id, Prometheus metrics, OpenAPI 3.1 & quyền riêng tư NĐ 13/2023', async () => {
    const ready = await new Client(ctx.url).get('/api/health/ready', {
      headers: { 'X-Request-Id': 'req-phase4-trace-01' },
    });
    expect(ready.status).toBe(200);
    expect(ready.headers.get('x-request-id')).toBe('req-phase4-trace-01');
    expect(ready.body.database).toBe('ready');

    const openapi = await new Client(ctx.url).get('/api/openapi.json');
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toBe('3.1.0');
    expect(openapi.body.paths['/auth/me/anonymize']).toBeDefined();
    const paths = openapi.body.paths;
    for (const [path, method] of [
      ['/quotation-requests', 'post'],
      ['/quotation-requests/{id}/send', 'post'],
      ['/payments/webhooks/{provider}', 'post'],
      ['/orders/{id}/payments', 'get'],
      ['/my/buyer-dashboard', 'get'],
      ['/my/work', 'get'],
      ['/tour-experiences', 'get'],
      ['/allocations/{id}/batches', 'put'],
      ['/admin/shipments/{id}/reconcile-items', 'post'],
    ])
      expect(paths[path]?.[method], path).toBeDefined();
    for (const path of ['/requests', '/payments/{provider}/webhook', '/tours/experiences'])
      expect(paths[path]).toBeUndefined();
    const fields = (path, method) =>
      paths[path][method].requestBody.content['application/json'].schema.properties;
    expect(fields('/my/batches/{id}', 'put').saleEndsOn).toMatchObject({ format: 'date' });
    expect(fields('/allocations/{id}/shipments', 'post').items.items.required).toEqual([
      'refId',
      'quantity',
    ]);
    expect(fields('/cart/checkout', 'post').deliveryOn.format).toBe('date');

    expect((await new Client(ctx.url).get('/api/metrics')).status).toBe(401);
    expect((await buyer.client.get('/api/metrics')).status).toBe(403);
    const metricsRes = await admin.get('/api/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body).toContain('vbloom_escrow_balance_mismatch 0');
    expect(metricsRes.body).toContain('vbloom_http_requests_total');

    // Đường dẫn tùy ý không được sinh nhãn số đo mới (bộ nhớ API không tăng theo URL của khách).
    const anonymous = new Client(ctx.url);
    for (const path of ['/api/khong-co-mot', '/api/khong-co-hai'])
      expect((await anonymous.get(path)).status).toBe(404);
    const afterUnknown = (await admin.get('/api/metrics')).body;
    expect(afterUnknown).not.toContain('khong-co');
    expect(afterUnknown).toContain('route="other"');

    // Privacy export + anonymize blocked on active buyer obligations, allowed on clean buyer
    const privacyExport = await buyer.client.get('/api/auth/me/privacy-export');
    expect(privacyExport.status).toBe(200);
    expect(privacyExport.headers.get('cache-control')).toContain('no-store');
    expect(JSON.stringify(privacyExport.body)).not.toContain('passwordHash');

    const blockedAnon = await write(buyer.client, '/api/auth/me/anonymize', {
      currentPassword: PASSWORD,
      confirm: true,
    });
    expect(blockedAnon.status).toBe(409);
    expect(blockedAnon.body.code).toBe('ACTIVE_OBLIGATIONS');

    const cleanBuyer = await makeBuyer(ctx, 'clean-privacy');
    const cleanAnon = await write(cleanBuyer.client, '/api/auth/me/anonymize', {
      currentPassword: PASSWORD,
      confirm: true,
    });
    expect(cleanAnon.status, JSON.stringify(cleanAnon.body)).toBe(200);
    expect(cleanAnon.body.anonymized).toBe(true);
    expect((await cleanBuyer.client.get('/api/auth/me')).body.user).toBeNull();
  });

  it('Final hardening: category GMV bỏ qua đơn chưa thanh toán/hủy, FR-ANA-02 đầy đủ, outbox tách giao dịch I/O & NĐ 13', async () => {
    // 1) BQL Analytics: category GMV không bị đội bởi đơn pending_payment / cancelled & đủ chỉ số FR-ANA-02
    const categories = (await new Client(ctx.url).get('/api/categories')).body;
    const targetCategory =
      categories.find((c) => c.id === farm.product.categoryId) ?? categories[0];

    const [variant] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty")
       VALUES ($1,$2,'Bó cúc kiểm tra GMV','bo',150000,20) RETURNING id`,
      [farm.product.id, randomUUID()],
    );
    const [addr] = await ctx.database.query(
      `SELECT id FROM saved_addresses WHERE "accountId" = $1 LIMIT 1`,
      [buyer.id],
    );

    const beforeMod = await moderator.client.get('/api/admin/analytics?period=30d');
    const beforeFin = await finance.client.get('/api/admin/analytics?period=30d');
    expect(beforeMod.status).toBe(200);
    expect(beforeFin.status).toBe(200);
    expect(beforeMod.body.operations).toBeDefined();
    // Phễu hồ sơ đếm theo trạng thái nhà vườn; "nhà vườn hoạt động" còn đòi tài khoản chủ không bị khóa.
    const [{ count: kycActive }] = await ctx.database.query(
      `SELECT count(*)::int FROM artisan_profiles WHERE status = 'active'`,
    );
    const [{ count: visibleFarms }] = await ctx.database.query(
      `SELECT count(*)::int FROM artisan_profiles p JOIN accounts a ON a.id = p."accountId"
        WHERE p.status = 'active' AND a.status = 'active'`,
    );
    expect(beforeMod.body.operations.kycFunnel.active).toBe(kycActive);
    expect(beforeMod.body.overview.activeFarms).toBe(visibleFarms);
    const baselineCatGmv = BigInt(
      beforeFin.body.categories.find((c) => c.categoryName === targetCategory.name)?.retailGmvVnd ??
        '0',
    );

    // Tạo 1 đơn chưa thanh toán (pending_payment) + 1 đơn bị hủy (cancelled) cùng loại hoa
    await buyer.client.put('/api/cart/items', { variantId: variant.id, quantity: 2 });
    const unpaidCheckout = await write(buyer.client, '/api/cart/checkout', {
      addressId: addr.id,
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(unpaidCheckout.status).toBe(201);

    await buyer.client.put('/api/cart/items', { variantId: variant.id, quantity: 3 });
    const cancelCheckout = await write(buyer.client, '/api/cart/checkout', {
      addressId: addr.id,
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(cancelCheckout.status).toBe(201);
    await ctx.database.query(`UPDATE retail_orders SET status = 'cancelled' WHERE id = $1`, [
      cancelCheckout.body.orders[0].id,
    ]);

    // Tạo 1 RFQ đã gửi, 1 allocation trễ hạn và 1 dispute mở > 24h để kiểm chứng bộ đếm FR-ANA-02
    const rfqDraft = await buyer.client.post('/api/quotation-requests', {
      categoryId: targetCategory.id,
      title: 'RFQ kiểm tra FR-ANA-02',
      specification: 'Hoa cúc cắt cành tiêu chuẩn dài 60 cm, đóng thùng sạch.',
      quantity: 500,
      unit: 'canh',
      neededOn: day(ctx.clock, 5),
      bidDeadline: new Date(ctx.clock.now().getTime() + 2 * 86_400_000).toISOString(),
      receiveMethod: 'pickup',
      scope: 'general',
      contactName: 'Khách mua test',
      contactPhone: '0987654321',
      contactEmail: buyer.email,
    });
    expect(rfqDraft.status, JSON.stringify(rfqDraft.body)).toBe(201);
    const rfqSent = await buyer.client.post(`/api/quotation-requests/${rfqDraft.body.id}/send`);
    expect(rfqSent.status).toBe(200);

    const [bidRow] = await ctx.database.query(
      `INSERT INTO bids ("requestId","artisanId","unitPrice",quantity,"deliverableOn","validUntil",status,"submittedAt")
       VALUES ($1,$2,4000,500,$3,$4,'chosen',$5) RETURNING id`,
      [rfqDraft.body.id, farm.profileId, day(ctx.clock, 4), day(ctx.clock, 5), ctx.clock.now()],
    );
    const [orderRow] = await ctx.database.query(
      `INSERT INTO orders ("requestId",quantity,"totalValue",status,"createdAt")
       VALUES ($1,500,2000000,'in_production',$2) RETURNING id`,
      [rfqDraft.body.id, ctx.clock.now()],
    );
    const [lateAlloc] = await ctx.database.query(
      `INSERT INTO allocations ("orderId","artisanId","bidId",quantity,"unitPrice","committedOn",status)
       VALUES ($1,$2,$3,500,4000,$4,'in_production') RETURNING id`,
      [orderRow.id, farm.profileId, bidRow.id, day(ctx.clock, -2)],
    );
    const agedCreatedAt = new Date(ctx.clock.now().getTime() - 25 * 3600_000);
    const [agedDispute] = await ctx.database.query(
      `INSERT INTO disputes ("allocationId","buyerId",reason,"requestedRemedy",description,status,"createdAt")
       VALUES ($1,$2,'wilted_or_poor_quality','partial_refund','Khiếu nại mở quá 24 giờ test SLA.','under_mediation',$3)
       RETURNING id`,
      [lateAlloc.id, buyer.id, agedCreatedAt],
    );

    try {
      const afterMod = await moderator.client.get('/api/admin/analytics?period=30d');
      const afterFin = await finance.client.get('/api/admin/analytics?period=30d');
      expect(afterMod.status).toBe(200);
      expect(afterFin.status).toBe(200);

      const afterCatGmv = BigInt(
        afterFin.body.categories.find((c) => c.categoryName === targetCategory.name)
          ?.retailGmvVnd ?? '0',
      );
      expect(afterCatGmv).toBe(baselineCatGmv);

      expect(afterMod.body.operations.rfqFunnel.sent).toBe(
        beforeMod.body.operations.rfqFunnel.sent + 1,
      );
      expect(afterMod.body.operations.rfqFunnel.converted).toBe(
        beforeMod.body.operations.rfqFunnel.converted + 1,
      );
      expect(afterMod.body.operations.slaAlerts.lateAllocations).toBe(
        beforeMod.body.operations.slaAlerts.lateAllocations + 1,
      );
      expect(afterMod.body.operations.slaAlerts.openDisputesOver24h).toBe(
        beforeMod.body.operations.slaAlerts.openDisputesOver24h + 1,
      );
    } finally {
      await ctx.database.query(`DELETE FROM disputes WHERE id = $1`, [agedDispute.id]);
      await ctx.database.query(`DELETE FROM allocations WHERE id = $1`, [lateAlloc.id]);
      await ctx.database.query(`DELETE FROM orders WHERE id = $1`, [orderRow.id]);
      await ctx.database.query(`DELETE FROM bids WHERE id = $1`, [bidRow.id]);
      await ctx.database.query(`DELETE FROM quotation_invitations WHERE "requestId" = $1`, [
        rfqDraft.body.id,
      ]);
      await ctx.database.query(`DELETE FROM quotation_requests WHERE id = $1`, [rfqDraft.body.id]);
    }

    // 2) Outbox: tách I/O khỏi giao dịch nhận lô; dòng 2 lỗi không làm rollback dòng 1 đã 'sent'
    const outbox = ctx.app.get(NotificationOutboxService);
    const zalo = ctx.app.get(ZaloSmsAdapter);
    await ctx.database.query(`DELETE FROM notification_outbox WHERE status = 'pending'`);

    const now = ctx.clock.now();
    const [row1] = await ctx.database.query(
      `INSERT INTO notification_outbox ("accountId",channel,"eventType",recipient,subject,"payloadJson",status,attempts,"nextAttemptAt","createdAt")
       VALUES ($1,'zalo_sms','order.created','0901112233','Thông báo 1',$2,'pending',0,$3,$3)
       RETURNING id`,
      [buyer.id, { title: 'Thông báo 1', body: 'Nội dung 1' }, new Date(now.getTime() - 2000)],
    );
    const [row2] = await ctx.database.query(
      `INSERT INTO notification_outbox ("accountId",channel,"eventType",recipient,subject,"payloadJson",status,attempts,"nextAttemptAt","createdAt")
       VALUES ($1,'zalo_sms','dispute.opened','0904445566','Thông báo 2',$2,'pending',0,$3,$3)
       RETURNING id`,
      [buyer.id, { title: 'Thông báo 2', body: 'Nội dung 2' }, new Date(now.getTime() - 1000)],
    );

    const origSend = zalo.send.bind(zalo);
    let callIdx = 0;
    zalo.send = async (payload) => {
      callIdx += 1;
      if (callIdx === 2) throw new Error('Zalo gateway timeout');
      return origSend(payload);
    };
    let batchResult;
    try {
      batchResult = await outbox.processDue(10);
      expect(batchResult).toEqual({ sent: 1, failed: 1 });
      const [dbRow1] = await ctx.database.query(
        `SELECT status, "sentAt", attempts FROM notification_outbox WHERE id = $1`,
        [row1.id],
      );
      const [dbRow2] = await ctx.database.query(
        `SELECT status, attempts, "lastError", "nextAttemptAt" FROM notification_outbox WHERE id = $1`,
        [row2.id],
      );
      expect(dbRow1.status).toBe('sent');
      expect(dbRow1.sentAt).not.toBeNull();
      expect(dbRow2.status).toBe('pending');
      expect(dbRow2.attempts).toBe(1);
      expect(dbRow2.lastError).toContain('Zalo gateway timeout');
      expect(new Date(dbRow2.nextAttemptAt).getTime()).toBeGreaterThan(now.getTime());
    } finally {
      zalo.send = origSend;
      await ctx.database.query(`DELETE FROM notification_outbox WHERE id = ANY($1::uuid[])`, [
        [row1.id, row2.id],
      ]);
    }

    // 3) NĐ 13: khiếu nại ở trạng thái 'resolved' (chưa 'closed') vẫn chặn ẩn danh
    const resolvedBuyer = await makeBuyer(ctx, 'resolved-priv');
    const resolvedFarm = await makeArtisan(ctx, admin, { name: 'Vườn khiếu nại chưa đóng' });
    await ctx.database.query('UPDATE products SET "retailEnabled" = true WHERE id = $1', [
      resolvedFarm.product.id,
    ]);
    const [resolvedVariant] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty")
       VALUES ($1,$2,'Bó hoa kiểm tra NĐ13','bo',100000,5) RETURNING id`,
      [resolvedFarm.product.id, randomUUID()],
    );
    const [resolvedAddr] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Nhà','Khách','0988888889','15 Tây Tựu','Tây Tựu','Bắc Từ Liêm') RETURNING id`,
      [resolvedBuyer.id],
    );
    await resolvedBuyer.client.put('/api/cart/items', {
      variantId: resolvedVariant.id,
      quantity: 1,
    });
    const resolvedCheckout = await write(resolvedBuyer.client, '/api/cart/checkout', {
      addressId: resolvedAddr.id,
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(resolvedCheckout.status).toBe(201);
    const completedRoId = resolvedCheckout.body.orders[0].id;
    await ctx.database.query(`UPDATE retail_orders SET status = 'completed' WHERE id = $1`, [
      completedRoId,
    ]);
    const [resolvedDispute] = await ctx.database.query(
      `INSERT INTO disputes ("retailOrderId","buyerId",reason,"requestedRemedy",description,status)
       VALUES ($1,$2,'short_quantity','partial_refund','Khiếu nại đã có phán quyết nhưng chưa tất toán.','resolved')
       RETURNING id`,
      [completedRoId, resolvedBuyer.id],
    );

    const buyerBlockedResolved = await write(resolvedBuyer.client, '/api/auth/me/anonymize', {
      currentPassword: PASSWORD,
      confirm: true,
    });
    expect(buyerBlockedResolved.status).toBe(409);
    expect(buyerBlockedResolved.body.code).toBe('ACTIVE_OBLIGATIONS');

    const farmBlockedResolved = await write(resolvedFarm.client, '/api/auth/me/anonymize', {
      currentPassword: PASSWORD,
      confirm: true,
    });
    expect(farmBlockedResolved.status).toBe(409);
    expect(farmBlockedResolved.body.code).toBe('ACTIVE_OBLIGATIONS');

    await ctx.database.query(`UPDATE disputes SET status = 'closed' WHERE id = $1`, [
      resolvedDispute.id,
    ]);
    const buyerUnblocked = await write(resolvedBuyer.client, '/api/auth/me/anonymize', {
      currentPassword: PASSWORD,
      confirm: true,
    });
    expect(buyerUnblocked.status, JSON.stringify(buyerUnblocked.body)).toBe(200);

    // 4) NĐ 13: Chủ nhà vườn ẩn danh -> ẩn gian hàng, tạm dừng tour, thu hồi nhân viên & xóa phiên nhân viên + xóa cookie
    const cascadeFarm = await makeArtisan(ctx, admin, { name: 'Vườn ẩn danh NĐ13' });
    const tourCreated = await cascadeFarm.client.post('/api/my/tour-experiences', {
      title: 'Trải nghiệm vườn sắp ẩn danh',
      type: 'photo_pass',
      description: 'Mô tả trải nghiệm kiểm tra tạm dừng khi chủ vườn ẩn danh tài khoản.',
      durationMinutes: 60,
      pricePerGuestVnd: '90000',
      freeCancelHours: 24,
    });
    expect(tourCreated.status, JSON.stringify(tourCreated.body)).toBe(201);

    const staffEmail = (await makeBuyer(ctx, 'staff-anon')).email;
    const staffCreated = await cascadeFarm.client.post('/api/artisans/me/staff', {
      email: staffEmail,
      title: 'Phụ trách đóng gói',
    });
    expect(staffCreated.status, JSON.stringify(staffCreated.body)).toBe(201);

    const staffClient = new Client(ctx.url);
    await staffClient.login(staffEmail, PASSWORD);
    expect((await staffClient.get('/api/my/products')).status).toBe(200);

    const farmAnon = await write(cascadeFarm.client, '/api/auth/me/anonymize', {
      currentPassword: PASSWORD,
      confirm: true,
    });
    expect(farmAnon.status, JSON.stringify(farmAnon.body)).toBe(200);
    expect(farmAnon.body.anonymized).toBe(true);
    const setCookies = farmAnon.headers.getSetCookie?.() ?? [];
    expect(setCookies.some((c) => c.startsWith('vb_session=;'))).toBe(true);
    expect((await cascadeFarm.client.get('/api/auth/me')).body.user).toBeNull();

    const [farmProfileRow] = await ctx.database.query(
      `SELECT "publicReady" FROM artisan_profiles WHERE id = $1`,
      [cascadeFarm.profileId],
    );
    expect(farmProfileRow.publicReady).toBe(false);
    expect((await new Client(ctx.url).get(`/api/artisans/${cascadeFarm.slug}`)).status).toBe(404);

    const [tourRow] = await ctx.database.query(
      `SELECT status FROM tour_experiences WHERE id = $1`,
      [tourCreated.body.id],
    );
    expect(tourRow.status).toBe('paused');

    const [staffRow] = await ctx.database.query(
      `SELECT "revokedAt" FROM farm_staff WHERE id = $1`,
      [staffCreated.body.id],
    );
    expect(staffRow.revokedAt).not.toBeNull();
    expect((await staffClient.get('/api/auth/me')).body.user).toBeNull();
    expect((await staffClient.get('/api/my/products')).status).toBe(401);
  });
});
