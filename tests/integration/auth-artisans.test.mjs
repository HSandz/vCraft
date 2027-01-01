import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  addStaff,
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
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import { totp } from '../../apps/api/dist/modules/auth/factor-crypto.js';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const decode32 = (secret) =>
  Buffer.from(
    (
      [...secret]
        .map((c) => BASE32.indexOf(c).toString(2).padStart(5, '0'))
        .join('')
        .match(/.{8}/g) ?? []
    ).map((byte) => parseInt(byte, 2)),
  );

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

  const failLogin = (ip, email, count = 1) =>
    Promise.all(
      Array.from({ length: count }, () =>
        new Client(ctx.url, ip).post('/api/auth/login', { email, password: 'Sai12345' }),
      ),
    );

  it('QT-TK-03: đăng nhập sai không tiết lộ email có tồn tại', async () => {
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
    expect(unknown.body.code).toBe(wrong.body.code);
  });

  it('QT-TK-06: sai 5 lần chỉ chặn đúng cặp (tài khoản, IP); IP khác và tài khoản khác vẫn đăng nhập được', async () => {
    const victim = await makeBuyer(ctx);
    const other = await makeBuyer(ctx);
    const attacker = '198.51.100.10';
    for (let i = 0; i < 5; i++) {
      expect((await failLogin(attacker, victim.email))[0].status).toBe(401);
    }
    const blocked = await new Client(ctx.url, attacker).post('/api/auth/login', {
      email: victim.email,
      password: PASSWORD,
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('TOO_MANY_ATTEMPTS');
    // Chủ tài khoản từ IP khác không bị khóa lây (chống khóa tài khoản để gây gián đoạn).
    expect(
      (
        await new Client(ctx.url, '198.51.100.11').post('/api/auth/login', {
          email: victim.email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);
    // IP bị chặn vẫn đăng nhập được tài khoản khác.
    expect(
      (
        await new Client(ctx.url, attacker).post('/api/auth/login', {
          email: other.email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);
    // Email không tồn tại cũng bị chặn theo cách giống hệt, nên 429 không tiết lộ tài khoản.
    for (let i = 0; i < 5; i++) await failLogin(attacker, 'khong-co-2@test.example');
    const ghost = await new Client(ctx.url, attacker).post('/api/auth/login', {
      email: 'khong-co-2@test.example',
      password: PASSWORD,
    });
    expect(ghost.status).toBe(429);
    // Hết cửa sổ 15 phút thì được thử lại.
    ctx.clock.advance(15 * 60_000 + 1000);
    expect(
      (
        await new Client(ctx.url, attacker).post('/api/auth/login', {
          email: victim.email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);
  });

  it('QT-TK-06: đăng nhập đúng xóa bộ đếm sai của IP đó; trần theo tài khoản chặn đoán mật khẩu phân tán', async () => {
    const buyer = await makeBuyer(ctx);
    const ip = '198.51.100.20';
    await failLogin(ip, buyer.email, 4);
    expect(
      (
        await new Client(ctx.url, ip).post('/api/auth/login', {
          email: buyer.email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);
    await failLogin(ip, buyer.email, 4);
    expect(
      (
        await new Client(ctx.url, ip).post('/api/auth/login', {
          email: buyer.email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);
    // 10 IP x 5 lần sai = 50 lần: mỗi IP chưa vượt hạn mức riêng nhưng tài khoản chạm trần chung.
    for (let n = 0; n < 10; n++) await failLogin(`198.51.100.${100 + n}`, buyer.email, 5);
    const ceiling = await new Client(ctx.url, '198.51.100.200').post('/api/auth/login', {
      email: buyer.email,
      password: PASSWORD,
    });
    expect(ceiling.status).toBe(429);
    ctx.clock.advance(15 * 60_000 + 1000);
    expect(
      (
        await new Client(ctx.url, '198.51.100.200').post('/api/auth/login', {
          email: buyer.email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);
  });

  it('KT-03: đổi mật khẩu giới hạn 10 lần mỗi 15 phút theo tài khoản', async () => {
    const buyer = await makeBuyer(ctx);
    for (let i = 0; i < 10; i++) {
      const wrong = await buyer.client.post('/api/auth/change-password', {
        currentPassword: 'khong-dung1',
        newPassword: 'MatKhauMoi789',
      });
      expect(wrong.status).toBe(422);
    }
    const limited = await buyer.client.post('/api/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: 'MatKhauMoi789',
    });
    expect(limited.status).toBe(429);
    // Đăng nhập lại từ thiết bị khác cũng không vượt được hạn mức của tài khoản.
    const second = new Client(ctx.url);
    await second.login(buyer.email);
    expect(
      (
        await second.post('/api/auth/change-password', {
          currentPassword: PASSWORD,
          newPassword: 'MatKhauMoi789',
        })
      ).status,
    ).toBe(429);
    ctx.clock.advance(15 * 60_000 + 1000);
    expect(
      (
        await buyer.client.post('/api/auth/change-password', {
          currentPassword: PASSWORD,
          newPassword: 'MatKhauMoi789',
        })
      ).status,
    ).toBe(204);
  });

  it('QT-TK-08: BQL đặt lại mật khẩu tạm phải qua xác thực hai bước như khi tạo tài khoản nội bộ', async () => {
    const email = `${uniq('sa')}@test.example`;
    await ctx.database.transaction((manager) =>
      ctx.app.get(AuthService).createAccount(manager, {
        role: 'super_admin',
        email,
        fullName: 'Quản trị thử 2FA',
        phone: '0911111111',
        password: PASSWORD,
        status: 'active',
      }),
    );
    const boss = new Client(ctx.url);
    await boss.login(email);
    const target = await makeBuyer(ctx);
    const path = `/api/admin/accounts/${target.id}/reset-password`;

    // Chưa bật xác thực hai bước: bị từ chối, mật khẩu cũ và phiên cũ còn nguyên.
    const denied = await boss.post(path);
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await target.client.get('/api/notifications')).status).toBe(200);

    const setup = await boss.post('/api/auth/2fa/setup', { password: PASSWORD });
    const secret = decode32(setup.body.secret);
    const counter = () => Math.floor(ctx.clock.now().getTime() / 30000);
    expect(
      (await boss.post('/api/auth/2fa/enable', { code: totp(secret, counter()) })).status,
    ).toBe(201);
    // Phiên mới (chưa xác thực lại) vẫn bị chặn; phiên đã xác thực thì qua.
    const fresh = new Client(ctx.url);
    await fresh.login(email);
    expect((await fresh.post(path)).body.code).toBe('TWO_FACTOR_REQUIRED');
    const ok = await boss.post(path);
    expect(ok.status).toBe(200);
    expect(ok.body.temporaryPassword).toBeTypeOf('string');
    expect((await target.client.get('/api/notifications')).status).toBe(401);
    await new Client(ctx.url).login(target.email, ok.body.temporaryPassword);
    // Quá 10 phút sau lần xác thực, phải xác thực lại.
    ctx.clock.advance(11 * 60_000);
    expect((await boss.post(path)).body.code).toBe('TWO_FACTOR_REQUIRED');
    // Thành viên thường vẫn không gọi được.
    expect((await (await makeBuyer(ctx)).client.post(path)).status).toBe(403);
  });

  it('danh sách hồ sơ nhà vườn đếm theo trạng thái theo từ khóa, không theo trạng thái đang chọn', async () => {
    const name = `Đếm ${uniq()}`;
    const first = await registerArtisan({ name: `${name} một` });
    await registerArtisan({ name: `${name} hai` });
    const me = (await first.client.get('/api/artisans/me')).body;
    await admin.post(`/api/admin/artisans/${me.id}/approve`, { version: me.version });
    const list = async (status = '') =>
      (await admin.get(`/api/admin/artisans?q=${encodeURIComponent(name)}&status=${status}`)).body;

    const all = await list();
    expect(all.statusCounts).toEqual({ pending: 1, active: 1, rejected: 0, suspended: 0 });
    expect(Object.values(all.statusCounts).reduce((a, b) => a + b, 0)).toBe(all.total);
    const active = await list('active');
    expect(active.total).toBe(1);
    expect(active.statusCounts).toEqual(all.statusCounts);
    expect((await list('suspended')).statusCounts).toEqual(all.statusCounts);
    // Ô tìm nhận cả email của chủ hộ.
    const email = all.items.find((item) => item.id === me.id).email;
    const byEmail = (await admin.get(`/api/admin/artisans?q=${encodeURIComponent(email)}`)).body;
    expect(byEmail.items.map((item) => item.id)).toEqual([me.id]);
    // Nhà vườn và khách mua không đọc được danh sách này.
    for (const who of [first.client, (await makeBuyer(ctx)).client]) {
      expect((await who.get('/api/admin/artisans')).status).toBe(403);
    }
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
    // Mốc nộp hồ sơ chỉ có ở hồ sơ của chính chủ hộ và không đổi khi bị từ chối.
    expect(Number.isNaN(Date.parse(seen.submittedAt))).toBe(false);
    expect(seen.submittedAt).toBe(me.submittedAt);
    expect(seen.review.reviewedAt).toBeTruthy();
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
    // Mỗi hồ sơ trong hàng chờ phải kèm trạng thái để màn duyệt hiển thị đúng nhãn.
    expect(queue.body.items.every((i) => i.status === 'pending')).toBe(true);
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

  // Đặt cuối bộ: kéo đồng hồ giả đi 30 ngày làm hết hạn mọi phiên khác của tệp này.
  it('KT-03: phiên hết hạn tuyệt đối sau 30 ngày dù vẫn hoạt động liên tục', async () => {
    const buyer = await makeBuyer(ctx);
    const day = 24 * 60 * 60_000;
    for (let elapsed = 1; elapsed <= 29; elapsed++) {
      ctx.clock.advance(day - 60 * 60_000);
      expect((await buyer.client.get('/api/auth/me')).body.user).not.toBeNull();
      ctx.clock.advance(60 * 60_000);
      expect((await buyer.client.get('/api/auth/me')).body.user).not.toBeNull();
    }
    // Ngày thứ 30 sắp đến: phiên vẫn dùng được; vượt 30 ngày kể từ lúc cấp thì mất dù hoạt động liên tục.
    ctx.clock.advance(day - 60 * 60_000);
    expect((await buyer.client.get('/api/auth/me')).body.user).not.toBeNull();
    ctx.clock.advance(2 * 60 * 60_000);
    expect((await buyer.client.get('/api/auth/me')).body.user).toBeNull();
    expect((await buyer.client.get('/api/notifications')).status).toBe(401);
    const again = new Client(ctx.url);
    await again.login(buyer.email);
    expect((await again.get('/api/notifications')).status).toBe(200);
    // Việc dọn nền xóa phiên đã quá hạn tuyệt đối.
    await ctx.sweep({ maintenance: true });
    const rows = await ctx.database.query(
      'SELECT count(*)::int AS n FROM sessions WHERE "accountId" = $1',
      [buyer.id],
    );
    expect(rows[0].n).toBe(1);
  });

  it('nhờ liên hệ đúng hồ sơ và đúng quyền, không nhận nội dung tự do, gửi lặp không tạo thêm thông báo', async () => {
    const ops = await adminClient(ctx);
    const garden = await makeArtisan(ctx, ops);
    const colleague = await makeBuyer(ctx, 'staffcontact');
    await addStaff(garden, colleague.email);
    const request = (client, topic, key = randomUUID()) =>
      client.post(
        '/api/auth/me/contact-request',
        { topic },
        { headers: { 'Idempotency-Key': key } },
      );
    expect((await request(garden.client, 'suspended_farm')).status).toBe(409);
    expect(
      (
        await ops.post(`/api/admin/artisans/${garden.profileId}/suspend`, {
          reason: 'Cần đối chiếu hồ sơ vườn',
        })
      ).status,
    ).toBe(200);
    expect((await request(colleague.client, 'suspended_farm')).status).toBe(403);
    expect((await request(garden.client, 'suspended_farm')).status).toBe(200);
    expect((await request(ops, 'privacy')).status).toBe(403);
    expect((await request(colleague.client, 'other')).status).toBe(422);
    const key = randomUUID();
    expect((await request(colleague.client, 'privacy', key)).body).toMatchObject({ sent: true });
    expect((await request(colleague.client, 'privacy', key)).status).toBe(200);
    const notices = (await ops.get('/api/notifications?review=1&pageSize=50')).body.items;
    const personal = notices.filter((n) => n.link === `/quan-tri/tai-khoan?ma=${colleague.id}`);
    expect(personal).toHaveLength(1);
    expect(personal[0].type).toBe('account.privacy_contact');
    expect(JSON.stringify(personal)).not.toContain(colleague.email);
    expect(notices).toContainEqual(
      expect.objectContaining({
        type: 'artisan.contact_requested',
        link: `/quan-tri/duyet-nha-vuon/${garden.profileId}`,
      }),
    );
    const api = `/api/admin/accounts?id=${colleague.id}`;
    expect((await ops.get(api)).body).toMatchObject({ total: 1, items: [{ id: colleague.id }] });
    expect((await garden.client.get(api)).status).toBe(403);
  });
});
