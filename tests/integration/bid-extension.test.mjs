import { resetRfqLimit } from './helpers.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  Client,
  adminClient,
  boot,
  day,
  makeArtisan,
  makeBuyer,
  openRequest,
  placeBid,
} from './helpers.mjs';
import {
  Bid,
  QuotationRequest,
} from '../../apps/api/dist/modules/quotations/quotation.entities.js';
import { Notification } from '../../apps/api/dist/modules/notifications/notification.entity.js';
import { StatusHistory } from '../../apps/api/dist/common/history.js';

/**
 * QT-BG-20 (Tùy chọn): khách mua gia hạn hạn nhận chào giá khi còn "Đang nhận". Chưa có tiêu chí NT trong SRS;
 * các ca dưới đây là tiêu chí nghiệm thu của nhóm, ghi tại docs/features/quotations.md.
 */
describe('Gia hạn hạn nhận chào giá (QT-BG-20)', () => {
  let ctx;
  let admin;
  let x;
  let y;
  let A;
  let B;
  let C;
  let categoryId;
  const HOUR = 3600_000;
  const at = (hours) => new Date(ctx.clock.now().getTime() + hours * HOUR).toISOString();
  const open = (overrides = {}) =>
    openRequest(ctx, x, categoryId, {
      bidDeadline: at(48),
      neededOn: day(ctx.clock, 30),
      ...overrides,
    });
  const extend = (who, id, bidDeadline) =>
    who.client.post(`/api/quotation-requests/${id}/extend-bidding`, { bidDeadline });
  const detail = async (id) => (await x.client.get(`/api/quotation-requests/${id}`)).body;
  const noteTypes = async (who) =>
    (
      await ctx.database
        .getRepository(Notification)
        .findBy({ accountId: (await who.client.get('/api/auth/me')).body.user.id })
    ).map((n) => n.type);
  const warp = async (target) => {
    ctx.clock.set(target);
    await ctx.sweep();
    for (const who of [x, y, A, B, C]) await who.client.login(who.email);
    await admin.login('quantri-test@vbloom.example', 'Admin12345');
  };

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    categoryId = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    ).id;
    x = await makeBuyer(ctx, 'x');
    y = await makeBuyer(ctx, 'y');
    A = await makeArtisan(ctx, admin, { name: 'Vườn A' });
    B = await makeArtisan(ctx, admin, { name: 'Vườn B' });
    C = await makeArtisan(ctx, admin, { name: 'Vườn C' });
  });
  beforeEach(() => resetRfqLimit(ctx, x, y));

  afterAll(async () => ctx?.close());

  it('quyền: chỉ khách mua sở hữu; người khác, nhà vườn, BQL bị từ chối, chưa đăng nhập 401', async () => {
    const request = await open();
    const later = at(72);
    expect((await extend(y, request.id, later)).status).toBe(403);
    expect((await extend(A, request.id, later)).status).toBe(403);
    expect((await extend({ client: admin }, request.id, later)).status).toBe(403);
    expect((await extend({ client: new Client(ctx.url) }, request.id, later)).status).toBe(401);
    expect((await detail(request.id)).bidDeadline).toBe(request.bidDeadline);
    expect((await detail(request.id)).originalBidDeadline).toBeNull();
    expect((await extend(x, '00000000-0000-4000-8000-000000000000', later)).status).toBe(404);
  });

  it('thành công: hạn mới được lưu, hạn gốc giữ từ lần đầu, có lịch sử, nhà vườn thấy cả hai', async () => {
    const request = await open();
    const first = await extend(x, request.id, at(72));
    expect(first.status).toBe(200);
    expect(first.body.bidDeadline).toBe(at(72));
    expect(first.body.originalBidDeadline).toBe(request.bidDeadline);
    expect(first.body.version).toBe(request.version + 1);
    const second = await extend(x, request.id, at(96));
    expect(second.body.bidDeadline).toBe(at(96));
    expect(second.body.originalBidDeadline).toBe(request.bidDeadline);
    const history = await ctx.database
      .getRepository(StatusHistory)
      .findBy({ entityType: 'request', entityId: request.id });
    expect(history.filter((h) => /Gia hạn nhận chào giá/.test(h.reason ?? ''))).toHaveLength(2);
    const seen = (await A.client.get(`/api/my/invitations/${request.id}`)).body;
    expect(seen).toMatchObject({
      bidDeadline: at(96),
      originalBidDeadline: request.bidDeadline,
      phase: 'receiving',
    });
  });

  it('kiểm tra hạn mới: phải muộn hơn hạn hiện tại, sau bây giờ, không quá hết ngày cần giao, đúng định dạng', async () => {
    const request = await open({ neededOn: day(ctx.clock, 5) });
    const bad = async (value, pattern) => {
      const result = await extend(x, request.id, value);
      expect(result.status, String(value)).toBe(422);
      expect(result.body.fields.bidDeadline.join(' ')).toMatch(pattern);
    };
    await bad(request.bidDeadline, /muộn hơn hạn hiện tại/);
    await bad(at(24), /muộn hơn hạn hiện tại/);
    await bad(at(24 * 6 + 1), /hết ngày cần giao/);
    await bad('không phải ngày', /không hợp lệ/);
    expect((await extend(x, request.id, undefined)).status).toBe(422);
    // Đúng cuối ngày cần giao thì được (cùng quy tắc với lúc tạo).
    const endOfNeeded = new Date(`${day(ctx.clock, 5)}T23:59:59.999+07:00`).toISOString();
    expect((await extend(x, request.id, endOfNeeded)).status).toBe(200);
    expect((await detail(request.id)).bidDeadline).toBe(endOfNeeded);
  });

  it('chỉ khi Đang nhận: sau hạn, sau đóng sớm, nhờ điều phối, đã hủy, đã chấp nhận đều bị từ chối bằng lỗi giai đoạn sẵn có', async () => {
    // Sau hạn nhận.
    const late = await open({ bidDeadline: at(2) });
    const noBids = await open({ bidDeadline: at(2) });
    expect((await placeBid(ctx, A, late.id)).status).toBe(200);
    await warp(new Date(ctx.clock.now().getTime() + 3 * HOUR));
    const afterDeadline = await extend(x, late.id, at(30));
    expect(afterDeadline.status).toBe(409);
    expect(afterDeadline.body.code).toBe('BIDDING_CLOSED');
    // Hết hạn mà chưa có chào giá nào thì yêu cầu đã sang Không thành: cũng bị từ chối, bằng lỗi trạng thái.
    const unfulfilled = await extend(x, noBids.id, at(30));
    expect(unfulfilled.status).toBe(409);
    expect(unfulfilled.body.code).toBe('REQUEST_CLOSED');
    await warp(new Date(ctx.clock.now().getTime() - 3 * HOUR));
    // Sau khi đóng sớm.
    const closed = await open();
    expect((await placeBid(ctx, A, closed.id)).status).toBe(200);
    expect((await x.client.post(`/api/quotation-requests/${closed.id}/close-bidding`)).status).toBe(
      200,
    );
    const afterClose = await extend(x, closed.id, at(72));
    expect(afterClose.status).toBe(409);
    expect(afterClose.body.code).toBe('BIDDING_CLOSED');
    expect((await detail(closed.id)).bidsClosedAt).not.toBeNull();
    // Đã hủy.
    const cancelled = await open();
    await x.client.post(`/api/quotation-requests/${cancelled.id}/cancel`, {});
    const afterCancel = await extend(x, cancelled.id, at(72));
    expect(afterCancel.status).toBe(409);
    expect(afterCancel.body.code).toBe('REQUEST_CLOSED');
    // Nháp chưa gửi.
    const draft = await x.client.post('/api/quotation-requests', { title: 'Nháp chưa gửi' });
    expect((await extend(x, draft.body.id, at(72))).status).toBe(409);
    // Migration hoàn tác ở environment.test từ chối chạy khi còn nháp thiếu trường: dọn nháp của chính ca này.
    expect((await x.client.delete(`/api/quotation-requests/${draft.body.id}`)).status).toBe(204);
    // Đã chấp nhận.
    const accepted = await open({ quantity: 100 });
    await placeBid(ctx, A, accepted.id, { quantity: 100 });
    const bidId = (await detail(accepted.id)).bids[0];
    expect(
      (
        await x.client.post(`/api/quotation-requests/${accepted.id}/accept-bid`, {
          bidId: bidId.id,
          bidVersion: bidId.version,
        })
      ).status,
    ).toBe(200);
    const afterAccept = await extend(x, accepted.id, at(72));
    expect(afterAccept.status).toBe(409);
    expect(afterAccept.body.code).toBe('REQUEST_CLOSED');
  });

  it('chào giá đã nộp giữ nguyên, có nhãn khi hết hiệu lực trước hạn mới; thông báo cho mọi nhà vườn được mời kể cả người đã từ chối', async () => {
    const request = await open({ bidDeadline: at(24) });
    const deadlineDay = day(ctx.clock, 1);
    // A chào giá hiệu lực đúng ngày của hạn cũ; B hiệu lực lâu hơn; C từ chối tham gia.
    expect((await placeBid(ctx, A, request.id, { validUntil: deadlineDay })).status).toBe(200);
    expect((await placeBid(ctx, B, request.id, { validUntil: day(ctx.clock, 20) })).status).toBe(
      200,
    );
    expect(
      (await C.client.post(`/api/my/invitations/${request.id}/decline`, { reason: 'Hết hoa' }))
        .status,
    ).toBe(200);
    const before = await ctx.database.getRepository(Bid).findBy({ requestId: request.id });
    const beforeNotes = { A: await noteTypes(A), B: await noteTypes(B), C: await noteTypes(C) };
    const extended = await extend(x, request.id, at(24 * 4));
    expect(extended.status).toBe(200);
    const after = await ctx.database.getRepository(Bid).findBy({ requestId: request.id });
    expect(after.map((b) => `${b.id}:${b.status}:${b.version}:${b.validUntil}`).sort()).toEqual(
      before.map((b) => `${b.id}:${b.status}:${b.version}:${b.validUntil}`).sort(),
    );
    const view = extended.body.bids;
    expect(view.find((b) => b.artisan.slug === A.slug)).toMatchObject({
      status: 'submitted',
      expiresBeforeDeadline: true,
      validUntil: deadlineDay,
    });
    expect(view.find((b) => b.artisan.slug === B.slug)).toMatchObject({
      status: 'submitted',
      expiresBeforeDeadline: false,
    });
    expect(
      (await A.client.get(`/api/my/invitations/${request.id}`)).body.myBid.expiresBeforeDeadline,
    ).toBe(true);
    const gained = async (who, key) =>
      (await noteTypes(who)).filter(
        (t) => t === 'request.bid_extended' || t === 'request.bid_extended_stale',
      ).length - beforeNotes[key].filter((t) => t.startsWith('request.bid_extended')).length;
    expect(await gained(A, 'A')).toBe(1);
    expect(await gained(B, 'B')).toBe(1);
    expect(await gained(C, 'C')).toBe(1);
    expect((await noteTypes(A)).includes('request.bid_extended_stale')).toBe(true);
    expect((await noteTypes(B)).includes('request.bid_extended_stale')).toBe(false);
    expect((await noteTypes(C)).includes('request.bid_extended')).toBe(true);
    // Nhà vườn không mời, và khách mua, không nhận thông báo này.
    expect((await noteTypes(y)).some((t) => t.startsWith('request.bid_extended'))).toBe(false);
    // Muốn giữ chào giá thì phải cập nhật: giá hết hiệu lực trước hạn mới bị từ chối khi sửa, sửa đúng thì hết nhãn.
    const stillOld = await placeBid(ctx, A, request.id, { validUntil: deadlineDay });
    expect(stillOld.status).toBe(422);
    expect(stillOld.body.fields.validUntil).toBeDefined();
    const updated = await placeBid(ctx, A, request.id, { validUntil: day(ctx.clock, 10) });
    expect(updated.status).toBe(200);
    expect(updated.body.myBid.expiresBeforeDeadline).toBe(false);
  });

  it('TC-07: gia hạn tranh với chào giá phút chót, bên nào ghi trước thắng và bên sau kiểm tra lại hạn đã chốt', async () => {
    for (let round = 0; round < 6; round++) {
      const request = await open({ bidDeadline: at(24) });
      const bidDay = day(ctx.clock, 1);
      const [ext, bid] = await Promise.all([
        extend(x, request.id, at(24 * 4)),
        placeBid(ctx, A, request.id, { validUntil: bidDay }),
      ]);
      expect(ext.status).toBe(200);
      const view = await detail(request.id);
      expect(view.bidDeadline).toBe(at(24 * 4));
      if (bid.status === 200) {
        // Chào giá ghi trước: được giữ, và mang nhãn vì đã quá hạn hiệu lực so với hạn mới.
        expect(view.bids).toHaveLength(1);
        expect(view.bids[0]).toMatchObject({ status: 'submitted', expiresBeforeDeadline: true });
      } else {
        // Gia hạn ghi trước: chào giá đọc lại hạn mới và bị từ chối, không có chào giá nào được lưu.
        expect(bid.status).toBe(422);
        expect(bid.body.fields.validUntil).toBeDefined();
        expect(view.bids).toHaveLength(0);
      }
    }
  });

  it('hai lần gia hạn đồng thời: hạn cuối là hạn muộn nhất, hạn gốc là hạn trước cả hai, lần ghi sau không làm hạn lùi', async () => {
    for (let round = 0; round < 4; round++) {
      const request = await open();
      const [one, two] = await Promise.all([
        extend(x, request.id, at(72)),
        extend(x, request.id, at(96)),
      ]);
      const view = await detail(request.id);
      expect(view.bidDeadline).toBe(at(96));
      expect(view.originalBidDeadline).toBe(request.bidDeadline);
      expect([one.status, two.status].sort()).toEqual(
        one.status === 200 && two.status === 200 ? [200, 200] : [200, 422],
      );
      expect(two.status).toBe(200);
    }
    // Gia hạn cùng một hạn hai lần: lần hai bị từ chối vì không muộn hơn hạn đã chốt.
    const request = await open();
    expect((await extend(x, request.id, at(80))).status).toBe(200);
    expect((await extend(x, request.id, at(80))).status).toBe(422);
    const row = await ctx.database
      .getRepository(QuotationRequest)
      .findOneByOrFail({ id: request.id });
    expect(row.bidDeadline.toISOString()).toBe(at(80));
  });
});
