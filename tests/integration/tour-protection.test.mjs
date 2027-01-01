import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import {
  addStaff,
  adminClient,
  ADMIN,
  boot,
  Client,
  day,
  makeArtisan,
  makeBuyer,
  PASSWORD,
} from './helpers.mjs';

const write = (client, path, json, key = randomUUID()) =>
  client.post(path, json, { headers: { 'Idempotency-Key': key } });

describe('Tham quan: vườn hủy buổi và khách báo vườn không đón', () => {
  let ctx;
  let admin;
  let coordinator;
  let finance;
  let farm;
  let otherFarm;
  let staff;
  let buyer;
  let buyer2;
  let experienceId;

  async function provision(role, name) {
    const email = `${role}-${randomUUID().slice(0, 6)}@test.example`;
    await ctx.database.transaction((manager) =>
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
    return { email, client };
  }

  /** Đặt đồng hồ giả rồi đăng nhập lại, vì phiên cũ có thể đã hết hạn sau khi tua. */
  async function travel(at) {
    ctx.clock.set(at);
    for (const who of [buyer, buyer2, farm, otherFarm, staff, coordinator, finance]) {
      await who.client.login(who.email, PASSWORD);
    }
    await admin.login(ADMIN.email, ADMIN.password);
  }

  async function makeSlot(offset, maxGuests = 10) {
    const visitDate = day(ctx.clock, offset);
    const created = await farm.client.post(`/api/my/tour-experiences/${experienceId}/slots`, {
      visitDate,
      startTime: '08:00',
      endTime: '10:00',
      maxGuests,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const at = (time, extraHours = 0) =>
      new Date(new Date(`${visitDate}T${time}+07:00`).getTime() + extraHours * 3_600_000);
    return { id: created.body.id, visitDate, at };
  }

  async function book(who, slotId, guests, pay = true) {
    const result = await write(who.client, `/api/tour-slots/${slotId}/bookings`, {
      guests,
      paymentMethod: 'vietqr',
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    if (pay) {
      const paid = await who.client.post(`/api/payments/${result.body.payment.id}/simulate`);
      expect(paid.status).toBe(200);
    }
    return result.body.booking;
  }

  const view = async (who, code) => (await who.client.get(`/api/tour-bookings/${code}`)).body;
  const ledger = (bookingId) =>
    ctx.database.query(
      `SELECT "entryType" AS kind, "amountVnd" AS amount, "balanceAfterVnd" AS balance
       FROM escrow_ledger WHERE "tourBookingId" = $1 ORDER BY sequence`,
      [bookingId],
    );
  const wallet = async () => {
    const [row] = await ctx.database.query(
      `SELECT "pendingEscrowVnd" AS held, "availableBalanceVnd" AS available
       FROM farm_wallets WHERE "artisanId" = $1`,
      [farm.profileId],
    );
    return { held: BigInt(row?.held ?? 0), available: BigInt(row?.available ?? 0) };
  };
  const notices = async (email, type) => {
    const [row] = await ctx.database.query(
      `SELECT COUNT(*)::int AS n FROM notifications n JOIN accounts a ON a.id = n."accountId"
       WHERE a.email = $1 AND n.type = $2`,
      [email.toLowerCase(), type],
    );
    return row.n;
  };
  const slotRow = async (slotId) => {
    const [row] = await ctx.database.query(
      'SELECT status, "bookedGuests", version FROM tour_slots WHERE id = $1',
      [slotId],
    );
    return row;
  };
  const managedSlot = async (slotId) => {
    const data = (await farm.client.get('/api/my/tour-experiences')).body;
    return data.experiences.flatMap((e) => e.slots).find((s) => s.id === slotId);
  };

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    coordinator = await provision('coordinator', 'Điều phối viên');
    finance = await provision('finance_admin', 'Kế toán');
    farm = await makeArtisan(ctx, admin, { name: 'Vườn đón khách' });
    otherFarm = await makeArtisan(ctx, admin, { name: 'Vườn bên cạnh' });
    staff = await makeBuyer(ctx, 'staff-tour');
    await addStaff(farm, staff.email);
    buyer = await makeBuyer(ctx, 'tour-a');
    buyer2 = await makeBuyer(ctx, 'tour-b');
    const experience = await farm.client.post('/api/my/tour-experiences', {
      title: 'Tham quan vườn cúc buổi sáng',
      type: 'photo_pass',
      description: 'Dạo vườn cúc và chụp ảnh cùng chủ vườn.',
      durationMinutes: 120,
      pricePerGuestVnd: '100000',
      freeCancelHours: 24,
    });
    expect(experience.status, JSON.stringify(experience.body)).toBe(201);
    experienceId = experience.body.id;
  });

  afterAll(async () => ctx?.close());

  it('hủy buổi: đóng khung, hủy mọi vé, hoàn đủ tiền đã trả, chỉ chủ vườn làm được', async () => {
    const before = await wallet();
    const slot = await makeSlot(3);
    const paid = await book(buyer, slot.id, 2);
    const unpaid = await book(buyer2, slot.id, 1, false);
    const preview = await managedSlot(slot.id);
    expect(preview).toMatchObject({
      canCancel: true,
      activeBookings: 2,
      paidBookings: 1,
      refundTotalVnd: '200000',
    });

    const path = `/api/tour-slots/${slot.id}/cancel`;
    const body = { version: preview.version, reason: 'Vườn bị ngập sau mưa lớn' };
    expect((await write(otherFarm.client, path, body)).status).toBe(404);
    expect((await write(buyer.client, path, body)).status).toBe(403);
    expect((await write(staff.client, path, body)).status).toBe(403);
    expect((await write(farm.client, path, { ...body, reason: 'mưa' })).status).toBe(422);
    const stale = await write(farm.client, path, { ...body, version: preview.version - 1 || 99 });
    expect(stale.body.code).toBe('VERSION_CONFLICT');

    const key = randomUUID();
    const cancelled = await write(farm.client, path, body, key);
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body).toEqual({ cancelledBookings: 2, refundedVnd: '200000' });
    expect((await write(farm.client, path, body, key)).body).toEqual(cancelled.body);

    expect(await slotRow(slot.id)).toMatchObject({ status: 'closed', bookedGuests: 0 });
    for (const [who, booking] of [
      [buyer, paid],
      [buyer2, unpaid],
    ]) {
      const ticket = await view(who, booking.code);
      expect(ticket.status).toBe('cancelled');
      expect(ticket.cancelReason).toContain('Vườn bị ngập');
      expect(await notices(who.email, 'tour.slot_cancelled')).toBe(1);
    }
    expect(await ledger(paid.id)).toEqual([
      { kind: 'hold', amount: '200000', balance: '200000' },
      { kind: 'refund_buyer', amount: '200000', balance: '0' },
    ]);
    expect(await ledger(unpaid.id)).toEqual([]);
    expect(await wallet()).toEqual(before);
    const refunds = await ctx.database.query(
      `SELECT status, "amountVnd" FROM payment_transactions
       WHERE "tourBookingId" = $1 AND type = 'refund'`,
      [paid.id],
    );
    expect(refunds).toEqual([{ status: 'refund_pending', amountVnd: '200000' }]);

    // Gọi lại bằng khóa khác: không còn vé nào để hủy, không sinh thêm tiền.
    const again = await write(farm.client, path, {
      ...body,
      version: (await slotRow(slot.id)).version,
    });
    expect(again.body).toEqual({ cancelledBookings: 0, refundedVnd: '0' });
    expect(await ledger(paid.id)).toHaveLength(2);
  });

  it('ngừng nhận khách giữ vé đã đặt; buổi đã bắt đầu thì không hủy được', async () => {
    const slot = await makeSlot(4);
    const booking = await book(buyer, slot.id, 1);
    const { version } = await slotRow(slot.id);
    const stopped = await farm.client.put(`/api/my/tour-slots/${slot.id}`, {
      version,
      maxGuests: 10,
      status: 'closed',
    });
    expect(stopped.status, JSON.stringify(stopped.body)).toBe(200);
    expect((await view(buyer, booking.code)).status).toBe('confirmed');
    expect(await managedSlot(slot.id)).toMatchObject({ canStop: false, canCancel: true });

    await travel(slot.at('08:00:00'));
    const late = await write(farm.client, `/api/tour-slots/${slot.id}/cancel`, {
      version: stopped.body.version,
      reason: 'Muốn hủy sau giờ bắt đầu',
    });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('SLOT_STARTED');
    expect(await managedSlot(slot.id)).toMatchObject({ canCancel: false, canStop: false });
  });

  it('báo vườn không đón giữ tiền lại; quá 24 giờ không báo thì tính không đến', async () => {
    // Dọn các vé còn treo của ca trước để số ví của ca này đứng một mình.
    await travel(new Date(ctx.clock.now().getTime() + 3 * 86_400_000));
    await ctx.sweep();

    const before = await wallet();
    const slot = await makeSlot(2);
    const toRefund = await book(buyer, slot.id, 1);
    const toRelease = await book(buyer2, slot.id, 2);
    const silent = await book(buyer2, slot.id, 3);
    const reportPath = (b) => `/api/tour-bookings/${b.code}/report`;
    const report = async (who, booking, key) => {
      const { version } = await view(who, booking.code);
      return write(who.client, reportPath(booking), { version, reason: 'Cổng vườn khóa' }, key);
    };

    await travel(slot.at('07:59:00'));
    expect((await view(buyer, toRefund.code)).canReport).toBe(false);
    expect((await report(buyer, toRefund)).body.code).toBe('REPORT_WINDOW_CLOSED');

    await travel(slot.at('08:00:00'));
    const proof = (await view(buyer, toRefund.code)).gateCode.split('.')[1];
    const upcoming = async (who) =>
      (await who.client.get('/api/my/buyer-dashboard')).body.upcomingTours;
    expect((await upcoming(buyer)).find((ticket) => ticket.id === toRefund.id)).toMatchObject({
      refreshAfterMs: 2 * 60 * 60 * 1000,
    });
    expect((await view(buyer, toRefund.code)).canReport).toBe(true);
    const foreign = { version: 2, reason: 'Không phải vé của tôi' };
    expect((await write(buyer2.client, reportPath(toRefund), foreign)).status).toBe(404);
    const key = randomUUID();
    const reported = await report(buyer, toRefund, key);
    expect(reported.status, JSON.stringify(reported.body)).toBe(200);
    expect(reported.body).toMatchObject({ canReport: false, canCancel: false, gateCode: null });
    expect(reported.body.reportedAt).toBeTruthy();
    expect((await upcoming(buyer)).some((ticket) => ticket.id === toRefund.id)).toBe(false);
    expect((await report(buyer, toRefund)).body.code).toBe('ALREADY_REPORTED');
    expect(await notices(coordinator.email, 'tour.reported')).toBe(1);
    expect(await notices(farm.email, 'tour.reported')).toBe(1);
    const gate = await write(farm.client, `/api/tour-bookings/${toRefund.code}/check-in`, {
      proof,
    });
    expect(gate.status).toBe(409);
    expect(gate.body.code).toBe('REPORT_PENDING');

    // Buổi vừa kết thúc: nhắc khách đúng một lần, chưa chi tiền.
    await travel(slot.at('10:00:00'));
    expect((await upcoming(buyer2)).some((ticket) => ticket.id === silent.id)).toBe(false);
    expect(await view(buyer2, silent.code)).toMatchObject({
      gateCode: null,
      qrImage: null,
      visitEnded: true,
      canReport: true,
    });
    expect(
      (await buyer2.client.get('/api/tour-bookings')).body.items.find((b) => b.id === silent.id),
    ).toMatchObject({ visitEnded: true });
    await ctx.sweep();
    await ctx.sweep();
    expect(await notices(buyer2.email, 'tour.no_show_warning')).toBe(2);
    expect(await notices(buyer.email, 'tour.no_show_warning')).toBe(0);
    expect((await view(buyer2, silent.code)).status).toBe('confirmed');
    expect((await report(buyer2, toRelease)).status).toBe(200);

    await travel(slot.at('10:00:00', 23));
    await ctx.sweep();
    expect((await view(buyer2, silent.code)).status).toBe('confirmed');
    expect(await ledger(silent.id)).toHaveLength(1);

    await travel(slot.at('10:00:01', 24));
    expect((await report(buyer2, silent)).body.code).toBe('REPORT_WINDOW_CLOSED');
    await ctx.sweep();
    await ctx.sweep();
    expect((await view(buyer2, silent.code)).status).toBe('no_show');
    expect((await view(buyer, toRefund.code)).status).toBe('confirmed');
    expect((await view(buyer2, toRelease.code)).status).toBe('confirmed');
    expect(await ledger(silent.id)).toEqual([
      { kind: 'hold', amount: '300000', balance: '300000' },
      { kind: 'commission', amount: '15000', balance: '285000' },
      { kind: 'release_farm', amount: '285000', balance: '0' },
    ]);
    expect(await wallet()).toEqual({
      held: before.held + 300000n,
      available: before.available + 285000n,
    });

    const list = '/api/admin/tour-bookings/reports?status=open';
    expect((await buyer.client.get(list)).status).toBe(403);
    expect((await finance.client.get(list)).status).toBe(403);
    expect((await farm.client.get(list)).status).toBe(403);
    // CSDL kiểm thử dùng chung giữa các bộ ca nên chỉ xét vé của ca này.
    const codes = [toRefund.code, toRelease.code, silent.code];
    const mine = async (status) => {
      const found = await coordinator.client.get(
        `/api/admin/tour-bookings/reports?status=${status}`,
      );
      expect(found.status).toBe(200);
      return found.body.items.filter((i) => codes.includes(i.code));
    };
    const open = await mine('open');
    expect(open.map((i) => i.code).sort()).toEqual([toRefund.code, toRelease.code].sort());
    expect(open[0]).toMatchObject({ canResolve: true, reportReason: 'Cổng vườn khóa' });

    // Bảng việc của BQL đếm cùng điều kiện với danh sách.
    const inbox = async () => (await coordinator.client.get('/api/admin/work')).body.tourReports;
    const { total } = (await coordinator.client.get(list)).body;
    expect((await inbox()).total).toBe(total);

    const resolve = (who, booking, decision, idem) =>
      write(
        who,
        `/api/admin/tour-bookings/${booking.id}/resolve`,
        { decision, note: 'Đã gọi xác minh hai bên' },
        idem,
      );
    expect((await resolve(buyer.client, toRefund, 'refund')).status).toBe(403);
    expect((await resolve(finance.client, toRefund, 'refund')).status).toBe(403);
    expect((await resolve(coordinator.client, silent, 'refund')).status).toBe(404);

    const idem = randomUUID();
    const refunded = await resolve(coordinator.client, toRefund, 'refund', idem);
    expect(refunded.status, JSON.stringify(refunded.body)).toBe(200);
    expect(refunded.body.status).toBe('cancelled');
    expect((await resolve(coordinator.client, toRefund, 'refund', idem)).body).toEqual(
      refunded.body,
    );
    expect((await resolve(coordinator.client, toRefund, 'release')).body.code).toBe(
      'REPORT_RESOLVED',
    );
    const released = await resolve(admin, toRelease, 'release');
    expect(released.body.status).toBe('no_show');

    expect(await ledger(toRefund.id)).toEqual([
      { kind: 'hold', amount: '100000', balance: '100000' },
      { kind: 'refund_buyer', amount: '100000', balance: '0' },
    ]);
    expect(await ledger(toRelease.id)).toEqual([
      { kind: 'hold', amount: '200000', balance: '200000' },
      { kind: 'commission', amount: '10000', balance: '190000' },
      { kind: 'release_farm', amount: '190000', balance: '0' },
    ]);
    expect(await wallet()).toEqual({
      held: before.held,
      available: before.available + 285000n + 190000n,
    });
    for (const email of [buyer.email, buyer2.email]) {
      expect(await notices(email, 'tour.report_resolved')).toBe(1);
    }
    expect(await notices(farm.email, 'tour.report_resolved')).toBe(2);
    const ticket = await view(buyer, toRefund.code);
    expect(ticket).toMatchObject({
      reportResolution: 'refund',
      reportNote: 'Đã gọi xác minh hai bên',
    });
    expect(ticket).not.toHaveProperty('reportResolvedById');

    expect(await mine('open')).toEqual([]);
    expect((await inbox()).total).toBe(total - 2);
    const done = await mine('resolved');
    expect(done).toHaveLength(2);
    expect(done.every((i) => i.canResolve === false)).toBe(true);
  });

  it('khung phải đủ thời lượng và thay giá phải xác nhận lại, không chiếm suất cuối', async () => {
    const expPath = `/api/my/tour-experiences/${experienceId}`;
    const invalidSlot = await farm.client.post(expPath + '/slots', {
      visitDate: day(ctx.clock, 1),
      startTime: '08:00',
      endTime: '09:59',
      maxGuests: 1,
    });
    expect(invalidSlot.status).toBe(422);
    expect(invalidSlot.body.fields.endTime[0]).toContain('120');
    const slot = await makeSlot(2, 1);
    const exp = (await farm.client.get('/api/my/tour-experiences')).body.experiences.find(
      (e) => e.id === experienceId,
    );
    const tooLong = await farm.client.put(expPath, {
      version: exp.version,
      title: exp.title,
      type: exp.type,
      description: exp.description,
      durationMinutes: 121,
      pricePerGuestVnd: exp.pricePerGuestVnd,
      status: 'active',
    });
    expect(tooLong.status).toBe(422);
    expect(tooLong.body.fields.durationMinutes[0]).toContain('khung');
    const updated = await farm.client.put(`/api/my/tour-slots/${slot.id}`, {
      version: (await slotRow(slot.id)).version,
      maxGuests: 1,
      status: 'open',
      priceOverrideVnd: '160000',
    });
    expect(updated.status).toBe(200);
    const path = `/api/tour-slots/${slot.id}/bookings`;
    const stale = await write(buyer.client, path, {
      guests: 1,
      paymentMethod: 'vietqr',
      expectedTotalVnd: '100000',
    });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({
      code: 'TOUR_PRICE_CHANGED',
      current: { totalVnd: '160000' },
    });
    expect((await slotRow(slot.id)).bookedGuests).toBe(0);
    const revised = await write(buyer.client, path, {
      guests: 1,
      paymentMethod: 'vietqr',
      expectedTotalVnd: '160000',
    });
    expect(revised.status).toBe(201);
    expect(revised.body.booking.totalVnd).toBe('160000');
    const dashboard = await buyer.client.get('/api/my/buyer-dashboard');
    expect(dashboard.body.payments).toContainEqual(
      expect.objectContaining({
        kind: 'tour',
        amountVnd: '160000',
        code: revised.body.booking.code,
      }),
    );
    expect((await slotRow(slot.id)).bookedGuests).toBe(1);
  });

  it.each(['07:59', '08:05', '08:08'])(
    'tiền về %s ở suất cũ 08:00–08:05 chỉ hoàn một lần, không cấp mã hay giải ngân',
    async (time) => {
      const slot = await makeSlot(3, 2);
      await travel(slot.at('07:59:00'));
      const path = `/api/tour-slots/${slot.id}/bookings`;
      const {
        body: { booking, payment },
      } = await write(buyer.client, path, { guests: 1, paymentMethod: 'vietqr' });
      // Giữ nguyên hạn trả 08:14 của vé cũ để thử độc lập quy tắc đóng cửa.
      await ctx.database.query(`UPDATE tour_slots SET "endTime" = '08:05' WHERE id = $1`, [
        slot.id,
      ]);
      const blocked = await write(buyer2.client, path, { guests: 1, paymentMethod: 'vietqr' });
      expect(blocked.body.code).toBe('SLOT_CLOSED');
      const detail = await buyer.client.get(`/api/tour-experiences/${experienceId}`);
      expect(detail.body.slots.some((s) => s.id === slot.id)).toBe(false);
      const pin = (await buyer.client.get('/api/map/artisans')).body.items.find(
        (p) => p.slug === farm.slug,
      );
      expect(pin.experiences.find((e) => e.id === experienceId).nextSlot).toBeNull();
      expect(await view(buyer, booking.code)).toMatchObject({
        holdExpired: true,
        payment: null,
        gateCode: null,
      });
      expect(
        (await buyer.client.get('/api/my/buyer-dashboard')).body.payments.some(
          (p) => p.code === booking.code,
        ),
      ).toBe(false);
      await travel(slot.at(time + ':00'));
      expect((await buyer.client.get(`/api/payments/${payment.id}/status`)).body).toMatchObject({
        status: 'pending',
        paymentClosed: true,
      });
      const url = `/api/payments/${payment.id}/simulate`;
      const payments = await Promise.all([buyer.client.post(url), buyer.client.post(url)]);
      expect(payments.map((p) => p.status)).toEqual([200, 200]);
      expect(payments.every((p) => p.body.refundPending)).toBe(true);
      expect(payments.filter((p) => p.body.duplicate)).toHaveLength(1);
      expect(await view(buyer, booking.code)).toMatchObject({
        status: 'cancelled',
        gateCode: null,
        qrImage: null,
        payment: null,
      });
      expect((await slotRow(slot.id)).bookedGuests).toBe(0);
      const rows = await ctx.database.query(
        `SELECT status FROM payment_transactions WHERE "tourBookingId"=$1 AND type='refund'`,
        [booking.id],
      );
      expect(rows).toEqual([{ status: 'refund_pending' }]);
      await travel(slot.at('08:05:00', 25));
      await ctx.sweep();
      expect((await slotRow(slot.id)).bookedGuests).toBe(0);
      expect(await ledger(booking.id)).toEqual([]);
      expect((await view(buyer, booking.code)).status).toBe('cancelled');
    },
  );

  it('100 vé đã hủy không che vé sắp đón ở phía vườn và khách', async () => {
    const slot = await makeSlot(5);
    const current = await book(buyer, slot.id, 1);
    await ctx.database.query(
      `INSERT INTO tour_bookings (code, "experienceId", "slotId", "artisanId", "buyerId", guests, "unitPriceVnd", "totalVnd", status, "paymentExpiresAt", "freeCancelHours", "createdAt")
       SELECT 'TTV-OLD-' || i, "experienceId", "slotId", "artisanId", "buyerId", 1, 100000, 100000, 'cancelled', "paymentExpiresAt", 24, "createdAt" + interval '1 hour'
       FROM tour_bookings CROSS JOIN generate_series(1,101) AS i WHERE id=$1`,
      [current.id],
    );
    const garden = (await farm.client.get('/api/my/tour-experiences')).body.bookings;
    const customer = (await buyer.client.get('/api/tour-bookings')).body.items;
    for (const items of [garden, customer]) {
      expect(items.filter((b) => b.code.startsWith('TTV-OLD-'))).toHaveLength(100);
      const ticket = items.find((b) => b.id === current.id);
      expect(ticket).toMatchObject({ visitEnded: false, holdExpired: false, status: 'confirmed' });
      expect(ticket.refreshAfterMs).toBeGreaterThan(0);
    }
  });
});
