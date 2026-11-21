import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, adminClient, boot, formWith, jpeg, makeArtisan, makeBuyer } from './helpers.mjs';
import { VillageLandmark } from '../../apps/api/dist/modules/village-map/landmark.entity.js';
import { MediaFile } from '../../apps/api/dist/modules/media/media.entity.js';
import { seedLandmarks } from '../../apps/api/dist/database/seed/landmarks.js';

/**
 * QT-BD-10 (Tùy chọn): điểm chung của làng do BQL quản lý. Chưa có tiêu chí NT trong SRS; các ca dưới đây là
 * tiêu chí nghiệm thu của nhóm, ghi tại docs/features/village-map.md.
 */
describe('Điểm chung của làng (QT-BD-10)', () => {
  let ctx;
  let admin;
  let admin2;
  let buyer;
  let artisan;
  const anon = () => new Client(ctx.url);
  const body = (overrides = {}) => ({
    name: 'Chợ hoa đêm thử',
    kind: 'market',
    description: 'Chợ họp về đêm, bán buôn hoa cắt cành cho người mua trong và ngoài làng.',
    lat: 21.0712,
    lng: 105.7305,
    hours: '21:00–05:00',
    ...overrides,
  });
  const create = async (overrides) => {
    const result = await admin.post('/api/admin/landmarks', body(overrides));
    if (result.status !== 201) throw new Error(JSON.stringify(result.body));
    return result.body;
  };
  const publicItems = async () => (await anon().get('/api/map/landmarks')).body.items;

  beforeAll(async () => {
    ctx = await boot();
    admin = await adminClient(ctx);
    admin2 = await adminClient(ctx);
    buyer = await makeBuyer(ctx, 'b');
    artisan = await makeArtisan(ctx, admin, { name: 'Vườn thử điểm chung' });
    await ctx.database.getRepository(VillageLandmark).clear();
  });
  afterAll(async () => ctx?.close());

  it('chỉ BQL ghi được; khách, nhà vườn và người chưa đăng nhập bị từ chối, dữ liệu không đổi', async () => {
    const landmark = await create();
    for (const [who, status] of [
      [buyer.client, 403],
      [artisan.client, 403],
      [anon(), 401],
    ]) {
      expect((await who.post('/api/admin/landmarks', body())).status).toBe(status);
      expect(
        (await who.put(`/api/admin/landmarks/${landmark.id}`, { ...body(), version: 1 })).status,
      ).toBe(status);
      expect(
        (await who.post(`/api/admin/landmarks/${landmark.id}/hide`, { version: 1 })).status,
      ).toBe(status);
      expect(
        (await who.post(`/api/admin/landmarks/${landmark.id}/show`, { version: 1 })).status,
      ).toBe(status);
      expect((await who.delete(`/api/admin/landmarks/${landmark.id}`)).status).toBe(status);
      expect((await who.get('/api/admin/landmarks')).status).toBe(status);
    }
    const row = await ctx.database
      .getRepository(VillageLandmark)
      .findOneByOrFail({ id: landmark.id });
    expect(row).toMatchObject({ name: 'Chợ hoa đêm thử', status: 'visible', version: 1 });
    expect(await ctx.database.getRepository(VillageLandmark).count()).toBe(1);
  });

  it('kiểm tra dữ liệu: tên, loại, mô tả, vĩ/kinh độ như QT-BD-02, giờ tối đa 200 ký tự, không nhận trường lạ', async () => {
    const bad = async (overrides, field) => {
      const result = await admin.post('/api/admin/landmarks', body(overrides));
      expect(result.status, JSON.stringify(overrides)).toBe(422);
      expect(result.body.fields[field]).toBeDefined();
    };
    await bad({ name: ' ' }, 'name');
    await bad({ name: 'a' }, 'name');
    await bad({ name: 'x'.repeat(121) }, 'name');
    await bad({ kind: 'cho-hoa' }, 'kind');
    await bad({ kind: undefined }, 'kind');
    await bad({ description: 'ngắn' }, 'description');
    await bad({ description: 'd'.repeat(501) }, 'description');
    await bad({ lat: 95 }, 'lat');
    await bad({ lat: -91 }, 'lat');
    await bad({ lng: undefined }, 'lng');
    await bad({ lng: 181 }, 'lng');
    await bad({ lat: 'abc' }, 'lat');
    await bad({ hours: 'h'.repeat(201) }, 'hours');
    expect((await admin.post('/api/admin/landmarks', { ...body(), status: 'hidden' })).status).toBe(
      422,
    );
    expect((await admin.post('/api/admin/landmarks', { ...body(), isDemo: false })).status).toBe(
      422,
    );
    const ok = await admin.post(
      '/api/admin/landmarks',
      body({ name: '  Tên có khoảng trắng  ', hours: '   ' }),
    );
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({
      name: 'Tên có khoảng trắng',
      hours: null,
      status: 'visible',
      version: 1,
      demo: false,
    });
  });

  it('ngoài khu vực làng hoa: cảnh báo 409, xác nhận mới lưu và đánh dấu để BQL kiểm tra (QT-BD-02)', async () => {
    const warn = await admin.post(
      '/api/admin/landmarks',
      body({ name: 'Điểm xa', lat: 21.2, lng: 105.9 }),
    );
    expect(warn.status).toBe(409);
    expect(warn.body.code).toBe('LOCATION_OUTSIDE_AREA');
    expect(await ctx.database.getRepository(VillageLandmark).countBy({ name: 'Điểm xa' })).toBe(0);
    const confirmed = await admin.post(
      '/api/admin/landmarks',
      body({ name: 'Điểm xa', lat: 21.2, lng: 105.9, confirmOutside: true }),
    );
    expect(confirmed.status).toBe(201);
    expect(confirmed.body.outsideArea).toBe(true);
    const inside = await create({ name: 'Điểm gần' });
    expect(inside.outsideArea).toBe(false);
    // Sửa vị trí ra ngoài cũng phải xác nhận.
    const move = await admin.put(`/api/admin/landmarks/${inside.id}`, {
      ...body({ name: 'Điểm gần', lat: 21.2, lng: 105.9 }),
      version: inside.version,
    });
    expect(move.status).toBe(409);
    expect(
      (await ctx.database.getRepository(VillageLandmark).findOneByOrFail({ id: inside.id }))
        .version,
    ).toBe(1);
  });

  it('sửa theo phiên bản: lệch phiên bản 409 kèm dữ liệu hiện tại; hai BQL sửa cùng lúc, một thắng', async () => {
    const landmark = await create({ name: 'Đình thử', kind: 'temple' });
    const stale = await admin.put(`/api/admin/landmarks/${landmark.id}`, {
      ...body({ name: 'Đình thử', kind: 'temple' }),
      version: 7,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('LANDMARK_CHANGED');
    expect(stale.body.current).toMatchObject({ id: landmark.id, version: 1 });
    expect(
      (await admin.put(`/api/admin/landmarks/${landmark.id}`, body({ name: 'Không có version' })))
        .status,
    ).toBe(422);
    const results = await Promise.all([
      admin.put(`/api/admin/landmarks/${landmark.id}`, {
        ...body({ name: 'Đình bản một', kind: 'temple' }),
        version: 1,
      }),
      admin2.put(`/api/admin/landmarks/${landmark.id}`, {
        ...body({ name: 'Đình bản hai', kind: 'temple' }),
        version: 1,
      }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const row = await ctx.database
      .getRepository(VillageLandmark)
      .findOneByOrFail({ id: landmark.id });
    expect(row.version).toBe(2);
    expect(['Đình bản một', 'Đình bản hai']).toContain(row.name);
  });

  it('ẩn/hiện: điểm Ẩn không có ở API công khai, hiện lại thì có; ẩn hai lần 409; hai BQL ẩn cùng lúc, một thắng', async () => {
    const landmark = await create({ name: 'Bãi đỗ xe thử', kind: 'parking' });
    expect((await publicItems()).some((i) => i.id === landmark.id)).toBe(true);
    const hidden = await admin.post(`/api/admin/landmarks/${landmark.id}/hide`, {
      version: landmark.version,
    });
    expect(hidden.status).toBe(200);
    expect(hidden.body).toMatchObject({ status: 'hidden', version: 2 });
    expect((await publicItems()).some((i) => i.id === landmark.id)).toBe(false);
    expect(
      (await admin.get('/api/admin/landmarks')).body.items.find((i) => i.id === landmark.id).status,
    ).toBe('hidden');
    expect(
      (await admin.post(`/api/admin/landmarks/${landmark.id}/hide`, { version: 2 })).status,
    ).toBe(409);
    expect(
      (await admin.post(`/api/admin/landmarks/${landmark.id}/show`, { version: 1 })).status,
    ).toBe(409);
    const shown = await admin.post(`/api/admin/landmarks/${landmark.id}/show`, { version: 2 });
    expect(shown.body).toMatchObject({ status: 'visible', version: 3 });
    expect((await publicItems()).some((i) => i.id === landmark.id)).toBe(true);
    const race = await Promise.all([
      admin.post(`/api/admin/landmarks/${landmark.id}/hide`, { version: 3 }),
      admin2.post(`/api/admin/landmarks/${landmark.id}/hide`, { version: 3 }),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('API công khai chỉ trả trường công khai, có nhãn loại; không lộ phiên bản hay trạng thái', async () => {
    const items = await publicItems();
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(
        [
          'demo',
          'description',
          'hours',
          'id',
          'image',
          'kind',
          'kindLabel',
          'lat',
          'lng',
          'name',
        ].sort(),
      );
    }
    expect(items.find((i) => i.kind === 'market').kindLabel).toBe('Chợ hoa');
  });

  it('ảnh qua dịch vụ ảnh: chỉ BQL tải, tối đa một ảnh, đã resize, hiện ở API công khai, xóa điểm là xóa ảnh', async () => {
    const landmark = await create({ name: 'Điểm có ảnh' });
    const upload = (who, files) =>
      who.request('POST', '/api/media', {
        form: formWith({ ownerType: 'village-landmark', ownerId: landmark.id }, files),
      });
    expect((await upload(artisan.client, [await jpeg('a.jpg')])).status).toBe(403);
    expect((await upload(buyer.client, [await jpeg('a.jpg')])).status).toBe(403);
    expect((await upload(anon(), [await jpeg('a.jpg')])).status).toBe(401);
    const saved = await upload(admin, [await jpeg('lon.jpg', { width: 3000, height: 2000 })]);
    expect(saved.status).toBe(201);
    expect(saved.body.saved).toHaveLength(1);
    expect(saved.body.saved[0].width).toBeLessThanOrEqual(1600);
    const second = await upload(admin, [await jpeg('hai.jpg')]);
    expect(second.status).toBeGreaterThanOrEqual(400);
    const shown = (await publicItems()).find((i) => i.id === landmark.id);
    expect(shown.image.thumb).toMatch(/^\/api\/media\//);
    expect((await anon().get(shown.image.thumb)).status).toBe(200);
    // Điểm không tồn tại: không tải ảnh được.
    const ghost = await admin.request('POST', '/api/media', {
      form: formWith(
        { ownerType: 'village-landmark', ownerId: '00000000-0000-4000-8000-000000000000' },
        [await jpeg('g.jpg')],
      ),
    });
    expect(ghost.status).toBeGreaterThanOrEqual(400);
    expect(
      await ctx.database
        .getRepository(MediaFile)
        .countBy({ ownerType: 'village-landmark', ownerId: landmark.id }),
    ).toBe(1);
    // Xóa cần đúng phiên bản; xóa rồi ảnh cũng mất.
    expect(
      (
        await admin.request('DELETE', `/api/admin/landmarks/${landmark.id}`, {
          json: { version: 9 },
        })
      ).status,
    ).toBe(409);
    expect(
      (await admin.request('DELETE', `/api/admin/landmarks/${landmark.id}`, { json: {} })).status,
    ).toBe(422);
    expect(
      (
        await admin.request('DELETE', `/api/admin/landmarks/${landmark.id}`, {
          json: { version: landmark.version },
        })
      ).status,
    ).toBe(204);
    expect(await ctx.database.getRepository(VillageLandmark).countBy({ id: landmark.id })).toBe(0);
    expect(
      await ctx.database
        .getRepository(MediaFile)
        .countBy({ ownerType: 'village-landmark', ownerId: landmark.id }),
    ).toBe(0);
    expect(
      (
        await admin.request('DELETE', `/api/admin/landmarks/${landmark.id}`, {
          json: { version: 1 },
        })
      ).status,
    ).toBe(404);
  });

  it('dữ liệu demo: thêm 3 điểm minh họa, chạy lại không trùng; BQL bỏ nhãn minh họa khi đã kiểm chứng', async () => {
    const before = await ctx.database.getRepository(VillageLandmark).countBy({ isDemo: true });
    expect(before).toBe(0);
    const logs = [];
    expect(await seedLandmarks(ctx.database, (m) => logs.push(m))).toBe(3);
    expect(await seedLandmarks(ctx.database, (m) => logs.push(m))).toBe(0);
    const demo = (await publicItems()).filter((i) => i.demo);
    expect(demo).toHaveLength(3);
    expect(demo.map((i) => i.kind).sort()).toEqual(['market', 'parking', 'temple']);
    const market = (await admin.get('/api/admin/landmarks')).body.items.find(
      (i) => i.demo && i.kind === 'market',
    );
    const edited = await admin.put(`/api/admin/landmarks/${market.id}`, {
      ...body({ name: market.name, kind: 'market' }),
      version: market.version,
    });
    expect(edited.body.demo).toBe(true);
    const verified = await admin.put(`/api/admin/landmarks/${market.id}`, {
      ...body({ name: market.name, kind: 'market' }),
      version: edited.body.version,
      verified: true,
    });
    expect(verified.body.demo).toBe(false);
  });
});
