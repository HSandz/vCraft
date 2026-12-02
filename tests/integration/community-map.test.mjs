import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, adminClient, boot, formWith, jpeg, makeArtisan, makeBuyer } from './helpers.mjs';

/** ADM-02 (tin cộng đồng), MAP-01/02 (bản đồ, tham quan) và thông báo trên PostgreSQL thật. */
describe('Tin cộng đồng, bản đồ làng hoa và thông báo', () => {
  let ctx;
  let admin;
  let artisan;
  let buyer;
  const post = (overrides = {}) => ({
    title: 'Lịch cúp điện thôn Thượng',
    category: 'lich-cup-dien-nuoc',
    scope: 'internal',
    body: 'Cắt điện từ 8:00 đến 12:00.\n\n- Thứ Ba\n- Thứ Năm',
    ...overrides,
  });

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    artisan = await makeArtisan(ctx, admin);
    buyer = await makeBuyer(ctx);
  });
  afterAll(async () => ctx?.close());

  it('NT-ADM-02-1/2/3/4: tin nội bộ chỉ nhà vườn thấy; tin công khai ai cũng thấy; sửa rồi gỡ; vai trò khác không quản lý được', async () => {
    const anon = new Client(ctx.url);
    const from = new Date(ctx.clock.now().getTime() + 3600_000).toISOString();
    const to = new Date(ctx.clock.now().getTime() + 7200_000).toISOString();
    const created = await admin.post(
      '/api/admin/news',
      post({ effectiveFrom: from, effectiveTo: to }),
    );
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('draft');
    const id = created.body.id;
    // Nháp: chỉ BQL thấy.
    expect((await anon.get(`/api/news/${created.body.slug}`)).status).toBe(404);
    expect((await artisan.client.get(`/api/news/${created.body.slug}`)).status).toBe(404);
    expect((await admin.post(`/api/admin/news/${id}/publish`)).status).toBe(200);

    const read = await artisan.client.get(`/api/news/${created.body.slug}`);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      category: 'lich-cup-dien-nuoc',
      effectiveFrom: from,
      effectiveTo: to,
    });
    expect((await anon.get(`/api/news/${created.body.slug}`)).status).toBe(404);
    expect((await buyer.client.get(`/api/news/${created.body.slug}`)).status).toBe(404);
    expect((await anon.get('/api/news')).body.items.some((n) => n.id === id)).toBe(false);
    expect((await buyer.client.get('/api/news')).body.items.some((n) => n.id === id)).toBe(false);
    expect((await artisan.client.get('/api/news')).body.items.some((n) => n.id === id)).toBe(true);

    const pub = (
      await admin.post(
        '/api/admin/news',
        post({
          title: 'Chính sách hỗ trợ nhà lưới',
          category: 'chinh-sach-ho-tro',
          scope: 'public',
        }),
      )
    ).body;
    await admin.post(`/api/admin/news/${pub.id}/publish`);
    expect((await anon.get('/api/news')).body.items.some((n) => n.id === pub.id)).toBe(true);
    // Lọc chuyên mục, tin ghim lên đầu.
    await admin.post(`/api/admin/news/${pub.id}/pin`, { pinned: true });
    expect((await anon.get('/api/news')).body.items[0].id).toBe(pub.id);
    expect((await anon.get('/api/news?category=gia-vat-tu')).body.items).toHaveLength(0);

    const edited = await admin.put(
      `/api/admin/news/${pub.id}`,
      post({ title: 'Chính sách đã sửa', category: 'chinh-sach-ho-tro', scope: 'public' }),
    );
    expect(edited.body.title).toBe('Chính sách đã sửa');
    expect((await admin.post(`/api/admin/news/${pub.id}/remove`)).status).toBe(200);
    expect((await anon.get('/api/news')).body.items.some((n) => n.id === pub.id)).toBe(false);
    expect((await anon.get(`/api/news/${pub.slug}`)).status).toBe(404);

    for (const who of [artisan.client, buyer.client]) {
      expect((await who.post('/api/admin/news', post())).status).toBe(403);
      expect((await who.put(`/api/admin/news/${id}`, post())).status).toBe(403);
      expect((await who.post(`/api/admin/news/${id}/remove`)).status).toBe(403);
    }
    expect((await admin.get(`/api/admin/news/${id}`)).body.status).toBe('published');
  });

  it('NT-ADM-02-5/7: nội dung chứa mã được lưu nguyên văn để giao diện thoát ký tự; thời gian áp dụng phải hợp lệ; tin hết hiệu lực có cờ', async () => {
    const script = '<script>alert(1)</script> <img src=x onerror=alert(1)>';
    const created = await admin.post(
      '/api/admin/news',
      post({ title: 'Tin có mã lạ', scope: 'public', body: `Nội dung ${script}` }),
    );
    await admin.post(`/api/admin/news/${created.body.id}/publish`);
    const read = (await new Client(ctx.url).get(`/api/news/${created.body.slug}`)).body;
    expect(read.body).toContain(script); // lưu nguyên văn; React thoát ký tự khi hiển thị
    const bad = await admin.post(
      '/api/admin/news',
      post({ effectiveFrom: '2026-12-02T10:00:00.000Z', effectiveTo: '2026-12-01T10:00:00.000Z' }),
    );
    expect(bad.status).toBe(422);
    expect(bad.body.fields.effectiveTo).toBeDefined();
    expect(
      (await admin.post('/api/admin/news', { title: 'ab', category: 'x', body: '' })).status,
    ).toBe(422);

    const past = await admin.post(
      '/api/admin/news',
      post({
        title: 'Cúp điện đã qua',
        scope: 'public',
        effectiveFrom: '2020-01-01T00:00:00.000Z',
        effectiveTo: '2020-01-02T00:00:00.000Z',
      }),
    );
    await admin.post(`/api/admin/news/${past.body.id}/publish`);
    expect((await new Client(ctx.url).get(`/api/news/${past.body.slug}`)).body.expired).toBe(true);
  });

  it('NT-MAP-01/02: ghim đúng nhà vườn công khai; vị trí, lịch và tạm ngưng cập nhật ở lần tải kế tiếp; kiểm tra tọa độ và giờ', async () => {
    const anon = new Client(ctx.url);
    const pins = async () => (await anon.get('/api/map/artisans')).body.items;
    const mine = (await pins()).find((p) => p.slug === artisan.slug);
    expect(mine).toMatchObject({ lat: 21.07, lng: 105.73 });
    expect(mine.visit.state).toBe('none');

    // Tọa độ sai bị từ chối ở backend (NT-MAP-01-4).
    for (const body of [
      { lat: 95, lng: 105.7 },
      { lat: 21.07 },
      { lat: 'abc', lng: 105 },
      { lat: 21, lng: 200 },
    ]) {
      const result = await artisan.client.put('/api/artisans/me/location', body);
      expect(result.status, JSON.stringify(body)).toBe(422);
    }
    // Ngoài khu vực: cần xác nhận lại và được đánh dấu cho BQL.
    const outside = await artisan.client.put('/api/artisans/me/location', {
      lat: 21.2,
      lng: 105.9,
    });
    expect(outside.status).toBe(409);
    expect(outside.body.code).toBe('LOCATION_OUTSIDE_AREA');
    const confirmed = await artisan.client.put('/api/artisans/me/location', {
      lat: 21.2,
      lng: 105.9,
      confirmOutside: true,
    });
    expect(confirmed.body.queuedChangeRequest).toBe(true);
    expect((await pins()).find((p) => p.slug === artisan.slug)).toMatchObject({
      lat: 21.07,
      lng: 105.73,
    });
    const req1 = confirmed.body.pendingChangeRequest;
    expect(
      (
        await admin.post(`/api/admin/artisans/change-requests/${req1.id}/approve`, {
          version: req1.version,
        })
      ).status,
    ).toBe(200);
    expect((await artisan.client.get('/api/artisans/me')).body.public.outsideArea).toBe(true);

    const moved = await artisan.client.put('/api/artisans/me/location', {
      lat: 21.072,
      lng: 105.731,
    });
    expect(moved.body.queuedChangeRequest).toBe(true);
    const req2 = moved.body.pendingChangeRequest;
    expect(
      (
        await admin.post(`/api/admin/artisans/change-requests/${req2.id}/approve`, {
          version: req2.version,
        })
      ).status,
    ).toBe(200);
    expect((await pins()).find((p) => p.slug === artisan.slug)).toMatchObject({
      lat: 21.072,
      lng: 105.731,
    });

    const at = ctx.clock.now();
    ctx.clock.set(new Date(`${at.toISOString().slice(0, 10)}T05:00:00Z`));
    const everyDay = Array.from({ length: 7 }, () => ({ open: '00:00', close: '23:59' }));
    const visit = (overrides = {}) => ({
      enabled: true,
      schedule: everyDay,
      activities: ['chup-anh', 'tham-quan-vuon'],
      paused: false,
      fee: '20.000 đồng',
      notes: 'Xin phép trước khi chụp ảnh',
      ...overrides,
    });
    const badHours = await artisan.client.put(
      '/api/artisans/me/visit',
      visit({
        schedule: everyDay.map((d, i) => (i === 1 ? { open: '17:00', close: '08:00' } : d)),
      }),
    );
    expect(badHours.status).toBe(422);
    expect(badHours.body.fields['schedule.1.close']).toBeDefined();
    expect(
      (await artisan.client.put('/api/artisans/me/visit', visit({ activities: ['bay-tren-troi'] })))
        .status,
    ).toBe(422);

    expect((await artisan.client.put('/api/artisans/me/visit', visit())).status).toBe(200);
    const open = (await pins()).find((p) => p.slug === artisan.slug);
    expect(open.visit).toMatchObject({ state: 'open', label: 'Đang mở cửa đón khách' });
    expect(open.activities).toEqual(['chup-anh', 'tham-quan-vuon']);
    expect(open.cover).not.toBeUndefined();
    expect(open.phone).toBe('0912345678');
    ctx.clock.set(at);
    await artisan.client.put(
      '/api/artisans/me/visit',
      visit({ paused: true, pausedReason: 'Thu hoạch lớn' }),
    );
    expect((await pins()).find((p) => p.slug === artisan.slug).visit.state).toBe('paused');
    await artisan.client.put('/api/artisans/me/visit', visit());
    expect((await pins()).find((p) => p.slug === artisan.slug).visit.state).toBe('open');

    // Quyền: chỉ chủ vườn; khách mua và người chưa đăng nhập bị từ chối (NT-MAP-02-5).
    expect((await buyer.client.put('/api/artisans/me/visit', visit())).status).toBe(403);
    expect((await anon.put('/api/artisans/me/visit', visit())).status).toBe(401);
    // Lọc theo loại hoa chính.
    expect(
      (await anon.get('/api/map/artisans?category=thuoc-duoc')).body.items.some(
        (p) => p.slug === artisan.slug,
      ),
    ).toBe(false);
  });

  it('QT-HS-01, NT-ART-01-1/2/3: hồ sơ thiếu mục không công khai; chứng nhận quá hạn có cờ "Đã hết hạn"', async () => {
    const fresh = await makeArtisan(ctx, admin);
    const me = (await fresh.client.get('/api/artisans/me')).body;
    expect(me.publicReady).toBe(true);
    // Xóa ảnh đại diện duy nhất: rời trạng thái công khai và báo mục còn thiếu.
    const avatar = me.public.avatar;
    expect((await fresh.client.delete(`/api/media/${avatar.id}`)).status).toBe(204);
    const after = (await fresh.client.get('/api/artisans/me')).body;
    expect(after.publicReady).toBe(false);
    expect(after.missingFields).toContain('Ảnh đại diện');
    const anon = new Client(ctx.url);
    expect((await anon.get(`/api/artisans/${fresh.slug}`)).status).toBe(404);
    expect(
      (await anon.get('/api/map/artisans')).body.items.some((p) => p.slug === fresh.slug),
    ).toBe(false);
    await fresh.client.request('POST', '/api/media', {
      form: formWith({ ownerType: 'artisan-avatar', ownerId: me.id }, [
        await jpeg('a.jpg', { width: 200, height: 200 }),
      ]),
    });
    expect((await anon.get(`/api/artisans/${fresh.slug}`)).status).toBe(200);

    const cert = await fresh.client.post('/api/artisans/me/certificates', {
      name: 'VietGAP',
      issuer: 'Chi cục',
      issuedOn: '2020-01-01',
      expiresOn: '2021-01-01',
    });
    expect(cert.status).toBe(201);
    const detail = (await anon.get(`/api/artisans/${fresh.slug}`)).body;
    expect(detail.certificates[0]).toMatchObject({ expired: true, verified: false });
    expect(
      (
        await fresh.client.post('/api/artisans/me/certificates', {
          name: 'Chứng nhận X',
          issuer: 'Chi cục',
          issuedOn: '2020-05-01',
          expiresOn: '2020-01-01',
        })
      ).status,
    ).toBe(422);
    // Hộ khác không sửa được chứng nhận của hộ này.
    expect(
      (
        await artisan.client.put(`/api/artisans/me/certificates/${cert.body.id}`, {
          name: 'Sửa trái phép',
          issuer: 'Chi cục',
          issuedOn: '2020-01-01',
        })
      ).status,
    ).toBe(403);
  });

  it('thông báo trong ứng dụng: hộ nhận thông báo khi được duyệt; đánh dấu đã đọc', async () => {
    const list = await artisan.client.get('/api/notifications');
    expect(list.body.items.some((n) => n.type === 'artisan.approved')).toBe(true);
    expect(list.body.unread).toBeGreaterThan(0);
    await artisan.client.post('/api/notifications/read', {});
    expect((await artisan.client.get('/api/notifications')).body.unread).toBe(0);
    expect((await new Client(ctx.url).get('/api/notifications')).status).toBe(401);
  });
});
