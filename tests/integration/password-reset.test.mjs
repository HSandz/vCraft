import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, adminClient, boot, makeBuyer, PASSWORD, uniq } from './helpers.mjs';
import {
  PasswordResetToken,
  RateLimitBucket,
} from '../../apps/api/dist/modules/auth/password-reset.entity.js';
import { Account } from '../../apps/api/dist/modules/auth/account.entity.js';
import { Session } from '../../apps/api/dist/modules/auth/session.entity.js';

/**
 * QT-TK-08 (Tùy chọn): quên mật khẩu qua email. Chưa có tiêu chí NT trong SRS; các ca dưới đây là tiêu chí
 * nghiệm thu của nhóm, ghi tại docs/features/auth.md. Thư được ghi bằng bộ gửi thư giả trong bộ nhớ.
 */
describe('Đặt lại mật khẩu qua email (QT-TK-08)', () => {
  let ctx;
  let admin;
  const sha = (value) => createHash('sha256').update(value).digest('hex');
  const anon = () => new Client(ctx.url, '192.0.2.42');
  const request = (email, client = anon(), options) =>
    client.post('/api/auth/password-reset/request', { email }, options);
  const confirm = (token, newPassword = 'MatKhauMoi123', client = anon()) =>
    client.post('/api/auth/password-reset/confirm', { token, newPassword });
  const lastLink = () => ctx.mail.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? null;
  const tokenOf = (link) => new URL(link).searchParams.get('token');
  /** Xin mã cho một email và trả mã trong thư vừa gửi. */
  const issue = async (email) => {
    const before = ctx.mail.length;
    expect((await request(email)).status).toBe(202);
    expect(ctx.mail.length).toBe(before + 1);
    return tokenOf(lastLink());
  };
  const newBuyer = async () => {
    const buyer = await makeBuyer(ctx, 'rs');
    return buyer;
  };
  const resetBuckets = () => ctx.database.getRepository(RateLimitBucket).clear();

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
  });
  afterAll(async () => ctx?.close());

  it('trạng thái: bật khi có SMTP; khi chưa cấu hình thì yêu cầu bị từ chối 503 và không ghi gì', async () => {
    expect((await anon().get('/api/auth/password-reset/status')).body).toEqual({
      emailEnabled: true,
    });
    const bare = await boot({ mail: false });
    try {
      const client = new Client(bare.url);
      expect((await client.get('/api/auth/password-reset/status')).body).toEqual({
        emailEnabled: false,
      });
      const buyer = await makeBuyer(bare, 'nm');
      const refused = await client.post('/api/auth/password-reset/request', { email: buyer.email });
      expect(refused.status).toBe(503);
      expect(refused.body.code).toBe('EMAIL_NOT_CONFIGURED');
      expect(bare.mail).toHaveLength(0);
      const account = await bare.database
        .getRepository(Account)
        .findOneByOrFail({ email: buyer.email });
      expect(
        await bare.database.getRepository(PasswordResetToken).countBy({ accountId: account.id }),
      ).toBe(0);
    } finally {
      await bare.close();
    }
  });

  it('email không tồn tại, email tồn tại, tài khoản tạm khóa và BQL: cùng một phản hồi; chỉ tài khoản hợp lệ nhận thư', async () => {
    await resetBuckets();
    const buyer = await newBuyer();
    const suspended = await newBuyer();
    const accountOf = (email) => ctx.database.getRepository(Account).findOneByOrFail({ email });
    expect(
      (
        await admin.post(`/api/admin/accounts/${(await accountOf(suspended.email)).id}/suspend`, {
          reason: 'Thử tạm khóa',
        })
      ).status,
    ).toBe(200);
    const before = ctx.mail.length;
    const responses = [];
    for (const email of [
      `khong-co-${uniq()}@test.example`,
      buyer.email,
      suspended.email,
      'quantri-test@vbloom.example',
    ]) {
      const result = await request(email);
      responses.push({ status: result.status, body: result.body });
    }
    expect(new Set(responses.map((r) => JSON.stringify(r))).size).toBe(1);
    expect(responses[0].status).toBe(202);
    expect(JSON.stringify(responses[0].body)).not.toMatch(
      /không tồn tại|không có tài khoản|đã khóa/i,
    );
    // Chỉ khách mua hợp lệ có thư và có mã; tạm khóa, BQL và email lạ thì không.
    expect(ctx.mail.length).toBe(before + 1);
    expect(ctx.mail.at(-1).to).toBe(buyer.email);
    const count = async (email) =>
      ctx.database
        .getRepository(PasswordResetToken)
        .countBy({ accountId: (await accountOf(email)).id });
    expect(await count(buyer.email)).toBe(1);
    expect(await count(suspended.email)).toBe(0);
    expect(await count('quantri-test@vbloom.example')).toBe(0);
    // Email dạng khác (hoa thường, khoảng trắng) vẫn là cùng tài khoản.
    const again = await request(`  ${buyer.email.toUpperCase()} `);
    expect(again.status).toBe(202);
    expect(ctx.mail.at(-1).to).toBe(buyer.email);
    // Định dạng sai: 422 như mọi form, không phải lộ thông tin tài khoản.
    expect((await request('khong-phai-email')).status).toBe(422);
    expect((await anon().post('/api/auth/password-reset/request', {})).status).toBe(422);
  });

  it('mã: 32 byte ngẫu nhiên, chỉ lưu SHA-256, sống 30 phút; liên kết dùng địa chỉ cấu hình, không dùng header Host', async () => {
    await resetBuckets();
    const buyer = await newBuyer();
    const response = await request(buyer.email, anon(), {
      headers: { 'X-Forwarded-Host': 'evil.example', 'X-Forwarded-Proto': 'http' },
    });
    expect(response.status).toBe(202);
    const mail = ctx.mail.at(-1);
    const link = lastLink();
    expect(link.startsWith('https://vbloom.example/dat-lai-mat-khau?token=')).toBe(true);
    expect(mail.text + mail.html).not.toContain('evil.example');
    const token = tokenOf(link);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 byte base64url
    const account = await ctx.database
      .getRepository(Account)
      .findOneByOrFail({ email: buyer.email });
    const rows = await ctx.database
      .getRepository(PasswordResetToken)
      .findBy({ accountId: account.id });
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(sha(token));
    expect(JSON.stringify(rows[0])).not.toContain(token);
    expect(rows[0].expiresAt.getTime() - ctx.clock.now().getTime()).toBe(30 * 60 * 1000);
    expect(rows[0].usedAt).toBeNull();
    expect(mail.subject).toMatch(/đặt lại mật khẩu/i);
    expect(mail.text).toMatch(/30 phút/);
  });

  it('đặt lại thành công: mật khẩu mới dùng được, cũ hết dùng, mọi phiên bị đóng, khóa đăng nhập sai được gỡ', async () => {
    await resetBuckets();
    const buyer = await newBuyer();
    const second = new Client(ctx.url);
    await second.login(buyer.email);
    expect((await buyer.client.get('/api/quotation-requests')).status).toBe(200);
    expect((await second.get('/api/quotation-requests')).status).toBe(200);
    for (let i = 0; i < 5; i++)
      await anon().post('/api/auth/login', { email: buyer.email, password: 'sai-mat-khau-1' });
    expect(
      (await anon().post('/api/auth/login', { email: buyer.email, password: PASSWORD })).status,
    ).toBe(429);
    const token = await issue(buyer.email);
    const done = await confirm(token, 'MatKhauMoi123');
    expect(done.status).toBe(204);
    // Mọi phiên cũ bị hủy.
    expect((await buyer.client.get('/api/quotation-requests')).status).toBe(401);
    expect((await second.get('/api/quotation-requests')).status).toBe(401);
    const account = await ctx.database
      .getRepository(Account)
      .findOneByOrFail({ email: buyer.email });
    expect(await ctx.database.getRepository(Session).countBy({ accountId: account.id })).toBe(0);
    expect(account.lockedUntil).toBeNull();
    expect(
      (
        await new Client(ctx.url).post('/api/auth/login', {
          email: buyer.email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(401);
    const login = await new Client(ctx.url).post('/api/auth/login', {
      email: buyer.email,
      password: 'MatKhauMoi123',
    });
    expect(login.status).toBe(200);
    expect(account.passwordHash).not.toContain('MatKhauMoi123');
  });

  it('luật mật khẩu 8 ký tự có chữ và số (QĐ-14): mật khẩu yếu bị từ chối 422 và mã vẫn dùng được', async () => {
    await resetBuckets();
    const buyer = await newBuyer();
    const token = await issue(buyer.email);
    for (const weak of ['', 'ngan1', 'chiconchu', '12345678', 'a'.repeat(129) + '1']) {
      const result = await confirm(token, weak);
      expect(result.status, weak).toBe(422);
      expect(result.body.fields.newPassword).toBeDefined();
    }
    expect((await confirm(token, 'Tam8kyTu1')).status).toBe(204);
  });

  it('mã hết hạn, mã đã dùng, mã bị thay, mã sai và thiếu: cùng một lỗi, không đổi mật khẩu', async () => {
    await resetBuckets();
    const buyer = await newBuyer();
    const invalid = async (token, newPassword = 'MatKhauMoi123') => {
      const result = await confirm(token, newPassword);
      expect(result.status).toBe(400);
      expect(result.body.code).toBe('RESET_TOKEN_INVALID');
      return result.body;
    };
    // Hết hạn: còn một phút thì dùng được, đúng 30 phút thì không.
    const expiring = await issue(buyer.email);
    ctx.clock.advance(29 * 60 * 1000 + 59_000);
    ctx.clock.advance(1000);
    const expired = await invalid(expiring);
    // Đã dùng: lần hai bị từ chối, mật khẩu giữ nguyên bản đầu.
    const first = await issue(buyer.email);
    expect((await confirm(first, 'LanDau12345')).status).toBe(204);
    const reused = await invalid(first, 'LanHai12345');
    expect(
      (await anon().post('/api/auth/login', { email: buyer.email, password: 'LanDau12345' }))
        .status,
    ).toBe(200);
    expect(
      (await anon().post('/api/auth/login', { email: buyer.email, password: 'LanHai12345' }))
        .status,
    ).toBe(401);
    // Bị thay: yêu cầu mới làm mã cũ vô hiệu, mã mới dùng được.
    await resetBuckets();
    const old = await issue(buyer.email);
    const fresh = await issue(buyer.email);
    expect(fresh).not.toBe(old);
    const replaced = await invalid(old);
    expect(
      await ctx.database.getRepository(PasswordResetToken).countBy({ tokenHash: sha(old) }),
    ).toBe(0);
    expect((await confirm(fresh, 'MaMoiDung123')).status).toBe(204);
    // Mã sai, mã ngắn.
    const wrong = await invalid('x'.repeat(43));
    expect(new Set([expired.message, reused.message, replaced.message, wrong.message]).size).toBe(
      1,
    );
    expect((await confirm('ngan')).status).toBe(422);
    expect(
      (await anon().post('/api/auth/password-reset/confirm', { newPassword: 'MatKhauMoi123' }))
        .status,
    ).toBe(422);
  });

  it('tạm khóa sau khi xin mã: mã không dùng được cho tới khi mở khóa; hai lần dùng đồng thời chỉ một thành công', async () => {
    await resetBuckets();
    const buyer = await newBuyer();
    const id = (await ctx.database.getRepository(Account).findOneByOrFail({ email: buyer.email }))
      .id;
    const token = await issue(buyer.email);
    await admin.post(`/api/admin/accounts/${id}/suspend`, { reason: 'Thử tạm khóa' });
    const blocked = await confirm(token);
    expect(blocked.status).toBe(400);
    expect(
      (await anon().post('/api/auth/login', { email: buyer.email, password: PASSWORD })).status,
    ).toBe(403);
    await admin.post(`/api/admin/accounts/${id}/unsuspend`);
    const racing = await Promise.all([
      confirm(token, 'SongSong123'),
      confirm(token, 'SongSong456'),
    ]);
    expect(racing.map((r) => r.status).sort()).toEqual([204, 400]);
    const winner = racing[0].status === 204 ? 'SongSong123' : 'SongSong456';
    expect(
      (await anon().post('/api/auth/login', { email: buyer.email, password: winner })).status,
    ).toBe(200);
  });

  it('giới hạn theo email: 3 lần mỗi giờ kể cả email không tồn tại và dạng viết khác; hết cửa sổ thì dùng lại được', async () => {
    await resetBuckets();
    const known = await newBuyer();
    const unknown = `khong-co-${uniq()}@test.example`;
    for (const email of [known.email, unknown]) {
      for (let i = 0; i < 3; i++) expect((await request(email)).status).toBe(202);
      const blocked = await request(email.toUpperCase());
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');
    }
    // Phản hồi bị chặn giống nhau cho email có và không có tài khoản: không lộ tồn tại.
    const a = await request(known.email);
    const b = await request(unknown);
    expect([a.status, JSON.stringify(a.body)]).toEqual([b.status, JSON.stringify(b.body)]);
    const mailsBefore = ctx.mail.length;
    await request(known.email);
    expect(ctx.mail.length).toBe(mailsBefore);
    // Email khác không bị ảnh hưởng.
    expect((await request((await newBuyer()).email)).status).toBe(202);
    // Hết cửa sổ một giờ thì được yêu cầu lại.
    ctx.clock.advance(61 * 60 * 1000);
    expect((await request(known.email)).status).toBe(202);
  });

  it('giới hạn theo IP: 20 lần mỗi giờ cho mọi email; yêu cầu đồng thời không lọt qua giới hạn', async () => {
    await resetBuckets();
    const results = [];
    for (let i = 0; i < 21; i++) results.push((await request(`ip-${uniq()}@test.example`)).status);
    expect(results.slice(0, 20).every((s) => s === 202)).toBe(true);
    expect(results[20]).toBe(429);
    await resetBuckets();
    const email = `dong-thoi-${uniq()}@test.example`;
    const racing = await Promise.all(Array.from({ length: 8 }, () => request(email)));
    expect(racing.filter((r) => r.status === 202)).toHaveLength(3);
    expect(racing.filter((r) => r.status === 429)).toHaveLength(5);
  });

  it('giới hạn lưu trong CSDL: không lưu email hay IP dạng rõ và vẫn giữ khi dịch vụ khởi động lại', async () => {
    await resetBuckets();
    const email = `luu-${uniq()}@test.example`;
    for (let i = 0; i < 3; i++) await request(email);
    const keys = (await ctx.database.getRepository(RateLimitBucket).find()).map((b) => b.key);
    expect(keys).toContain(sha(`email:${email}`));
    expect(keys.every((k) => /^[0-9a-f]{64}$/.test(k))).toBe(true);
    expect(JSON.stringify(keys)).not.toContain(email);
    // Một tiến trình API khác (mô phỏng Render khởi động lại): bộ đếm còn nguyên vì nằm trong CSDL.
    const restarted = await boot();
    try {
      const blocked = await new Client(restarted.url).post('/api/auth/password-reset/request', {
        email,
      });
      expect(blocked.status).toBe(429);
    } finally {
      await restarted.close();
    }
  });

  it('gửi thư lỗi không làm lộ gì: vẫn 202, không văng lỗi, và yêu cầu kế tiếp vẫn đặt lại được', async () => {
    await resetBuckets();
    const buyer = await newBuyer();
    ctx.mailControl.fail = true;
    try {
      const result = await request(buyer.email);
      expect(result.status).toBe(202);
    } finally {
      ctx.mailControl.fail = false;
    }
    await resetBuckets();
    const token = await issue(buyer.email);
    expect((await confirm(token, 'SauKhiLoi123')).status).toBe(204);
  });
});
