import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../../apps/api/dist/modules/auth/auth.service.js';
import {
  adminClient,
  boot,
  Client,
  day,
  draftBody,
  formWith,
  jpeg,
  makeArtisan,
  makeBuyer,
  openRequest,
  PASSWORD,
  placeBid,
  uniq,
  verifyEmailDirectly,
  checkoutFields,
} from './helpers.mjs';

const write = async (client, path, json) =>
  client.post(
    path,
    path === '/api/cart/checkout'
      ? { ...(await checkoutFields(client, json.addressId)), ...json }
      : json,
    { headers: { 'Idempotency-Key': randomUUID() } },
  );

/** Mô hình tài khoản chung (plans/003): mọi người là thành viên, nhà vườn là một "kênh" mở thêm. */
describe('Tài khoản thành viên chung và mở nhà vườn', () => {
  let ctx;
  let admin;
  let moderator;
  let category;
  /** Nhà vườn "bán" dùng cho mọi kịch bản mua hàng chéo; đã bật bán lẻ với một biến thể. */
  let seller;
  let variantId;

  const register = async (label = 'tv', body = {}) => {
    const client = new Client(ctx.url);
    const email = `${uniq(label)}@test.example`;
    const result = await client.post('/api/auth/register', {
      email,
      password: PASSWORD,
      fullName: 'Thành viên thử',
      privacyConsent: true,
      ...body,
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return { client, email, id: result.body.user.id, user: result.body.user };
  };

  const applyForm = async (overrides = {}) =>
    formWith(
      {
        ownerName: 'Chủ hộ mới',
        phone: '0912345678',
        name: `Vườn mở mới ${uniq('v')}`,
        address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
        mainCategoryId: category.id,
        ...overrides,
      },
      [await jpeg('minh-chung.jpg', { width: 400, height: 300 })],
    );

  const apply = async (member, overrides) =>
    member.client.request('POST', '/api/artisans/apply', { form: await applyForm(overrides) });

  const addressFor = async (accountId) => {
    const [row] = await ctx.database.query(
      `INSERT INTO saved_addresses ("accountId",label,"recipientName","recipientPhone",address,ward,district)
       VALUES ($1,'Nhà','Người nhận','0988888888','12 Tây Tựu','Tây Tựu','Bắc Từ Liêm') RETURNING id`,
      [accountId],
    );
    return row.id;
  };

  const checkout = async (client, accountId) =>
    write(client, '/api/cart/checkout', {
      addressId: await addressFor(accountId),
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });

  const meOf = async (client) => (await client.get('/api/auth/me')).body.user;

  /** Bật bán lẻ cho sản phẩm của một nhà vườn dựng sẵn, trả id biến thể. */
  const enableRetail = async (farm) => {
    await ctx.database.query('UPDATE products SET "retailEnabled" = true WHERE id = $1', [
      farm.product.id,
    ]);
    const [variant] = await ctx.database.query(
      `INSERT INTO product_variants ("productId",sku,label,unit,"retailPrice","stockQty")
       VALUES ($1,$2,'Bó cúc','bo',100000,50) RETURNING id`,
      [farm.product.id, randomUUID()],
    );
    return variant.id;
  };

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    category = (await new Client(ctx.url).get('/api/categories')).body.find(
      (c) => c.slug === 'hoa-cuc',
    );
    const email = `mod-${uniq()}@test.example`;
    const created = await ctx.database.transaction((manager) =>
      ctx.app.get(AuthService).createAccount(manager, {
        role: 'moderator',
        email,
        fullName: 'Kiểm duyệt viên',
        phone: '0911111111',
        password: PASSWORD,
        status: 'active',
      }),
    );
    moderator = { id: created.id, client: new Client(ctx.url) };
    await moderator.client.login(email);
    seller = await makeArtisan(ctx, admin, { name: 'Vườn bán lẻ chung' });
    variantId = await enableRetail(seller);
  });
  afterAll(async () => ctx?.close());

  it('đăng ký tối thiểu không cần số điện thoại; thiếu hoặc từ chối đồng ý chính sách bị 422', async () => {
    const member = await register('min');
    expect(member.user).toMatchObject({
      role: 'member',
      status: 'active',
      phone: null,
      farm: null,
    });
    expect((await meOf(member.client)).farm).toBeNull();

    for (const consent of [undefined, false, 'true']) {
      const result = await new Client(ctx.url).post('/api/auth/register', {
        email: `${uniq('nc')}@test.example`,
        password: PASSWORD,
        fullName: 'Thiếu đồng ý',
        ...(consent === undefined ? {} : { privacyConsent: consent }),
      });
      expect(result.status, String(consent)).toBe(422);
      expect(result.body.fields.privacyConsent).toBeDefined();
    }
    // Đường đăng ký nhà vườn công khai cũ đã bị gỡ.
    const old = await new Client(ctx.url).request('POST', '/api/artisans/register', { json: {} });
    expect(old.status).toBe(404);
  });

  it('dữ liệu sau migration chỉ còn vai trò và trạng thái tài khoản theo hợp đồng mới', async () => {
    const roles = await ctx.database.query('SELECT DISTINCT role FROM accounts');
    for (const { role } of roles)
      expect([
        'member',
        'admin',
        'super_admin',
        'moderator',
        'coordinator',
        'finance_admin',
        'shipper',
      ]).toContain(role);
    const statuses = await ctx.database.query('SELECT DISTINCT status FROM accounts');
    for (const { status } of statuses) expect(['active', 'suspended']).toContain(status);
    const farmStatuses = await ctx.database.query('SELECT DISTINCT status FROM artisan_profiles');
    for (const { status } of farmStatuses)
      expect(['pending', 'rejected', 'active', 'suspended']).toContain(status);
  });

  it('thành viên chưa có nhà vườn: endpoint nhà vườn 403 FARM_REQUIRED, endpoint BQL 403, chức năng thành viên dùng được', async () => {
    const member = await register('nofarm');
    for (const path of [
      '/api/my/products',
      '/api/my/batches',
      '/api/artisans/me',
      '/api/my/work',
      '/api/orders?as=farm',
    ]) {
      const result = await member.client.get(path);
      expect(result.status, path).toBe(403);
      expect(result.body.code, path).toBe('FARM_REQUIRED');
    }
    for (const [method, path] of [
      ['GET', '/api/admin/accounts'],
      ['POST', '/api/admin/news'],
      ['POST', '/api/admin/artisans/00000000-0000-4000-8000-000000000000/suspend'],
    ]) {
      const result = await member.client.request(method, path, {
        json: method === 'POST' ? {} : undefined,
      });
      expect(result.status, path).toBe(403);
    }
    expect((await member.client.get('/api/orders')).status).toBe(200);
    expect((await member.client.put('/api/cart/items', { variantId, quantity: 1 })).status).toBe(
      200,
    );
  });

  it('mở nhà vườn cần email đã xác minh; nộp lần hai bị 409 FARM_EXISTS; duyệt xong dùng ngay không đăng nhập lại', async () => {
    const member = await register('open');
    const early = await apply(member);
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('EMAIL_NOT_VERIFIED');
    expect((await meOf(member.client)).farm).toBeNull();

    await verifyEmailDirectly(ctx, member.email);
    const applied = await apply(member);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    const second = await apply(member);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('FARM_EXISTS');

    const user = await meOf(member.client);
    expect(user.role).toBe('member');
    expect(user.phone).toBe('0912345678');
    expect(user.farm).toMatchObject({ status: 'pending', isOwner: true });

    // Chờ duyệt: vẫn là thành viên đầy đủ (giỏ, báo giá, đơn của mình), nhưng chưa có kênh nhà vườn.
    expect((await member.client.put('/api/cart/items', { variantId, quantity: 1 })).status).toBe(
      200,
    );
    const rfq = await member.client.post(
      '/api/quotation-requests',
      draftBody(ctx, category.id, { contactEmail: member.email }),
    );
    expect(rfq.status, JSON.stringify(rfq.body)).toBe(201);
    expect((await member.client.get('/api/orders')).status).toBe(200);
    const pendingDenied = await member.client.get('/api/my/products');
    expect(pendingDenied.status).toBe(403);
    expect(pendingDenied.body.code).toBe('FARM_NOT_ACTIVE');
    expect((await member.client.get('/api/orders?as=farm')).body.code).toBe('FARM_NOT_ACTIVE');
    expect((await member.client.get('/api/artisans/me')).status).toBe(200);

    const farm = (await member.client.get('/api/artisans/me')).body;
    const approved = await admin.post(`/api/admin/artisans/${farm.id}/approve`, {
      version: farm.version,
    });
    expect(approved.status).toBe(200);
    // Cùng phiên, không đăng nhập lại.
    expect((await member.client.get('/api/my/products')).status).toBe(200);
    expect((await meOf(member.client)).farm.status).toBe('active');
    expect((await member.client.get('/api/orders?as=farm')).status).toBe(200);
  });

  it('chủ nhà vườn mua hàng của nhà vườn khác như thành viên; mua sản phẩm của chính mình bị 403 OWN_FARM', async () => {
    const owner = await makeArtisan(ctx, admin, { name: 'Vườn vừa bán vừa mua' });
    const ownerId = (await meOf(owner.client)).id;
    expect((await owner.client.put('/api/cart/items', { variantId, quantity: 2 })).status).toBe(
      200,
    );
    const bought = await checkout(owner.client, ownerId);
    expect(bought.status, JSON.stringify(bought.body)).toBe(201);
    expect(bought.body.orders).toHaveLength(1);
    // Đơn hiện ở phía người mua của chủ vườn, còn phía nhà vườn của người bán.
    const mine = await owner.client.get('/api/orders');
    expect(mine.status).toBe(200);
    const sellerSide = await seller.client.get('/api/orders?as=farm');
    expect(sellerSide.status).toBe(200);

    const ownVariant = await enableRetail(owner);
    const own = await owner.client.put('/api/cart/items', { variantId: ownVariant, quantity: 1 });
    expect(own.status).toBe(403);
    expect(own.body.code).toBe('OWN_FARM');
  });

  it('chống tự giao dịch: báo giá chỉ định nhà vườn mình bị 403, yêu cầu chung không mời nhà vườn mình, đặt tour của mình bị 403', async () => {
    const owner = await makeArtisan(ctx, admin, { name: 'Vườn tự giao dịch' });
    const own = await owner.client.post(
      '/api/quotation-requests',
      draftBody(ctx, category.id, { scope: 'targeted', targetArtisanSlug: owner.slug }),
    );
    expect(own.status).toBe(403);
    expect(own.body.code).toBe('OWN_FARM');

    // Yêu cầu chung: nhà vườn khác được mời, nhà vườn của chính người gửi thì không.
    const request = await openRequest(ctx, { client: owner.client }, category.id);
    expect(request.status).toBe('sent');
    const mine = await owner.client.get(`/api/my/invitations/${request.id}`);
    expect(mine.status).toBeGreaterThanOrEqual(400);
    expect(mine.status).toBeLessThan(500);
    const other = await seller.client.get(`/api/my/invitations/${request.id}`);
    expect(other.status).toBe(200);
    // Cũng không chào giá được yêu cầu của chính mình.
    const selfBid = await placeBid(ctx, owner, request.id);
    expect(selfBid.status).toBeGreaterThanOrEqual(403);
    expect(selfBid.status).toBeLessThan(500);

    // Đặt vé tham quan nhà vườn của chính mình.
    const experience = await owner.client.post('/api/my/tour-experiences', {
      title: 'Tham quan vườn nhà',
      type: 'photo_pass',
      description: 'Vé tham quan và chụp ảnh tại luống cúc đại đóa đang nở rộ ở Tây Tựu.',
      durationMinutes: 90,
      pricePerGuestVnd: '100000',
      groupDiscountMinGuests: 4,
      groupDiscountBps: 1000,
      freeCancelHours: 24,
    });
    expect(experience.status, JSON.stringify(experience.body)).toBe(201);
    const slot = await owner.client.post(`/api/my/tour-experiences/${experience.body.id}/slots`, {
      visitDate: day(ctx.clock, 3),
      startTime: '08:00',
      endTime: '10:00',
      maxGuests: 5,
    });
    expect(slot.status, JSON.stringify(slot.body)).toBe(201);
    const booking = await write(owner.client, `/api/tour-slots/${slot.body.id}/bookings`, {
      guests: 2,
      paymentMethod: 'vietqr',
    });
    expect(booking.status).toBe(403);
    expect(booking.body.code).toBe('OWN_FARM');
  });

  it('nhân viên: chủ thêm thành viên có sẵn bằng email, nhân viên có quyền nhà vườn nhưng vẫn mua hàng; thêm lần hai 409', async () => {
    const owner = await makeArtisan(ctx, admin, { name: 'Vườn có nhân viên' });
    const member = await register('staff');

    const missing = await owner.client.post('/api/artisans/me/staff', {
      email: `khong-co-${uniq()}@test.example`,
    });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('ACCOUNT_NOT_FOUND');
    const self = await owner.client.post('/api/artisans/me/staff', { email: owner.email });
    expect(self.status).toBeGreaterThanOrEqual(400);

    const added = await owner.client.post('/api/artisans/me/staff', {
      email: member.email.toUpperCase(),
      title: 'Đóng gói',
    });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    // Phiên đang mở của thành viên nhận quyền ngay.
    const user = await meOf(member.client);
    expect(user.role).toBe('member');
    expect(user.farm).toMatchObject({ slug: owner.slug, isOwner: false, status: 'active' });
    expect((await member.client.get('/api/my/products')).status).toBe(200);
    expect((await member.client.get('/api/artisans/me/staff')).status).toBe(403);
    expect((await member.client.put('/api/cart/items', { variantId, quantity: 1 })).status).toBe(
      200,
    );
    // Nhân viên cũng không mua sản phẩm của vườn mình làm việc.
    const ownVariant = await enableRetail(owner);
    const blocked = await member.client.put('/api/cart/items', {
      variantId: ownVariant,
      quantity: 1,
    });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('OWN_FARM');

    const again = await owner.client.post('/api/artisans/me/staff', { email: member.email });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ALREADY_FARM_MEMBER');
    // Chủ vườn khác cũng không thêm được người đã thuộc vườn này.
    const another = await makeArtisan(ctx, admin, { name: 'Vườn khác' });
    const stolen = await another.client.post('/api/artisans/me/staff', { email: member.email });
    expect(stolen.status).toBe(409);
    expect(stolen.body.code).toBe('ALREADY_FARM_MEMBER');
  });

  it('tạm khóa nhà vườn: ẩn khỏi công khai, chủ vẫn đăng nhập và dùng chức năng thành viên, chào giá mở hết hiệu lực, thao tác phía vườn bị chặn', async () => {
    const farm = await makeArtisan(ctx, admin, { name: 'Vườn bị tạm ngưng' });
    const farmVariant = await enableRetail(farm);
    const buyer = await makeBuyer(ctx, 'ng');
    const buyerAddress = await addressFor(buyer.id);
    await buyer.client.put('/api/cart/items', { variantId: farmVariant, quantity: 1 });
    const bought = await write(buyer.client, '/api/cart/checkout', {
      addressId: buyerAddress,
      timeSlot: '08:00-11:00',
      paymentMethod: 'vietqr',
    });
    expect(bought.status, JSON.stringify(bought.body)).toBe(201);
    await buyer.client.post(`/api/payments/${bought.body.payment.id}/simulate`);
    const orderPath = `/api/retail-orders/${bought.body.orders[0].id}`;
    const confirmed = await buyer.client.get(orderPath);

    const request = await openRequest(ctx, buyer, category.id, { quantity: 100 });
    const bid = await placeBid(ctx, farm, request.id, { quantity: 100 });
    expect(bid.status, JSON.stringify(bid.body)).toBe(200);

    const farmId = (await farm.client.get('/api/artisans/me')).body.id;
    const anon = new Client(ctx.url);
    expect((await anon.get(`/api/artisans/${farm.slug}`)).status).toBe(200);
    expect(
      (await anon.get(`/api/artisans?q=${encodeURIComponent('Vườn bị tạm ngưng')}`)).body.items.map(
        (x) => x.slug,
      ),
    ).toContain(farm.slug);

    const noReason = await moderator.client.post(`/api/admin/artisans/${farmId}/suspend`, {});
    expect(noReason.status).toBe(422);
    const suspended = await moderator.client.post(`/api/admin/artisans/${farmId}/suspend`, {
      reason: 'Vi phạm quy định đăng bán',
    });
    expect(suspended.status, JSON.stringify(suspended.body)).toBe(200);

    expect((await anon.get(`/api/artisans/${farm.slug}`)).status).toBe(404);
    expect((await anon.get(`/api/products/${farm.product.slug}`)).status).toBe(404);
    const listed = (await anon.get(`/api/artisans?q=${encodeURIComponent('Vườn bị tạm ngưng')}`))
      .body.items;
    expect(listed.map((x) => x.slug)).not.toContain(farm.slug);
    const pins = (await anon.get('/api/map/artisans')).body.items.map((p) => p.slug);
    expect(pins).not.toContain(farm.slug);

    const view = (await buyer.client.get(`/api/quotation-requests/${request.id}`)).body;
    expect(view.bids.find((b) => b.artisan.slug === farm.slug).status).toBe('expired');

    // Chủ vẫn còn phiên và chức năng thành viên; chỉ mất thao tác phía nhà vườn.
    const user = await meOf(farm.client);
    expect(user).toMatchObject({ role: 'member', status: 'active' });
    expect(user.farm.status).toBe('suspended');
    expect((await farm.client.get('/api/orders')).status).toBe(200);
    expect((await farm.client.put('/api/cart/items', { variantId, quantity: 1 })).status).toBe(200);
    for (const path of ['/api/my/products', '/api/orders?as=farm']) {
      const result = await farm.client.get(path);
      expect(result.status, path).toBe(403);
      expect(result.body.code, path).toBe('FARM_NOT_ACTIVE');
    }
    // Endpoint dùng chung (đơn bán lẻ) cũng không cho nhà vườn tạm ngưng thao tác phía vườn.
    const prepare = await write(farm.client, `${orderPath}/prepare`, {
      version: confirmed.body.version,
    });
    expect(prepare.status).toBe(403);
    expect(prepare.body.code).toBe('FARM_NOT_ACTIVE');

    const unsuspended = await moderator.client.post(`/api/admin/artisans/${farmId}/unsuspend`);
    expect(unsuspended.status).toBe(200);
    expect((await anon.get(`/api/artisans/${farm.slug}`)).status).toBe(200);
    expect((await farm.client.get('/api/my/products')).status).toBe(200);
  });

  it('tạm khóa tài khoản chủ: không đăng nhập được và nhà vườn bị ẩn; kiểm duyệt viên khóa nhà vườn được nhưng không khóa được tài khoản', async () => {
    const farm = await makeArtisan(ctx, admin, { name: 'Vườn chủ bị khóa' });
    const owner = await meOf(farm.client);
    const anon = new Client(ctx.url);

    const byModerator = await moderator.client.post(`/api/admin/accounts/${owner.id}/suspend`, {
      reason: 'Thử quyền',
    });
    expect(byModerator.status).toBe(403);
    expect((await meOf(farm.client)).status).toBe('active');
    expect((await moderator.client.get('/api/admin/accounts')).status).toBe(403);

    const suspended = await admin.post(`/api/admin/accounts/${owner.id}/suspend`, {
      reason: 'Vi phạm nghiêm trọng',
    });
    expect(suspended.status).toBe(200);
    expect(await meOf(farm.client)).toBeNull();
    const relogin = await new Client(ctx.url).post('/api/auth/login', {
      email: farm.email,
      password: PASSWORD,
    });
    expect(relogin.status).toBe(403);
    expect(relogin.body.code).toBe('ACCOUNT_SUSPENDED');
    // Hồ sơ nhà vườn vẫn "active" nhưng bị ẩn vì tài khoản chủ bị khóa.
    expect((await anon.get(`/api/artisans/${farm.slug}`)).status).toBe(404);
    expect((await anon.get(`/api/products/${farm.product.slug}`)).status).toBe(404);
    expect((await anon.get('/api/map/artisans')).body.items.map((p) => p.slug)).not.toContain(
      farm.slug,
    );

    expect((await admin.post(`/api/admin/accounts/${owner.id}/unsuspend`)).status).toBe(200);
    expect((await anon.get(`/api/artisans/${farm.slug}`)).status).toBe(200);
  });
});
