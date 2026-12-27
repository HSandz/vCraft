import { Batch } from '../../apps/api/dist/modules/traceability/traceability.entities.js';
import { createHash, randomUUID } from 'node:crypto';
import { stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Account } from '../../apps/api/dist/modules/auth/account.entity.js';
import { Session } from '../../apps/api/dist/modules/auth/session.entity.js';
import { Product } from '../../apps/api/dist/modules/catalog/catalog.entities.js';
import { Order } from '../../apps/api/dist/modules/orders/order.entities.js';
import { QuotationRequest } from '../../apps/api/dist/modules/quotations/quotation.entities.js';
import { MediaService } from '../../apps/api/dist/modules/media/media.service.js';
import {
  Client,
  PASSWORD,
  adminClient,
  boot,
  day,
  draftBody,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  uniq,
} from './helpers.mjs';

describe('Nền tảng thương mại trên PostgreSQL', () => {
  let ctx, admin, garden, otherGarden, category;
  const rfqs = '/api/quotation-requests';

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    garden = await makeArtisan(ctx, admin, {
      name: 'Vườn Ông Lâm',
      productName: 'Hoa cúc pha lê vàng',
    });
    otherGarden = await makeArtisan(ctx, admin, { name: 'Vườn chị Đào' });
    category = garden.product.categoryId;
    await ctx.database
      .getRepository(Product)
      .update(garden.product.id, { seasonMonths: [2, 10], unit: 'cay' });
  });
  afterAll(async () => ctx?.close());

  const register = async () => {
    const buyer = new Client(ctx.url);
    const email = `${uniq('phan0')}@test.example`;
    const result = await buyer.post('/api/auth/register', {
      email,
      password: PASSWORD,
      phone: '0912345678',
      fullName: 'Người mua mới',
      privacyConsent: true,
    });
    expect(result.status).toBe(201);
    return { buyer, email, user: result.body.user, headers: result.headers };
  };

  async function draft(client, fields = {}) {
    const result = await client.post(
      rfqs,
      draftBody(ctx, category, {
        scope: 'targeted',
        targetArtisanSlug: garden.slug,
        ...fields,
      }),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return result.body;
  }

  function tokenFor(email) {
    const message = ctx.mail.findLast(
      (item) => item.to === email && item.subject.startsWith('Xác minh'),
    );
    return new URLSearchParams(new URL(message.text.match(/https?:\/\/\S+/)[0]).hash.slice(1)).get(
      'token',
    );
  }

  it('xác minh một lần, thay mã khi gửi lại và từ chối gửi RFQ trước khi xác minh', async () => {
    const { buyer, email, user, headers } = await register();
    expect(headers.get('set-cookie')).toContain('Max-Age=86400');
    expect(user.emailVerifiedAt).toBeNull();
    const saved = await draft(buyer, { unit: 'cay', referenceProductId: garden.product.id });
    const route = `${rfqs}/${saved.id}/send`;
    expect(await buyer.post(route)).toMatchObject({
      status: 403,
      body: { code: 'EMAIL_NOT_VERIFIED' },
    });
    const oldToken = tokenFor(email);
    const [row] = await ctx.database.query(
      'SELECT * FROM email_verification_tokens WHERE "accountId" = $1',
      [user.id],
    );
    expect(row.tokenHash).toBe(createHash('sha256').update(oldToken).digest('hex'));
    expect(new Date(row.expiresAt).getTime() - ctx.clock.now().getTime()).toBe(86_400_000);
    for (let i = 0; i < 3; i++)
      expect((await buyer.post('/api/auth/verify-email/resend')).status).toBe(204);
    expect((await buyer.post('/api/auth/verify-email/resend')).status).toBe(429);
    const confirm = (token) =>
      new Client(ctx.url).post('/api/auth/verify-email/confirm', { token });
    expect((await confirm(oldToken)).status).toBe(422);
    const next = tokenFor(email);
    const racing = await Promise.all([confirm(next), confirm(next)]);
    expect(racing.map(({ status }) => status).sort()).toEqual([204, 422]);
    expect((await buyer.post(route)).body).toMatchObject({ status: 'sent', unit: 'cay' });
  });

  it('mã xác minh hết hạn bị từ chối và SMTP tắt vẫn cho đăng nhập', async () => {
    const { buyer, email, user } = await register();
    const token = tokenFor(email);
    await ctx.database.query(
      'UPDATE email_verification_tokens SET "expiresAt" = $2 WHERE "accountId" = $1',
      [user.id, new Date(ctx.clock.now().getTime() - 1)],
    );
    expect((await buyer.post('/api/auth/verify-email/confirm', { token })).status).toBe(422);
    const bare = await boot({ mail: false });
    try {
      const newBuyer = await makeBuyer(bare);
      expect((await newBuyer.client.get('/api/auth/me')).body.user.emailVerifiedAt).toBeNull();
      expect((await newBuyer.client.post('/api/auth/verify-email/resend')).status).toBe(503);
      const saved = await draft(newBuyer.client);
      expect((await newBuyer.client.post(`${rfqs}/${saved.id}/send`)).body.code).toBe(
        'EMAIL_NOT_VERIFIED',
      );
    } finally {
      await bare.close();
    }
  });

  it('giữ ảnh RFQ riêng tư theo lời mời và sở hữu, đồng thời nhận đơn vị hộp', async () => {
    const buyer = (await makeBuyer(ctx)).client;
    const bystander = (await makeBuyer(ctx)).client;
    const saved = await draft(buyer, { unit: 'hop' });
    const upload = await buyer.request('POST', '/api/media', {
      form: formWith({ ownerType: 'quotation-request', ownerId: saved.id }, [
        await jpeg('mau.jpg', { width: 360, height: 320 }),
      ]),
    });
    expect(upload.status, JSON.stringify(upload.body)).toBe(201);
    const [photo] = upload.body.saved;
    const denied = await new Client(ctx.url).get(photo.large);
    expect(denied.status).toBe(404);
    expect(denied.headers.get('cache-control')).toBe('private, no-store');
    expect((await bystander.get(photo.medium)).status).toBe(404);
    expect((await garden.client.get(photo.thumb)).status).toBe(404);
    expect((await buyer.get(photo.large)).headers.get('cache-control')).toBe('private, no-store');
    expect((await admin.get(photo.large)).status).toBe(200);
    expect((await buyer.post(`${rfqs}/${saved.id}/send`)).body.unit).toBe('hop');
    expect((await garden.client.get(photo.large)).status).toBe(200);
    expect((await otherGarden.client.get(photo.large)).status).toBe(404);
    expect(
      (
        await garden.client.post(`/api/my/invitations/${saved.id}/decline`, {
          reason: 'Đã kín lịch.',
        })
      ).status,
    ).toBe(200);
    expect((await garden.client.get(photo.large)).status).toBe(200);
  });

  it('lọc tháng kết hợp loại hoa cũ, tìm có dấu và không dấu, gợi ý đúng dữ liệu công khai', async () => {
    const anon = new Client(ctx.url);
    expect((await anon.get('/api/artisans/options?q=vuon%20ong%20lam')).body).toContainEqual({
      slug: garden.slug,
      name: 'Vườn Ông Lâm',
    });
    expect((await anon.get('/api/artisans/options?q=chi%20dao')).body).toContainEqual({
      slug: otherGarden.slug,
      name: 'Vườn chị Đào',
    });
    expect((await anon.get('/api/artisans/options')).body.length).toBeLessThanOrEqual(20);
    for (const q of ['hoa cuc', 'cuc pha le', 'Hoa cúc']) {
      const result = await anon.get(
        `/api/products?loai=hoa-cuc&thang=2&q=${encodeURIComponent(q)}`,
      );
      expect(result.body.items).toContainEqual(expect.objectContaining({ id: garden.product.id }));
    }
    const out = await anon.get('/api/products?month=3&q=cuc%20pha%20le');
    expect(out.body.items.some(({ id }) => id === garden.product.id)).toBe(false);
    expect((await anon.get('/api/products?month=13')).status).toBe(422);
    const byHarvest = async (harvest) => {
      const result = await anon.get(`/api/products?harvest=${harvest}&q=cuc%20pha%20le`);
      expect(result.status).toBe(200);
      return result.body.items.some(({ id }) => id === garden.product.id);
    };
    const batches = ctx.database.getRepository(Batch);
    await batches.update(garden.batch.id, { expectedHarvestOn: day(ctx.clock, 3) });
    expect(await byHarvest('harvest-soon')).toBe(true);
    expect(await byHarvest('growing')).toBe(false);
    await batches.update(garden.batch.id, { expectedHarvestOn: day(ctx.clock, 15) });
    expect(await byHarvest('growing')).toBe(true);
    expect(await byHarvest('harvest-soon')).toBe(false);
  });

  it('khóa ngoại giới hạn xóa sản phẩm có lô và xóa dây chuyền phiên của tài khoản', async () => {
    await expect(
      ctx.database.getRepository(Product).delete(garden.product.id),
    ).rejects.toMatchObject({ constraint: 'fk_batches_productId' });
    const { user } = await register();
    await expect(
      ctx.database
        .getRepository(Session)
        .insert({ accountId: randomUUID(), lastActiveAt: new Date(), tokenHash: 'f'.repeat(64) }),
    ).rejects.toMatchObject({ code: '23503' });
    await ctx.database.getRepository(Account).delete(user.id);
    expect(await ctx.database.getRepository(Session).countBy({ accountId: user.id })).toBe(0);
    const [{ count }] = await ctx.database.query(
      "SELECT count(*)::int FROM pg_constraint WHERE conname LIKE 'fk_%' AND contype = 'f'",
    );
    expect(count).toBeGreaterThanOrEqual(46);
  });

  it('phát lại kết quả khi gửi và chấp nhận đồng thời, từ chối cùng khóa với nội dung khác', async () => {
    const buyer = (await makeBuyer(ctx)).client;
    const saved = await draft(buyer);
    const send = `${rfqs}/${saved.id}/send`;
    const options = { headers: { 'Idempotency-Key': randomUUID() } };
    const sent = await Promise.all([
      buyer.post(send, undefined, options),
      buyer.post(send, undefined, options),
    ]);
    expect(sent.map(({ status }) => status)).toEqual([200, 200]);
    expect(sent[0].body).toEqual(sent[1].body);
    expect((await buyer.post(send, { different: true }, options)).body.code).toBe(
      'IDEMPOTENCY_KEY_REUSED',
    );
    const bidPath = `/api/my/invitations/${saved.id}/bid`;
    const bidRequest = {
      quantity: saved.quantity,
      unitPrice: 4000,
      validUntil: day(ctx.clock, 4),
      deliverableOn: saved.neededOn,
    };
    const bidOptions = { headers: { 'Idempotency-Key': randomUUID() } };
    const bid = await garden.client.put(bidPath, bidRequest, bidOptions);
    expect(bid.status, JSON.stringify(bid.body)).toBe(200);
    expect((await garden.client.put(bidPath, bidRequest, bidOptions)).body).toEqual(bid.body);
    const { id, version } = bid.body.myBid;
    const accept = `${rfqs}/${saved.id}/accept-bid`;
    const command = { bidId: id, bidVersion: version };
    expect((await buyer.post(accept, command, { headers: { 'Idempotency-Key': '' } })).status).toBe(
      422,
    );
    const purchase = { headers: { 'Idempotency-Key': randomUUID() } };
    const orders = await Promise.all([
      buyer.post(accept, command, purchase),
      buyer.post(accept, command, purchase),
    ]);
    expect(orders.map(({ status }) => status)).toEqual([200, 200]);
    expect(orders[0].body.id).toBe(orders[1].body.id);
    expect(await ctx.database.getRepository(Order).countBy({ requestId: saved.id })).toBe(1);
  });

  it('kiểm tra giới hạn IP trước DTO/multipart và giới hạn theo tài khoản trên gửi RFQ/tải ảnh', async () => {
    const ip = new Client(ctx.url);
    for (const path of ['/api/auth/register']) {
      const results = await Promise.all(Array.from({ length: 6 }, () => ip.post(path, {})));
      expect(results.map(({ status }) => status).sort()).toEqual([422, 422, 422, 422, 422, 429]);
      expect(results.find(({ status }) => status === 429).body.code).toBe('TOO_MANY_REQUESTS');
    }
    const loginResults = await Promise.all(
      Array.from({ length: 31 }, () => ip.post('/api/auth/login', {})),
    );
    expect(loginResults.filter(({ status }) => status === 422)).toHaveLength(30);
    expect(loginResults.filter(({ status }) => status === 429)).toHaveLength(1);
    expect(loginResults.find(({ status }) => status === 429).body.code).toBe('TOO_MANY_REQUESTS');
    const buyer = (await makeBuyer(ctx)).client;
    const saved = await draft(buyer, { title: null });
    try {
      for (const [path, limit] of [
        [`${rfqs}/${saved.id}/send`, 10],
        ['/api/media', 30],
      ]) {
        for (let i = 0; i < limit; i++) expect((await buyer.post(path, {})).status).toBe(422);
        expect((await buyer.post(path, {})).status).toBe(429);
      }
    } finally {
      expect((await buyer.delete(`${rfqs}/${saved.id}`)).status).toBe(204);
    }
  });

  it('chỉnh hồ sơ, một địa chỉ mặc định, thuế hợp lệ và hủy các phiên còn lại', async () => {
    const { buyer, email } = await register();
    const another = new Client(ctx.url);
    await another.login(email);
    const update = await buyer.put('/api/auth/profile', {
      fullName: 'Nguyễn Phương',
      phone: '+84 912 345 678',
      organization: 'Cửa hàng Tây Tựu',
    });
    expect(update.body.user).toMatchObject({ fullName: 'Nguyễn Phương', phone: '0912345678' });
    const address = {
      label: 'Cửa hàng',
      recipientName: 'Nguyễn Phương',
      recipientPhone: '0912345678',
      address: '12 đường Tây Tựu',
      ward: 'Tây Tựu',
      district: 'Bắc Từ Liêm',
      isDefault: true,
    };
    const both = await Promise.all([
      buyer.post('/api/auth/addresses', address),
      buyer.post('/api/auth/addresses', { ...address, label: 'Nhà' }),
    ]);
    expect(both.map(({ status }) => status)).toEqual([201, 201]);
    expect(
      (await buyer.get('/api/auth/addresses')).body.filter(({ isDefault }) => isDefault),
    ).toHaveLength(1);
    const path = `/api/auth/addresses/${both[0].body.id}`;
    expect((await (await makeBuyer(ctx)).client.put(path, address)).status).toBe(404);
    expect((await buyer.delete(path)).status).toBe(204);
    // Địa chỉ hành chính 2 cấp (Tỉnh/Thành phố → Phường/Xã) + tọa độ bản đồ tùy chọn.
    const missingRegion = await buyer.post('/api/auth/addresses', {
      label: 'Thiếu tỉnh',
      recipientName: 'Nguyễn Phương',
      recipientPhone: '0912345678',
      address: '12 đường Tây Tựu',
      ward: 'Phường Tây Tựu',
      isDefault: false,
    });
    expect(missingRegion.status).toBe(422);
    const halfCoord = await buyer.post('/api/auth/addresses', {
      label: 'Thiếu kinh độ',
      recipientName: 'Nguyễn Phương',
      recipientPhone: '0912345678',
      address: '12 đường Tây Tựu',
      province: 'Thành phố Hà Nội',
      ward: 'Phường Tây Tựu',
      lat: 21.0694,
      isDefault: false,
    });
    expect(halfCoord.status).toBe(422);
    const twoLevel = await buyer.post('/api/auth/addresses', {
      label: 'Kho hoa',
      recipientName: 'Nguyễn Phương',
      recipientPhone: '0912345678',
      address: '12 đường Tây Tựu',
      province: 'Thành phố Hà Nội',
      ward: 'Phường Tây Tựu',
      lat: 21.0694,
      lng: 105.7393,
      isDefault: false,
    });
    expect(twoLevel.status).toBe(201);
    expect(twoLevel.body).toMatchObject({
      province: 'Thành phố Hà Nội',
      ward: 'Phường Tây Tựu',
      district: '',
      lat: 21.0694,
      lng: 105.7393,
    });
    const business = '/api/auth/business-profile';
    const tax = {
      companyName: 'Hoa Tây Tựu',
      taxCode: '0123456789012',
      billingAddress: '12 đường Tây Tựu',
      invoiceEmail: 'HOADON@test.example',
    };
    expect((await buyer.put(business, { ...tax, taxCode: '999' })).status).toBe(422);
    expect((await buyer.put(business, tax)).status).toBe(200);
    expect((await buyer.get(business)).body.profile).toMatchObject({
      taxCode: tax.taxCode,
      invoiceEmail: 'hoadon@test.example',
    });
    expect((await buyer.get('/api/auth/sessions')).body).toHaveLength(2);
    expect((await buyer.delete('/api/auth/sessions/others')).status).toBe(204);
    expect((await another.get('/api/auth/me')).body.user).toBeNull();
    expect((await buyer.get('/api/auth/sessions')).body).toMatchObject([{ current: true }]);
  });

  it('GET không đổi trạng thái, worker dọn RFQ quá hạn, phiên, và blob giao dịch rollback', async () => {
    const buyer = (await makeBuyer(ctx)).client;
    const saved = await draft(buyer);
    expect((await buyer.post(`${rfqs}/${saved.id}/send`)).status).toBe(200);
    await ctx.database
      .getRepository(QuotationRequest)
      .update(saved.id, { bidDeadline: new Date(ctx.clock.now().getTime() - 1_000) });
    expect((await buyer.get(`${rfqs}/${saved.id}`)).body.status).toBe('sent');
    const media = ctx.app.get(MediaService);
    const image = await jpeg('roll.jpg', { width: 320, height: 320 });
    const prepared = await media.prepare([
      {
        originalname: image.name,
        buffer: image.buffer,
        mimetype: image.type,
        size: image.buffer.length,
      },
    ]);
    const id = prepared.ok[0].id;
    const old = new Date(Date.now() - 2 * 86_400_000);
    const file = join(ctx.uploads, `${id}.large.webp`);
    await expect(
      ctx.database.transaction(async (manager) => {
        await media.attach(manager, { type: 'quotation-request', id: saved.id }, prepared.ok, {
          visibility: 'private',
          uploaderId: null,
        });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    await ctx.database.query('UPDATE pending_uploads SET "createdAt" = $2 WHERE id = $1', [
      id,
      old,
    ]);
    const legacy = join(ctx.uploads, `${randomUUID()}.large.webp`);
    await writeFile(legacy, image.buffer);
    await utimes(legacy, old, old);
    const expired = await ctx.database.getRepository(Session).save({
      accountId: (await buyer.get('/api/auth/me')).body.user.id,
      lastActiveAt: old,
      tokenHash: randomUUID(),
    });
    await Promise.all([ctx.sweep({ maintenance: true }), ctx.sweep({ maintenance: true })]);
    expect((await buyer.get(`${rfqs}/${saved.id}`)).body.status).toBe('unfulfilled');
    expect(await ctx.database.getRepository(Session).existsBy({ id: expired.id })).toBe(false);
    for (const removed of [file, legacy])
      await expect(stat(removed)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
