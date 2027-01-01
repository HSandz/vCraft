import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from './fixtures';
import { lotNameParts } from '../../apps/web/src/features/traceability/lot-name';
import { expect } from '@playwright/test';
import { proofImage, registerMember } from './accounts';
import { verifyBuyer } from './verification';

// Dữ liệu nghiệp vụ lấy từ API thật; chỉ chặn mạng trong các ca kiểm thử lỗi có chủ đích.
test('KB-01: tham quan từ trang chủ đến hoa, nhật ký, nhà vườn và ghim bản đồ', async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  const csp: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/Content Security Policy|violates.*directive/i.test(m.text())) csp.push(m.text());
  });
  const flowerResponse = await request.get('/api/products?category=hoa-cuc');
  expect(flowerResponse.ok()).toBe(true);
  const flowers = await flowerResponse.json();
  expect(flowers.items.length).toBeGreaterThan(0);
  const product = flowers.items[0];
  const detail = await (await request.get(`/api/products/${product.slug}`)).json();
  await page.goto('/');
  await expect(page).toHaveTitle('Hoa Tây Tựu · vBloom');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Đêm thắp đèn.Ngày nở hoa.');
  // Hàng loại hoa đang mùa ở đầu mục "Sắc hoa" dẫn vào danh mục đã lọc; ngoài vụ cúc thì mở thẳng.
  const chrysanthemum = page
    .getByRole('navigation', { name: /^Loại hoa có trong tháng \d+$/ })
    .getByRole('link', { name: 'Hoa cúc', exact: true });
  await expect(page.locator('#hoa-theo-mua article').first()).toBeVisible();
  if (await chrysanthemum.count()) await chrysanthemum.click();
  else await page.goto('/hoa?phan-loai=hoa-cuc');
  await expect(page).toHaveURL(/loai=hoa-cuc/);
  await page
    .getByRole('button', { name: 'Hoa cúc', exact: true })
    .and(page.locator('[aria-haspopup="dialog"]'))
    .press('Enter');
  await expect(
    page
      .getByRole('dialog', { name: 'Chọn loại hoa' })
      .getByRole('button', { name: 'Hoa cúc', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('main').getByRole('status')).toContainText(
    `${flowers.total} sản phẩm hoa`,
  );
  // TK-31: thẻ danh mục bỏ nhãn "Đang mùa" trên ảnh.
  await expect(page.locator('main article').getByText('Đang mùa', { exact: true })).toHaveCount(0);
  const productLink = page
    .getByRole('link', { name: `Xem ${product.name}`, exact: true })
    .and(page.locator(`a[href="/hoa/${product.slug}"]`));
  await expect(productLink).toHaveCount(1);
  await productLink.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(detail.name);
  // TK-31: bỏ lưới 12 ô, thay bằng một dòng "Mùa hoa".
  await expect(page.getByText('Mùa hoa', { exact: true })).toBeVisible();
  await expect(page.locator('ul[aria-label="Lịch mùa hoa"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Mốc gần nhất' })).toBeVisible();
  await expect(page.getByRole('tab', { selected: true })).toHaveAttribute(
    'id',
    `tab-${detail.batches[0].code}`,
  );
  await page.getByRole('link', { name: 'Gặp nhà vườn', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(detail.artisan.name);
  await page.locator('a[href^="/ban-do?vuon="]').filter({ hasText: 'Bản đồ' }).click();
  const sheet = page.getByRole('complementary', { name: /^Chi tiết / });
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(detail.artisan.name);
  await expect(page.locator('.leaflet-popup-content')).toHaveCount(0);
  const mapData = await (await request.get('/api/map/artisans')).json();
  // Điểm chung của làng (QT-BD-10) có ghim riêng; phép đếm này chỉ đếm ghim nhà vườn như trước.
  const gardenPins = page.locator('.leaflet-marker-icon:not(.landmark-marker)');
  await expect(gardenPins).toHaveCount(mapData.items.length);
  await page.getByLabel('Chỉ hiện vườn đang mở cửa').check();
  await expect(page).toHaveURL(/dang-mo=1/);
  const open = mapData.items.filter((p: { visit: { state: string } }) => p.visit.state === 'open');
  await expect(gardenPins).toHaveCount(open.length);
  if (!open.length)
    await expect(page.getByRole('heading', { name: 'Chưa có vườn đang mở cửa' })).toBeVisible();
  await page.getByLabel('Chỉ hiện vườn đang mở cửa').uncheck();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('radio', { name: 'Danh sách', exact: true }).check();
  await page
    .getByRole('button', { name: /Xem ghim$/ })
    .first()
    .click();
  await expect(sheet.getByRole('link', { name: 'Xem hồ sơ' })).toHaveAttribute(
    'href',
    `/nha-vuon/${mapData.items[0].slug}?muc=lich-don`,
  );
  await expect(sheet.getByRole('link', { name: 'Xem hồ sơ' })).toBeVisible();
  await expect(page.locator('.leaflet-popup-content')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  expect(csp).toEqual([]);
});

test('KB-02 phần đọc: đổi lô giữ nhật ký riêng và URL QR mở trực tiếp', async ({
  page,
  request,
}) => {
  const products = await (await request.get('/api/products?artisan=vuon-cuc-ong-lam')).json();
  let selected;
  for (const item of products.items) {
    const detail = await (await request.get(`/api/products/${item.slug}`)).json();
    if (detail.batches.length >= 2) {
      selected = detail;
      break;
    }
  }
  expect(selected, 'Cần dữ liệu demo có hai lô của cùng sản phẩm').toBeTruthy();
  const first = selected.batches[0];
  const second = selected.batches[1];
  const traceA = await (await request.get(`/api/trace/${first.code}`)).json();
  const traceB = await (await request.get(`/api/trace/${second.code}`)).json();
  await page.goto(`/hoa/${selected.slug}`);
  const panel = page.getByRole('tabpanel');
  const stagesA = traceA.milestones.map((m: { stage: string }) => m.stage);
  const stagesB = traceB.milestones.map((m: { stage: string }) => m.stage);
  const titles = panel.getByRole('heading', { level: 4 });
  await expect(titles).toHaveText(stagesA.slice(-1));
  const documentId = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('tab', { selected: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(`#tab-${second.code}`)).toBeFocused();
  await expect(titles).toHaveText(stagesA.slice(-1));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`lo=${second.code}`));
  await expect(titles).toHaveText(stagesB.slice(-1));
  await expect(panel.locator('time')).toHaveAttribute('datetime', traceB.milestones.at(-1).doneOn);
  const latestA = traceA.milestones.at(-1)?.description;
  const latestB = traceB.milestones.at(-1)?.description;
  if (latestB) await expect(panel).toContainText(latestB);
  // Dữ liệu demo có thể dùng chung một mô tả mốc ở hai lô; chỉ đòi lô A không rò sang lô B khi B không có mô tả đó.
  const shownB = traceB.milestones.slice(-1).map((m: { description: string }) => m.description);
  if (latestA && !shownB.includes(latestA)) await expect(panel).not.toContainText(latestA);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentId);
  await page.getByRole('link', { name: 'Xem trọn câu chuyện lứa này' }).click();
  await expect(page).toHaveURL(`/lo/${second.code}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(lotNameParts(traceB.name).title);
  await expect(page.locator('main')).toContainText(traceB.story);
  const chapters = page.locator('ol > li[id^="moc-"]');
  await expect(chapters).toHaveCount(stagesB.length);
  for (const [i, stage] of stagesB.entries()) await expect(chapters.nth(i)).toContainText(stage);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(lotNameParts(traceB.name).title);
  await page.goto(`/lo/${first.code}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(lotNameParts(traceA.name).title);
  await expect(chapters).toHaveCount(stagesA.length);
  for (const [i, stage] of stagesA.entries()) await expect(chapters.nth(i)).toContainText(stage);
});

test('lọc, phân trang và nút lùi không tải lại tài liệu; danh sách không tải bản large', async ({
  page,
}) => {
  const large: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/media\/[^/]+\/large/.test(r.url())) large.push(r.url());
  });
  await page.goto('/hoa');
  await expect(page.locator('main').getByRole('status')).toContainText('sản phẩm hoa');
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await expect(page).toHaveURL(/trang=2/);
  await expect(page.locator('main').getByRole('status')).toContainText('Trang 2');
  await page.getByRole('button', { name: 'Loại hoa', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Chọn loại hoa' })
    .getByRole('button', { name: 'Hoa cúc', exact: true })
    .click();
  await expect(page).toHaveURL(/phan-loai=hoa-cuc/);
  await page
    .getByRole('button', { name: 'Hoa cúc', exact: true })
    .and(page.locator('[aria-haspopup="dialog"]'))
    .press('Enter');
  await expect(
    page
      .getByRole('dialog', { name: 'Chọn loại hoa' })
      .getByRole('button', { name: 'Hoa cúc', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(page).toHaveURL(/trang=2/);
  await page.getByLabel('Tìm hoa', { exact: true }).fill('khongcotenkieunay');
  await page.getByLabel('Tìm hoa', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Chưa tìm thấy hoa phù hợp' })).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  await expect(page.locator('main').getByRole('status')).toContainText('sản phẩm hoa');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
  expect(large).toEqual([]);
});

test('tải, lỗi mạng, thử lại và ba lỗi truy xuất có hướng xử lý riêng', async ({
  page,
  request,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/products?*', async (route) => {
    await gate;
    await route.abort();
  });
  await page.goto('/hoa');
  await expect(
    page.getByRole('status', { name: '' }).filter({ hasText: 'Đang tìm hoa' }),
  ).toBeVisible();
  release();
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toBeVisible({
    timeout: 15000,
  });
  await page.unroute('**/api/products?*');
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.locator('main').getByRole('status')).toContainText('sản phẩm hoa');
  await page.goto('/tra-cuu');
  await page.getByRole('textbox', { name: 'Mã lô hoa' }).fill('không đúng');
  await page.getByRole('button', { name: 'Tra cứu lô hoa' }).click();
  await expect(page.getByRole('alert')).toContainText('Kiểm tra lại mã trên tem');
  await page.getByRole('textbox', { name: 'Mã lô hoa' }).fill('TT-0000-9999');
  await page.getByRole('button', { name: 'Tra cứu lô hoa' }).click();
  await expect(page).toHaveURL('/lo/TT-0000-9999');
  await expect(page.getByRole('heading', { name: 'Không tìm thấy mã lô' })).toBeVisible();
  // Xác định mã nháp/thu hồi qua API chủ hộ, không thay đổi dữ liệu demo.
  for (const [status, title, email] of [
    ['draft', 'Lô hoa chưa được công bố', 'vuoncuclam@demo.vbloom.example'],
    ['revoked', 'Lô hoa đã bị thu hồi', 'layongiabao@demo.vbloom.example'],
  ]) {
    const login = await request.post('/api/auth/login', {
      headers: { 'X-vCraft-Request': '1' },
      data: { email, password: 'Demo12345' },
    });
    expect(login.ok()).toBe(true);
    const batches = await (await request.get(`/api/my/batches?status=${status}`)).json();
    const batch = batches.items.find((b: { status: string }) => b.status === status);
    expect(batch, `Thiếu lô demo ${status}`).toBeTruthy();
    await page.goto(`/lo/${batch.code}`);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await request.post('/api/auth/logout', { headers: { 'X-vCraft-Request': '1' } });
});

test('phiên thật, quay lại URL ban đầu, từ chối sai vai trò và đăng xuất', async ({ page }) => {
  await page.goto('/yeu-cau-bao-gia/demo?nguon=qr');
  await expect(page).toHaveURL(/dang-nhap\?tiep-tuc=/);
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  const command = page.waitForRequest(
    (r) => r.url().endsWith('/api/auth/login') && r.method() === 'POST',
  );
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  expect((await command).headers()['x-vcraft-request']).toBe('1');
  await expect(page).toHaveURL('/yeu-cau-bao-gia/demo?nguon=qr');
  await page.goto('/quan-tri/duyet-nha-vuon/demo');
  await expect(
    page.getByRole('heading', { name: 'Bạn không đủ quyền xem nội dung này' }),
  ).toBeVisible();
  // TK-36: đăng xuất nằm trong menu tài khoản, còn sai vai trò có đường về không gian riêng.
  await expect(page.getByRole('link', { name: 'Về không gian của tôi' })).toHaveAttribute(
    'href',
    '/khach-hang',
  );
  const header = page.locator('#root > header');
  const mobileMenu = header.getByRole('button', { name: /^Menu/ });
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  else await header.locator('button[popovertarget="account-menu"]').click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/don-hang');
  await expect(page).toHaveURL(/dang-nhap/);
});

test('đăng ký: validation trước gửi; lỗi email 422 giữ nội dung và chuẩn hóa điện thoại', async ({
  page,
}) => {
  await page.goto('/dang-ky');
  let commands = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/auth/register')) commands++;
  });
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(page.getByText('Nhập email hợp lệ.', { exact: true })).toBeVisible();
  expect(commands).toBe(0);
  await page.getByLabel('Email', { exact: true }).fill('KHACHMUA1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Nguyễn Thử Nghiệm');
  const consent = page.getByRole('checkbox', { name: /Nghị định 13/ });
  const read = page.getByRole('button', { name: /Đọc cách xử lý dữ liệu/ });
  await read.press('Enter');
  const terms = page.getByRole('dialog', { name: 'Dữ liệu cá nhân và điều khoản vận hành' });
  await expect(terms).toBeVisible();
  await expect(terms).toContainText('Quyền kiểm soát và liên hệ');
  await page.keyboard.press('Escape');
  await expect(terms).not.toBeVisible();
  await expect(read).toBeFocused();
  await expect(consent).not.toBeChecked();
  await expect(page.getByLabel('Họ và tên', { exact: true })).toHaveValue('Nguyễn Thử Nghiệm');
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue('Demo12345');
  expect(commands).toBe(0);
  await consent.check();
  const command = page.waitForRequest((r) => r.url().endsWith('/api/auth/register'));
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  expect((await command).postDataJSON()).toMatchObject({
    email: 'khachmua1@demo.vbloom.example',
    fullName: 'Nguyễn Thử Nghiệm',
    privacyConsent: true,
  });
  await expect(page.locator('#email-error')).toBeVisible();
  await expect(page.getByLabel('Họ và tên')).toHaveValue('Nguyễn Thử Nghiệm');
  // Đăng ký tối thiểu: không hỏi số điện thoại (hỏi khi lưu địa chỉ hoặc mở nhà vườn).
  await expect(page.getByLabel('Số điện thoại')).toHaveCount(0);
});

test('404 chung, tin an toàn, nguồn ảnh và bản đồ lỗi nền vẫn dùng được', async ({
  page,
  request,
}) => {
  await page.goto('/khong-ton-tai');
  await expect(
    page.getByRole('heading', { name: 'Lối này chưa có hoa.', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Về trang chủ', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Đêm thắp đèn.');
  const missing = await request.get('/api/unknown');
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toMatchObject({ code: 'NOT_FOUND' });
  const news = await (await request.get('/api/news')).json();
  const detail = await (await request.get(`/api/news/${news.items[0].slug}`)).json();
  await page.goto('/tin-tuc');
  await expect(page.locator('main')).not.toContainText(/minh họa|demo|ví dụ/i);
  await expect(page.getByRole('contentinfo')).not.toContainText(/demo/i);
  // TK-26: tin ghim đầu hiện trong dải "Lịch cần biết" bằng tiêu đề; thân bài dựng thành
  // đoạn, tiêu đề phụ và danh sách nên đối chiếu từng dòng chữ sau khi bỏ ký hiệu khối.
  await expect(page.getByRole('link', { name: detail.title, exact: true }).first()).toBeVisible();
  await page.goto(`/tin-tuc/${detail.slug}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(detail.title);
  const lines = detail.body
    .split('\n')
    .map((line: string) => line.replace(/^(#{2,3} |- |> )/, '').trim())
    .filter(Boolean);
  expect(lines.length).toBeGreaterThan(2);
  for (const line of lines) await expect(page.locator('main')).toContainText(line);
  await expect(page.locator('main')).not.toContainText(/minh họa|demo|ví dụ/i);
  await expect(page.getByRole('contentinfo')).not.toContainText(/demo/i);
  expect(await page.locator('main script').count()).toBe(0);
  await page.goto('/nguon-anh');
  await expect(page.locator('main ol li')).toHaveCount(29);
  // Số ảnh lấy từ manifest nguồn: trang phải liệt kê đủ mọi ảnh, không phụ thuộc đợt sinh ảnh.
  const assets = JSON.parse(
    readFileSync('apps/api/seed-assets/generated/manifest.json', 'utf8'),
  ) as { role: string }[];
  const identity = assets.filter((a) => a.role === 'brand' || a.role === 'still').length;
  for (const [title, count] of [
    ['Ảnh nhận diện và tĩnh vật', identity],
    ['Ảnh dùng trong dữ liệu', assets.length - identity],
  ] as const) {
    await page.getByText(`${title}: ${count} ảnh`, { exact: true }).click();
    await expect(page.locator('main details').filter({ hasText: title }).locator('li')).toHaveCount(
      count,
    );
  }
  await expect(page.locator('body')).not.toContainText(/demo|minh họa/i);
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.goto('/ban-do');
  await expect(page.getByRole('alert')).toContainText('Chưa tải được nền bản đồ');
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('button', { name: 'Mở danh sách nhà vườn', exact: true }).click();
  await expect(page.getByRole('button', { name: /Xem ghim$/ }).first()).toBeVisible();
});

test('hồ sơ nhà vườn: nhiều ảnh, xác nhận, tiến trình và lỗi thật từ máy chủ', async ({
  page,
  request,
}) => {
  const categories = await (await request.get('/api/categories')).json();
  const email = `mo-vuon-${randomUUID().slice(0, 8)}@test.example`;
  await registerMember(page.request, { email, password: 'Demo12345', fullName: 'Nguyễn Kiểm Tra' });
  await verifyBuyer(page.request, email);
  await page.goto('/mo-nha-vuon');
  await page.getByLabel('Số điện thoại', { exact: true }).fill('+84 912 345 678');
  await page.getByLabel('Tên nhà vườn', { exact: true }).fill('Nhà vườn kiểm tra');
  await page
    .getByLabel('Địa chỉ vườn tại Tây Tựu', { exact: true })
    .fill('Thôn Tây Tựu, phường Tây Tựu, Hà Nội');
  await page.getByLabel('Loại hoa chính', { exact: true }).selectOption(categories[0].id);
  await page
    .getByLabel('Ảnh minh chứng', { exact: true })
    .setInputFiles([
      'apps/api/seed-assets/photos/f61103982.jpg',
      'apps/api/seed-assets/photos/f61104286.jpg',
    ]);
  await expect(page.getByRole('button', { name: 'Bỏ ảnh 2', exact: true })).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/artisans/apply', async (route) => {
    await gate;
    await route.continue();
  });
  await page.getByRole('button', { name: 'Gửi hồ sơ nhà vườn', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Ban quản lý sẽ nhận thông tin và ảnh minh chứng',
  );
  // Trong lúc hộp xác nhận mở, hồ sơ được nộp ở nơi khác bằng chính phiên này: lần gửi của form
  // nhận lỗi thật 409 FARM_EXISTS từ máy chủ (mỗi tài khoản chỉ một nhà vườn).
  const first = await page.request.post('/api/artisans/apply', {
    headers: { 'X-vCraft-Request': '1' },
    multipart: {
      ownerName: 'Nguyễn Kiểm Tra',
      phone: '0912345678',
      name: 'Nhà vườn nộp trước',
      address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
      mainCategoryId: categories[0].id,
      files: { name: 'mc.jpg', mimeType: 'image/jpeg', buffer: await proofImage() },
    },
  });
  expect(first.status()).toBe(201);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/artisans/apply'));
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đang xử lý…', exact: true })).toBeDisabled();
  await expect(page.getByRole('dialog').getByRole('progressbar')).toBeVisible();
  release();
  const result = await response;
  expect(result.status()).toBe(409);
  expect(result.request().headers()['x-vcraft-request']).toBe('1');
  // Phiên được làm mới nên trang đưa người dùng tới hồ sơ nhà vườn đã có.
  await expect(page).toHaveURL('/quan-ly/ho-so');
});
