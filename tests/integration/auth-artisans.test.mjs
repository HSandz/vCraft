import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  PASSWORD,
  adminClient,
  boot,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  uniq,
  verifyEmailDirectly,
} from './helpers.mjs';
import { Account } from '../../apps/api/dist/modules/auth/account.entity.js';

/** SEC-01 (tài khoản, phiên, quyền) và ADM-01 (kiểm duyệt nhà vườn) trên PostgreSQL thật. */
describe('Tài khoản, phiên, phân quyền và kiểm duyệt nhà vườn', () => {
  let ctx;
  let admin;
  let category;

  const registerArtisan = async (overrides = {}, files) => {
    const email = `${uniq('hm')}@test.example`;
    const client = new Client(ctx.url);
    const registered = await client.post('/api/auth/register', {
      email,
      password: PASSWORD,
      fullName: 'Hộ mới',
      privacyConsent: true,
    });
    expect(registered.status).toBe(201);
    await verifyEmailDirectly(ctx, email);
    const result = await client.request('POST', '/api/artisans/apply', {
      form: formWith(
        {
          ownerName: 'Hộ mới',
          phone: '+84 912 345 678',
          name: `Vườn mới ${uniq()}`,
          address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
          mainCategoryId: category.id,
          ...overrides,
        },
        files ?? [await jpeg('minh-chung.jpg', { width: 400, height: 300 })],
      ),
    });
    return { client, email, result };
  };

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    category = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    );
  });
  afterAll(async () => ctx?.close());

  it('NT-SEC-01-1/2: đăng ký rồi đăng nhập; email trùng khác kiểu chữ bị từ chối; mật khẩu chỉ lưu dạng băm', async () => {
    const email = `${uniq('mua')}@test.example`;
    const client = new Client(ctx.url);
    const body = {
      email,
      password: PASSWORD,
      fullName: 'Khách A',
      phone: '0912 345 678',
      privacyConsent: true,
    };
    const created = await client.post('/api/auth/register', body);
    expect(created.status).toBe(201);
    expect(created.body.user).toMatchObject({
      role: 'member',
      status: 'active',
      phone: '0912345678',
    });
    expect((await client.get('/api/auth/me')).body.user.email).toBe(email);

    const duplicate = await new Client(ctx.url).post('/api/auth/register', {
      ...body,
      email: email.toUpperCase(),
    });
    expect(duplicate.status).toBe(422);
    expect(duplicate.body.fields.email).toBeDefined();

    // Cùng mật khẩu nhưng giá trị lưu khác nhau; không có mật khẩu dạng rõ; phản hồi không chứa băm.
    const other = await makeBuyer(ctx);
    const rows = await ctx.database
      .getRepository(Account)
      .findBy([{ email }, { email: other.email }]);
    expect(rows).toHaveLength(2);
    expect(rows[0].passwordHash).not.toBe(rows[1].passwordHash);
    for (const row of rows) {
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
      expect(row.passwordHash).not.toContain(PASSWORD);
    }
    expect(JSON.stringify(created.body)).not.toMatch(/argon2|passwordHash|Matkhau123/);

    const weak = await new Client(ctx.url).post('/api/auth/register', {
      ...body,
      email: `${uniq()}@test.example`,
      password: 'abc',
    });
    expect(weak.status).toBe(422);
    expect(weak.body.fields.password).toBeDefined();
    const badPhone = await new Client(ctx.url).post('/api/auth/register', {
      ...body,
      email: `${uniq()}@test.example`,
      phone: '12345',
    });
    expect(badPhone.body.fields.phone).toBeDefined();
  });

  it('NT-SEC-01-3, KT-03: chưa đăng nhập hoặc thiếu header chống giả mạo thì thao tác ghi bị từ chối', async () => {
    const anon = new Client(ctx.url);
    const unauthenticated = await anon.post('/api/my/products', { name: 'Sản phẩm' });
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.body.code).toBe('UNAUTHENTICATED');
    const news = await anon.post('/api/admin/news', { title: 'x' });
    expect(news.status).toBe(401);

    const buyer = await makeBuyer(ctx);
    const noHeader = await buyer.client.post('/api/auth/change-password', {}, { csrf: false });
    expect(noHeader.status).toBe(403);
    expect(noHeader.body.code).toBe('CSRF_REJECTED');
  });

  it('QT-TK-03: đăng nhập sai không tiết lộ email có tồn tại; sai 5 lần bị tạm chặn', async () => {
    const buyer = await makeBuyer(ctx);
    const unknown = await new Client(ctx.url).post('/api/auth/login', {
      email: 'khong-co@test.example',
      password: 'Sai12345',
    });
    const wrong = await new Client(ctx.url).post('/api/auth/login', {
      email: buyer.email,
      password: 'Sai12345',
    });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
    for (let i = 0; i < 4; i++) {
      await new Client(ctx.url).post('/api/auth/login', {
        email: buyer.email,
        password: 'Sai12345',
      });
    }
    const locked = await new Client(ctx.url).post('/api/auth/login', {
      email: buyer.email,
      password: PASSWORD,
    });
    expect(locked.status).toBe(429);
  });

  it('NT-SEC-01-5: khách mua và nhà vườn không gọi được thao tác của BQL', async () => {
    const buyer = await makeBuyer(ctx);
    const pending = await registerArtisan();
    expect(pending.result.status).toBe(201);
    for (const who of [buyer.client, pending.client]) {
      for (const [method, path] of [
        ['POST', '/api/admin/artisans/00000000-0000-4000-8000-000000000000/approve'],
        ['POST', '/api/admin/news'],
        ['POST', '/api/admin/categories'],
        ['GET', '/api/admin/accounts'],
      ]) {
        const result = await who.request(method, path, {
          json: method === 'POST' ? {} : undefined,
        });
        expect(result.status, `${method} ${path}`).toBe(403);
      }
    }
    // Nhà vườn không nộp chào giá được bằng tài khoản khách mua.
    const bid = await buyer.client.put(
      '/api/my/invitations/00000000-0000-4000-8000-000000000000/bid',
      {},
    );
    expect(bid.status).toBe(403);
  });

  it('NT-SEC-01-7/8: đăng xuất hủy phiên ngay; tạm khóa hủy phiên và chặn đăng nhập lại', async () => {
    const buyer = await makeBuyer(ctx);
    const stolen = new Client(ctx.url);
    stolen.cookie = buyer.client.cookie;
    expect((await stolen.get('/api/notifications')).status).toBe(200);
    expect((await buyer.client.post('/api/auth/logout')).status).toBe(204);
    expect((await stolen.get('/api/notifications')).status).toBe(401);

    const artisan = await makeArtisan(ctx, admin);
    expect((await artisan.client.get('/api/my/products')).status).toBe(200);
    const suspended = await admin.post(
      `/api/admin/accounts/${(await artisan.client.get('/api/auth/me')).body.user.id}/suspend`,
      {
        reason: 'Kiểm tra vi phạm',
      },
    );
    expect(suspended.status).toBe(200);
    expect((await artisan.client.get('/api/my/products')).status).toBe(401);
    const relogin = await new Client(ctx.url).post('/api/auth/login', {
      email: artisan.email,
      password: PASSWORD,
    });
    expect(relogin.status).toBe(403);
    expect(relogin.body.code).toBe('ACCOUNT_SUSPENDED');
    // NT-ADM-01-6: hồ sơ và sản phẩm biến khỏi trang công khai; mở khóa thì hiển thị lại.
    const anon = new Client(ctx.url);
    expect((await anon.get(`/api/artisans/${artisan.slug}`)).status).toBe(404);
    expect((await anon.get(`/api/products/${artisan.product.slug}`)).status).toBe(404);
    const pins = (await anon.get('/api/map/artisans')).body.items.map((p) => p.slug);
    expect(pins).not.toContain(artisan.slug);
    await admin.post(`/api/admin/accounts/${suspended.body.id}/unsuspend`);
    expect((await anon.get(`/api/artisans/${artisan.slug}`)).status).toBe(200);
    expect((await anon.get(`/api/products/${artisan.product.slug}`)).status).toBe(200);
  });

  it('NT-SEC-01-10, NT-ADM-01-1/2: nhà vườn Chờ duyệt chỉ sửa được phần đăng ký; duyệt xong dùng ngay không cần đăng nhập lại', async () => {
    const { client } = await registerArtisan();
    const me = (await client.get('/api/artisans/me')).body;
    expect(me.accountStatus).toBe('pending');

    const denied = [
      client.put('/api/artisans/me/public', {
        name: 'Vườn mới',
        address: 'Địa chỉ vườn',
        mainCategoryId: category.id,
        showPhone: true,
      }),
      client.put('/api/artisans/me/location', { lat: 21.07, lng: 105.73 }),
      client.put('/api/artisans/me/visit', {
        enabled: false,
        schedule: [null, null, null, null, null, null, null],
        activities: [],
        paused: false,
      }),
      client.post('/api/my/products', { name: 'Cúc thử', categoryId: category.id }),
      client.post('/api/my/batches', {}),
      client.get('/api/my/invitations'),
      client.put('/api/my/invitations/00000000-0000-4000-8000-000000000000/bid', {}),
      client.get('/api/orders?as=farm'),
    ];
    // Chức năng thành viên vẫn dùng được khi hồ sơ nhà vườn đang chờ duyệt.
    expect((await client.get('/api/orders')).status).toBe(200);
    for (const result of await Promise.all(denied)) expect(result.status).toBe(403);

    const updated = await client.put('/api/artisans/me/registration', {
      ownerName: 'Hộ mới sửa',
      phone: '0912345678',
      name: 'Vườn sau khi sửa',
      address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
      mainCategoryId: category.id,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.version).toBeGreaterThan(me.version);

    // Tin nội bộ không hiện với nhà vườn chưa Hoạt động.
    const news = await client.get('/api/news');
    expect(news.body.items.every((n) => n.scope === 'public')).toBe(true);

    const approved = await admin.post(`/api/admin/artisans/${me.id}/approve`, {
      version: updated.body.version,
    });
    expect(approved.status).toBe(200);
    // Cùng phiên: trạng thái được đọc lại ở mỗi yêu cầu (QT-TK-10).
    const product = await client.post('/api/my/products', {
      name: 'Cúc thử sau duyệt',
      categoryId: category.id,
      form: 'cut',
      description: 'Hoa cúc cắt cành thử nghiệm sau khi được duyệt.',
      unit: 'canh',
      referencePrice: 3500,
    });
    expect(product.status).toBe(201);
    expect(product.body.status).toBe('draft');
    // Phần đăng ký trở thành chỉ đọc.
    const afterApproval = await client.put('/api/artisans/me/registration', {
      ownerName: 'x',
      phone: '0912345678',
      name: 'Vườn',
      address: 'Địa chỉ vườn',
      mainCategoryId: category.id,
    });
    expect(afterApproval.status).toBe(403);
  });

  it('NT-ADM-01-3: từ chối cần lý do; hộ thấy lý do, sửa và nộp lại, hồ sơ về danh sách chờ', async () => {
    const { client } = await registerArtisan();
    const me = (await client.get('/api/artisans/me')).body;
    const noReason = await admin.post(`/api/admin/artisans/${me.id}/reject`, {
      version: me.version,
    });
    expect(noReason.status).toBe(422);
    expect(noReason.body.fields.reason).toBeDefined();
    const rejected = await admin.post(`/api/admin/artisans/${me.id}/reject`, {
      version: me.version,
      reason: 'Ảnh minh chứng chưa rõ địa điểm vườn.',
    });
    expect(rejected.status).toBe(200);
    const seen = (await client.get('/api/artisans/me')).body;
    expect(seen.accountStatus).toBe('rejected');
    expect(seen.statusReason).toBe('Ảnh minh chứng chưa rõ địa điểm vườn.');
    await client.put('/api/artisans/me/registration', {
      ownerName: 'Hộ mới',
      phone: '0912345678',
      name: 'Vườn nộp lại',
      address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
      mainCategoryId: category.id,
    });
    expect((await client.post('/api/artisans/me/resubmit')).status).toBe(200);
    const queue = await admin.get('/api/admin/artisans?status=pending&pageSize=100');
    expect(queue.body.items.some((i) => i.id === me.id)).toBe(true);
    // Hộ đã Chờ duyệt không nộp lại được lần nữa.
    expect((await client.post('/api/artisans/me/resubmit')).status).toBe(403);
  });

  it('NT-ADM-01-5, QT-HS-04: hai quyết định song song chỉ một thắng; quyết định trên bản cũ bị từ chối', async () => {
    const { client } = await registerArtisan();
    const me = (await client.get('/api/artisans/me')).body;
    const second = await adminClient(ctx);
    const results = await Promise.all([
      admin.post(`/api/admin/artisans/${me.id}/approve`, { version: me.version }),
      second.post(`/api/admin/artisans/${me.id}/reject`, {
        version: me.version,
        reason: 'Từ chối đồng thời',
      }),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    const loser = results.find((r) => r.status === 409);
    expect(loser.body.code).toBe('ALREADY_DECIDED');
    const final = (await client.get('/api/artisans/me')).body.accountStatus;
    expect(['active', 'rejected']).toContain(final);
    const winner = results.find((r) => r.status === 200).body;
    expect(winner.accountStatus).toBe(final);

    const another = await registerArtisan();
    const seen = (await another.client.get('/api/artisans/me')).body;
    await another.client.put('/api/artisans/me/registration', {
      ownerName: 'Đã sửa trong lúc BQL xem',
      phone: '0912345678',
      name: 'Vườn đã sửa',
      address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
      mainCategoryId: category.id,
    });
    const stale = await admin.post(`/api/admin/artisans/${seen.id}/approve`, {
      version: seen.version,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('PROFILE_CHANGED');
    expect((await another.client.get('/api/artisans/me')).body.accountStatus).toBe('pending');
  });

  it('NT-ART-01-5: minh chứng riêng tư chỉ BQL và chính hộ đọc được', async () => {
    const { client } = await registerArtisan();
    const me = (await client.get('/api/artisans/me')).body;
    const url = me.evidence[0].large;
    expect((await new Client(ctx.url).get(url)).status).toBe(404);
    const buyer = await makeBuyer(ctx);
    expect((await buyer.client.get(url)).status).toBe(404);
    const other = await makeArtisan(ctx, admin);
    expect((await other.client.get(url)).status).toBe(404);
    const owner = await client.get(url);
    expect(owner.status).toBe(200);
    expect(owner.headers.get('content-type')).toBe('image/webp');
    expect(owner.headers.get('cache-control')).toContain('no-store');
    expect((await admin.get(url)).status).toBe(200);
    // Không lộ qua trang công khai.
    const detail = await admin.get(`/api/admin/artisans/${me.id}`);
    expect(detail.body.evidence).toHaveLength(1);
    expect(
      (await new Client(ctx.url).get('/api/artisans')).body.items.every(
        (i) => !JSON.stringify(i).includes(me.evidence[0].id),
      ),
    ).toBe(true);
  });

  it('QT-ANH-02: tệp không phải ảnh đổi đuôi .jpg bị từ chối khi nộp hồ sơ và không tạo nhà vườn', async () => {
    const fake = {
      buffer: Buffer.from('đây không phải ảnh, chỉ là chữ'),
      name: 'anh-gia.jpg',
      type: 'image/jpeg',
    };
    const { client, result } = await registerArtisan({}, [fake]);
    expect(result.status).toBe(422);
    expect(JSON.stringify(result.body)).toContain('anh-gia.jpg');
    // Tài khoản thành viên vẫn còn, nhưng chưa có nhà vườn nào được tạo.
    const me = (await client.get('/api/auth/me')).body.user;
    expect(me.farm).toBeNull();
    expect((await client.get('/api/artisans/me')).status).toBe(403);
    const none = await registerArtisan({}, []);
    expect(none.result.status).toBe(422);
    expect(none.result.body.fields.files).toBeDefined();
  });

  it('KT-03: đổi mật khẩu hủy các phiên khác, giữ phiên hiện tại', async () => {
    const buyer = await makeBuyer(ctx);
    const secondDevice = new Client(ctx.url);
    await secondDevice.login(buyer.email);
    const changed = await buyer.client.post('/api/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: 'MatKhauMoi456',
    });
    expect(changed.status).toBe(204);
    expect((await secondDevice.get('/api/notifications')).status).toBe(401);
    expect((await buyer.client.get('/api/notifications')).status).toBe(200);
    const wrongCurrent = await buyer.client.post('/api/auth/change-password', {
      currentPassword: 'khong-dung1',
      newPassword: 'MatKhauMoi789',
    });
    expect(wrongCurrent.status).toBe(422);
    expect(wrongCurrent.body.fields.currentPassword).toBeDefined();
  });
});
