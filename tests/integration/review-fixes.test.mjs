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
  verifyEmailDirectly,
  uniq,
} from './helpers.mjs';

describe('Bảo mật phiên, tìm kiếm LIKE, khóa minh chứng và dữ liệu trang chủ', () => {
  let ctx;
  let admin;

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
  });

  afterAll(async () => ctx?.close());

  it('cookie phiên chứa chuỗi percent-encoding hỏng fail-closed và không chặn trang công khai', async () => {
    const me = await fetch(`${ctx.url}/api/auth/me`, {
      headers: { Cookie: 'vb_session=%E0%A4%A' },
    });
    expect(me.status).toBe(200);
    expect((await me.json()).user).toBeNull();

    const guarded = await fetch(`${ctx.url}/api/quotation-requests`, {
      headers: { Cookie: 'vb_session=%E0%A4%A' },
    });
    expect(guarded.status).toBe(401);

    const home = await fetch(`${ctx.url}/api/home`, {
      headers: { Cookie: 'vb_session=%E0%A4%A' },
    });
    expect(home.status).toBe(200);
  });

  it('đổi mật khẩu thu hồi phiên cũ và cấp cookie phiên mới hoạt động ngay', async () => {
    const buyer = await makeBuyer(ctx, 'rotate');
    const login = await fetch(`${ctx.url}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-vcraft-request': '1' },
      body: JSON.stringify({ email: buyer.email, password: PASSWORD }),
    });
    expect(login.status).toBe(200);
    const oldCookie = login.headers.get('set-cookie').split(';')[0];

    const changed = await fetch(`${ctx.url}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vcraft-request': '1',
        Cookie: oldCookie,
      },
      body: JSON.stringify({ currentPassword: PASSWORD, newPassword: 'NewPassword99' }),
    });
    expect(changed.status).toBe(204);
    const rotatedCookie = changed.headers.get('set-cookie')?.split(';')[0];
    expect(rotatedCookie).toBeTruthy();
    expect(rotatedCookie).not.toBe(oldCookie);

    const oldGuardedRes = await fetch(`${ctx.url}/api/quotation-requests`, {
      headers: { Cookie: oldCookie },
    });
    expect(oldGuardedRes.status).toBe(401);

    const oldMeRes = await fetch(`${ctx.url}/api/auth/me`, {
      headers: { Cookie: oldCookie },
    });
    expect(oldMeRes.status).toBe(200);
    expect((await oldMeRes.json()).user).toBeNull();

    const newSessionRes = await fetch(`${ctx.url}/api/auth/me`, {
      headers: { Cookie: rotatedCookie },
    });
    expect(newSessionRes.status).toBe(200);
    expect((await newSessionRes.json()).user.email).toBe(buyer.email);
  });

  it('ký tự đại diện % và _ trong tham số tìm kiếm q không khớp toàn bộ dữ liệu', async () => {
    await makeArtisan(ctx, admin, { name: 'Vườn escape ' + uniq('esc') });
    await makeBuyer(ctx, 'esc');

    const anon = new Client(ctx.url);
    for (const q of ['%', '_']) {
      expect((await anon.get(`/api/artisans?q=${encodeURIComponent(q)}`)).body.total).toBe(0);
      expect((await anon.get(`/api/products?q=${encodeURIComponent(q)}`)).body.total).toBe(0);
      expect((await admin.get(`/api/admin/accounts?q=${encodeURIComponent(q)}`)).body.total).toBe(
        0,
      );
      expect((await admin.get(`/api/admin/artisans?q=${encodeURIComponent(q)}`)).body.total).toBe(
        0,
      );
    }
  });

  it('thêm hoặc xóa ảnh minh chứng giữ khóa hồ sơ và tăng version tránh duyệt nhầm trạng thái cũ', async () => {
    const email = `${uniq('ev')}@test.example`;
    const categories = (await new Client(ctx.url).get('/api/categories')).body;
    const grower = new Client(ctx.url);
    expect(
      (
        await grower.post('/api/auth/register', {
          email,
          password: PASSWORD,
          fullName: 'Chủ hộ kiểm tra khóa',
          privacyConsent: true,
        })
      ).status,
    ).toBe(201);
    await verifyEmailDirectly(ctx, email);
    const reg = await grower.request('POST', '/api/artisans/apply', {
      form: formWith(
        {
          ownerName: 'Chủ hộ kiểm tra khóa',
          phone: '0912345678',
          name: `Vườn minh chứng ${uniq('mc')}`,
          address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
          mainCategoryId: categories[0].id,
        },
        [await jpeg('ev1.jpg', { width: 400, height: 300 })],
      ),
    });
    expect(reg.status).toBe(201);

    const me1 = (await grower.get('/api/artisans/me')).body;

    const added = await grower.request('POST', '/api/media', {
      form: formWith({ ownerType: 'artisan-evidence', ownerId: me1.id }, [
        await jpeg('ev2.jpg', { width: 400, height: 300 }),
      ]),
    });
    expect(added.status).toBe(201);

    const me2 = (await grower.get('/api/artisans/me')).body;
    expect(me2.version).toBe(me1.version + 1);
    expect(me2.evidence).toHaveLength(2);

    const staleApprove = await admin.post(`/api/admin/artisans/${me1.id}/approve`, {
      version: me1.version,
    });
    expect(staleApprove.status).toBe(409);
    expect(staleApprove.body.code).toBe('PROFILE_CHANGED');

    const removed = await grower.delete(`/api/media/${added.body.saved[0].id}`);
    expect(removed.status).toBe(204);

    const me3 = (await grower.get('/api/artisans/me')).body;
    expect(me3.version).toBe(me2.version + 1);
    expect(me3.evidence).toHaveLength(1);
  });

  it('GET /api/home trả Cache-Control, featuredArtisan và thông tin tóm tắt cho từng lô', async () => {
    await makeArtisan(ctx, admin, { name: 'Vườn trang chủ ' + uniq('hm') });
    const res = await fetch(`${ctx.url}/api/home`);
    expect(res.status).toBe(200);
    const cache = res.headers.get('cache-control') ?? '';
    expect(cache).toContain('public');
    expect(cache).toContain('max-age=15');
    expect(cache).toContain('stale-while-revalidate=60');

    const body = await res.json();
    expect(body).toHaveProperty('featuredArtisan');
    if (body.featuredArtisan) {
      expect(body.featuredArtisan).toMatchObject({
        slug: expect.any(String),
        name: expect.any(String),
        story: expect.any(String),
      });
    }
    expect(body.batches.length).toBeGreaterThan(0);
    for (const batch of body.batches) {
      expect(batch).toHaveProperty('startDate');
      expect(batch).toHaveProperty('expectedHarvestOn');
      expect(batch).toHaveProperty('closedAt');
      expect(batch.artisan).toMatchObject({
        slug: expect.any(String),
        name: expect.any(String),
      });
    }
  });
});
