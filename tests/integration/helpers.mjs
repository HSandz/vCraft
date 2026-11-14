import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { DataSource } from 'typeorm';
import { createApp } from '../../apps/api/dist/app.js';
import { FixedClock } from '../../apps/api/dist/common/clock.js';
import { loadConfig } from '../../apps/api/dist/config.js';
import { databaseOptions } from '../../apps/api/dist/database/options.js';
import { seedBase } from '../../apps/api/dist/database/seed/base.js';

export const PASSWORD = 'Matkhau123';
export const ADMIN = { email: 'quantri-test@vbloom.example', password: 'Admin12345' };

/** Khởi động API thật trên PostgreSQL kiểm thử, với đồng hồ chỉnh được và thư mục ảnh tạm. */
export async function boot() {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl || !new URL(databaseUrl).pathname.slice(1).endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL phải dùng CSDL riêng có tên kết thúc bằng _test.');
  }
  const database = await new DataSource(databaseOptions(databaseUrl)).initialize();
  await database.runMigrations();
  await seedBase(database, ADMIN);
  const clock = new FixedClock(new Date());
  const uploads = mkdtempSync(join(tmpdir(), 'vbloom-test-'));
  const app = await createApp(
    loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      PORT: '3000',
      UPLOADS_DIR: uploads,
      PUBLIC_BASE_URL: 'https://vbloom.example',
    }),
    { clock },
  );
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  return {
    app,
    database,
    clock,
    uploads,
    url: url.replace('[::1]', '127.0.0.1'),
    close: async () => {
      await app.close();
      if (database.isInitialized) await database.destroy();
    },
  };
}

/** Máy khách HTTP có giữ cookie, gắn header chống giả mạo như lớp fetch của web. */
export class Client {
  cookie = '';
  constructor(base) {
    this.base = base;
  }

  async request(method, path, { json, form, headers = {}, csrf = true } = {}) {
    const init = { method, headers: { ...headers } };
    if (csrf && method !== 'GET') init.headers['X-vCraft-Request'] = '1';
    if (this.cookie) init.headers.Cookie = this.cookie;
    if (json !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(json);
    }
    if (form) init.body = form;
    const response = await fetch(`${this.base}${path}`, init);
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';')[0];
      if (pair.endsWith('=') || /Expires=Thu, 01 Jan 1970/.test(line)) this.cookie = '';
      else this.cookie = pair;
    }
    const type = response.headers.get('content-type') || '';
    const body = type.includes('json')
      ? await response.json()
      : type.startsWith('image/')
        ? Buffer.from(await response.arrayBuffer())
        : await response.text();
    return { status: response.status, body, headers: response.headers };
  }
  get = (path, options) => this.request('GET', path, options);
  post = (path, json, options) => this.request('POST', path, { json, ...options });
  put = (path, json, options) => this.request('PUT', path, { json, ...options });
  patch = (path, json, options) => this.request('PATCH', path, { json, ...options });
  delete = (path, options) => this.request('DELETE', path, options);

  async login(email, password = PASSWORD) {
    const result = await this.post('/api/auth/login', { email, password });
    if (result.status !== 200) throw new Error(`Đăng nhập thất bại: ${result.status}`);
    return result.body.user;
  }
}

export const uniq = (prefix = 'u') => `${prefix}${randomBytes(4).toString('hex')}`;

/** Ảnh nhiễu có kích thước tùy ý để thử xử lý ảnh ở backend. */
export async function imageBuffer({ width = 1200, height = 800, format = 'jpeg', color } = {}) {
  const channels = 3;
  const raw = color
    ? Buffer.alloc(width * height * channels, color)
    : randomBytes(width * height * channels);
  const image = sharp(raw, { raw: { width, height, channels } });
  return format === 'png'
    ? image.png().toBuffer()
    : format === 'webp'
      ? image.webp().toBuffer()
      : image.jpeg({ quality: 80 }).toBuffer();
}

export function formWith(fields, files = [], fieldName = 'files') {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) form.append(key, String(value));
  }
  for (const file of files) {
    form.append(fieldName, new Blob([file.buffer], { type: file.type ?? 'image/jpeg' }), file.name);
  }
  return form;
}

export const jpeg = async (name = 'anh.jpg', options) => ({
  buffer: await imageBuffer(options),
  name,
  type: 'image/jpeg',
});

/** Ngày lịch Việt Nam của đồng hồ giả, cộng thêm `offset` ngày. */
export const day = (clock, offset = 0) => {
  const base = new Date(clock.now().getTime() + 7 * 3600_000 + offset * 86_400_000);
  return base.toISOString().slice(0, 10);
};

/**
 * Dựng sẵn một nhà vườn Hoạt động có hồ sơ công khai, một sản phẩm đang hiển thị với một lô đã công
 * bố, đi qua đúng các API nghiệp vụ; nhờ đó các kịch bản báo giá có "nhà vườn phù hợp" thật.
 */
export async function makeArtisan(ctx, admin, options = {}) {
  const tag = uniq('nv');
  const email = `${tag}@test.example`;
  const categories = (await new Client(ctx.url).get('/api/categories')).body;
  const category = categories.find((c) => c.slug === (options.category ?? 'hoa-cuc'));
  const registration = await new Client(ctx.url).request('POST', '/api/artisans/register', {
    form: formWith(
      {
        email,
        password: PASSWORD,
        ownerName: 'Chủ hộ thử nghiệm',
        phone: '0912345678',
        name: options.name ?? `Vườn thử ${tag}`,
        address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
        mainCategoryId: category.id,
      },
      [await jpeg('minh-chung.jpg', { width: 400, height: 300 })],
    ),
  });
  if (registration.status !== 201)
    throw new Error(`Đăng ký lỗi ${JSON.stringify(registration.body)}`);
  const artisan = new Client(ctx.url);
  await artisan.login(email);
  let me = (await artisan.get('/api/artisans/me')).body;
  const approved = await admin.post(`/api/admin/artisans/${me.id}/approve`, {
    version: me.version,
  });
  if (approved.status !== 200) throw new Error(`Duyệt lỗi ${JSON.stringify(approved.body)}`);
  me = (await artisan.get('/api/artisans/me')).body;
  await artisan.put('/api/artisans/me/public', {
    name: me.registration.name,
    address: me.registration.address,
    mainCategoryId: category.id,
    story:
      'Câu chuyện làm nghề của gia đình: ba thế hệ trồng hoa trên đất Tây Tựu, giữ nếp chăm sóc từng luống hoa mỗi sáng sớm.',
    showPhone: true,
  });
  await artisan.request('POST', '/api/media', {
    form: formWith({ ownerType: 'artisan-avatar', ownerId: me.id }, [
      await jpeg('a.jpg', { width: 300, height: 300 }),
    ]),
  });
  await artisan.request('POST', '/api/media', {
    form: formWith({ ownerType: 'artisan-garden', ownerId: me.id }, [
      await jpeg('v.jpg', { width: 400, height: 300 }),
    ]),
  });
  const located = await artisan.put('/api/artisans/me/location', { lat: 21.07, lng: 105.73 });
  if (located.status !== 200) throw new Error(`Vị trí lỗi ${JSON.stringify(located.body)}`);
  const product = (
    await artisan.post('/api/my/products', {
      name: options.productName ?? `Cúc thử nghiệm ${tag}`,
      categoryId: category.id,
      form: 'cut',
      description: 'Hoa cúc cắt cành thử nghiệm, cành dài 60 cm, nụ vừa hé.',
      unit: 'canh',
      referencePrice: 4000,
    })
  ).body;
  await artisan.request('POST', '/api/media', {
    form: formWith({ ownerType: 'product', ownerId: product.id }, [
      await jpeg('sp.jpg', { width: 500, height: 400 }),
    ]),
  });
  const batch = (
    await artisan.post('/api/my/batches', {
      productId: product.id,
      name: 'Lứa thử nghiệm',
      startDate: day(ctx.clock, -10),
      story: 'Câu chuyện của lô thử nghiệm: trồng, chăm sóc và thu hoạch trong mười ngày qua.',
    })
  ).body;
  const milestone = await artisan.request('POST', `/api/my/batches/${batch.id}/milestones`, {
    form: formWith(
      { stage: 'Xuống giống', doneOn: day(ctx.clock, -9), requestKey: `${uniq('rk')}abcd` },
      [await jpeg('mo.jpg', { width: 500, height: 400 })],
    ),
  });
  if (milestone.status !== 201) throw new Error(`Mốc lỗi ${JSON.stringify(milestone.body)}`);
  await artisan.post(`/api/my/batches/${batch.id}/publish`);
  const shown = await artisan.post(`/api/my/products/${product.id}/show`);
  if (shown.status !== 200) throw new Error(`Hiển thị lỗi ${JSON.stringify(shown.body)}`);
  return { client: artisan, email, profileId: me.id, slug: me.slug, product, batch };
}

export async function makeBuyer(ctx, label = 'buyer') {
  const client = new Client(ctx.url);
  const email = `${uniq(label)}@test.example`;
  const result = await client.post('/api/auth/register', {
    email,
    password: PASSWORD,
    fullName: 'Khách mua thử',
    phone: '0987654321',
  });
  if (result.status !== 201)
    throw new Error(`Đăng ký khách mua lỗi ${JSON.stringify(result.body)}`);
  return { client, email, id: result.body.user.id };
}

export async function adminClient(ctx) {
  const client = new Client(ctx.url);
  await client.login(ADMIN.email, ADMIN.password);
  return client;
}
