import { chooseMenuAction, confirmAction } from './confirm';
import { closeWorkspaceNav, openWorkspaceNav } from './workspace-nav';
import { verifyBuyer } from './verification';
import { markHistoricalOrder, test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, type Route } from '@playwright/test';

const adminEmail = process.env.ADMIN_EMAIL || 'quantri@vbloom.example';
const adminPassword = process.env.ADMIN_PASSWORD || 'Admin12345';
const demoPassword = 'Demo12345';
const buyerEmail = 'khachmua1@demo.vbloom.example';
const artisanEmail = 'vuoncuclam@demo.vbloom.example';
const samplePhoto = readFileSync('apps/api/seed-assets/photos/f61103982.jpg');

const unique = () => randomUUID().slice(0, 8);
const vnDay = (offset = 0) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

function trackErrors(page: Page, extraAllowed: string[] = []) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Lỗi HTTP 401/429 chủ đích khi kiểm tra đăng nhập sai hoặc giới hạn tần suất không phải lỗi runtime JS.
      const allowed = ['401', 'status of 429', ...extraAllowed];
      if (!allowed.some((item) => text.includes(item))) errors.push(`console: ${text}`);
    }
  });
  return errors;
}

async function noHorizontalOverflow(page: Page) {
  const diff = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(diff).toBeLessThanOrEqual(1);
}

async function maybeShot(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  const width = page.viewportSize()?.width ?? 1440;
  await page.screenshot({ path: join(dir, `${name}-${width}.png`), fullPage: true });
}

async function login(page: Page, email: string, password = demoPassword) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

test.describe('Vòng 10 — Xác thực và tài khoản (A.1–A.8)', () => {
  test('header, footer, bố cục thẻ và lỗi đăng nhập có tiêu điểm + liên kết quên mật khẩu', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    const width = page.viewportSize()!.width;
    const isDesktop = width >= 1101;

    await page.goto('/dang-nhap');
    await expect(page.locator('main aside img')).toHaveCount(1);
    if (isDesktop) {
      await expect(
        page.locator('header').getByRole('link', { name: 'Đăng ký', exact: true }),
      ).toHaveAttribute('href', '/dang-ky');
    }
    await expect(
      page.locator('footer').getByRole('heading', { name: 'Ghé thăm Tây Tựu' }),
    ).toHaveCount(0);
    await expect(page.locator('footer')).toContainText('Ban quản lý làng hoa Tây Tựu');
    // B5: trên trang ngắn, chân trang bám đáy khung nhìn.
    const loginFooterBox = await page.locator('footer').boundingBox();
    expect(loginFooterBox!.y + loginFooterBox!.height).toBeGreaterThanOrEqual(
      page.viewportSize()!.height - 2,
    );
    await expect(page.locator('main')).toContainText('Chưa có tài khoản?');
    await expect(page.locator('main').getByRole('link', { name: 'Quên mật khẩu?' })).toBeVisible();
    await noHorizontalOverflow(page);

    // C4: nút busy giữ tiêu điểm bàn phím, dùng aria-disabled="true" và chặn gửi lặp.
    let loginRequests = 0;
    let releaseLogin!: () => void;
    const loginGate = new Promise<void>((resolve) => {
      releaseLogin = resolve;
    });
    const loginHandler = async (route: Route) => {
      loginRequests += 1;
      await loginGate;
      await route.continue();
    };
    await page.route('**/api/auth/login', loginHandler);
    await page.getByLabel('Email', { exact: true }).fill(buyerEmail);
    await page.getByLabel('Mật khẩu', { exact: true }).fill('SaiMatKhau123');
    const loginBtn = page.locator('main form button[type="submit"]');
    await expect(loginBtn).toHaveText('Đăng nhập');
    await loginBtn.focus();
    await page.keyboard.press('Enter');
    await expect(loginBtn).toHaveText('Đang gửi…');
    await expect(loginBtn).toHaveAttribute('aria-busy', 'true');
    await expect(loginBtn).toHaveAttribute('aria-disabled', 'true');
    await expect(loginBtn).not.toHaveAttribute('disabled', '');
    await expect(loginBtn).toBeFocused();
    await page.keyboard.press('Enter');
    expect(loginRequests).toBe(1);
    const loginResponse = page.waitForResponse('**/api/auth/login');
    releaseLogin();
    await loginResponse;
    await page.unroute('**/api/auth/login', loginHandler);

    // Sai mật khẩu: hộp alert nhận focus và chứa liên kết Quên mật khẩu?
    const alert = page.locator('main [role="alert"]');
    await expect(alert).toBeVisible();
    await expect(alert).toBeFocused();
    await expect(alert.getByRole('link', { name: 'Quên mật khẩu?' })).toBeVisible();

    // Các route auth còn lại đều hiển thị Đăng nhập ở góc phải header + footer tối giản + bố cục chia đôi (§5.7)
    await page.goto('/dang-ky');
    await expect(page.locator('main aside img')).toHaveCount(1);
    if (isDesktop) {
      await expect(
        page.locator('header').getByRole('link', { name: 'Đăng nhập', exact: true }),
      ).toHaveAttribute('href', '/dang-nhap');
    }

    await page.goto('/dang-ky/nha-vuon');
    await expect(page.locator('main fieldset > legend', { hasText: 'Tài khoản' })).toBeVisible();
    await expect(page.locator('main fieldset > legend', { hasText: 'Nhà vườn' })).toBeVisible();
    await expect(page.locator('main fieldset > legend', { hasText: 'Minh chứng' })).toBeVisible();
    // B8: đầu mục "Tài khoản" có đường ngăn giống "Nhà vườn".
    const firstFieldsetBorder = await page
      .locator('main fieldset')
      .nth(0)
      .evaluate((el) => getComputedStyle(el).borderTopWidth);
    const secondFieldsetBorder = await page
      .locator('main fieldset')
      .nth(1)
      .evaluate((el) => getComputedStyle(el).borderTopWidth);
    expect(firstFieldsetBorder).toBe(secondFieldsetBorder);
    expect(parseFloat(firstFieldsetBorder)).toBeGreaterThan(0);
    if (isDesktop) {
      await expect(
        page.locator('header').getByRole('link', { name: 'Đăng nhập', exact: true }),
      ).toBeVisible();
      const asidePos = await page
        .locator('main aside')
        .evaluate((el) => getComputedStyle(el).position);
      expect(asidePos).toBe('sticky');
    }
    await noHorizontalOverflow(page);

    await page.goto('/quen-mat-khau');
    await expect(page.locator('main aside img')).toHaveCount(1);
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    const forgotFooterBox = await page.locator('footer').boundingBox();
    expect(forgotFooterBox!.y + forgotFooterBox!.height).toBeGreaterThanOrEqual(
      page.viewportSize()!.height - 2,
    );
    if (isDesktop) {
      await expect(
        page.locator('header').getByRole('link', { name: 'Đăng nhập', exact: true }),
      ).toBeVisible();
    }
    await noHorizontalOverflow(page);

    await page.goto('/dat-lai-mat-khau?token=khong-hop-le');
    await expect(page.locator('main aside img')).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('báo lỗi 429 thật khi vượt giới hạn 3 lần/giờ và trang /tai-khoan dùng lưới 2 cột + Notice', async ({
    page,
  }) => {
    // Ca này cố ý gửi sai mật khẩu hiện tại trên /tai-khoan để kiểm tra hiển thị Notice 422.
    const errors = trackErrors(page, ['status of 422']);
    const limitEmail = `gioihan-${unique()}@test.example`;
    for (let i = 0; i < 3; i += 1) {
      const res = await page.request.post('/api/auth/password-reset/request', {
        headers: { 'X-vCraft-Request': '1' },
        data: { email: limitEmail },
      });
      expect(res.status()).toBe(202);
    }

    await page.goto('/quen-mat-khau');
    await page.getByLabel('Email', { exact: true }).fill(limitEmail);
    await page.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
    await expect(page.getByRole('alert')).toContainText('quá nhiều lần');

    await login(page, buyerEmail);
    await page.goto('/tai-khoan');
    await expect(page.locator('main dl')).toBeVisible();
    await expect(page.locator('main dl')).toContainText('Trạng thái');
    await expect(page.locator('main dl')).toContainText('Đang hoạt động');
    await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill('SaiMatKhau1');
    await page.getByLabel('Mật khẩu mới', { exact: true }).fill('MatkhauMoi9');
    await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
    await expect(page.locator('main div[role="alert"]')).toContainText('Vui lòng kiểm tra');
    await expect(page.locator('#currentPassword-error')).toBeVisible();
    await noHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test('A1 hồi quy: sửa lỗi ở form đặt lại mật khẩu xóa sạch aria-invalid và vẫn hiện lỗi máy chủ (429 / token sai)', async ({
    page,
  }) => {
    const errors = trackErrors(page, ['status of 429', 'status of 400']);
    await page.goto(`/dat-lai-mat-khau?token=${'a'.repeat(43)}`);

    const newPwd = page.getByLabel('Mật khẩu mới', { exact: true });
    const confirmPwd = page.getByLabel('Nhập lại mật khẩu mới', { exact: true });
    const submitBtn = page.getByRole('button', { name: 'Đặt mật khẩu mới', exact: true });

    await newPwd.fill('abc');
    await submitBtn.click();
    await expect(newPwd).toHaveAttribute('aria-invalid', 'true');
    await expect(confirmPwd).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#newPassword-error')).toBeVisible();
    await expect(page.locator('#confirm-error')).toBeVisible();

    // C1: danh sách quy tắc không giữ aria-live; live region tổng hợp báo số điều kiện còn lại.
    await expect(page.locator('#password-rules')).not.toHaveAttribute('aria-live', /.+/);

    await newPwd.fill('MatKhauHopLe1');
    await confirmPwd.fill('MatKhauHopLe1');
    await expect(newPwd).not.toHaveAttribute('aria-invalid', 'true');
    await expect(confirmPwd).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#newPassword-error')).toHaveCount(0);
    await expect(page.locator('#confirm-error')).toHaveCount(0);
    await expect(page.locator('form [aria-live="polite"]')).toHaveText('Mật khẩu đã đạt yêu cầu');

    // Ép lỗi máy chủ 429 sau khi đã xóa lỗi trường -> Notice lỗi máy chủ vẫn phải hiển thị.
    await page.route('**/api/auth/password-reset/confirm', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'TOO_MANY_REQUESTS',
          message: 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.',
        }),
      }),
    );
    await submitBtn.click();
    await expect(page.locator('main [role="alert"]')).toContainText('quá nhiều lần');

    // Gỡ chặn và gửi thật với token sai -> máy chủ trả 400 RESET_TOKEN_INVALID, hiện Notice lỗi hết hạn.
    await page.unroute('**/api/auth/password-reset/confirm');
    await submitBtn.click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Liên kết đã hết hạn' }),
    ).toBeVisible();
    await expect(page.locator('main [role="alert"]')).toContainText('không hợp lệ hoặc đã hết hạn');

    expect(errors).toEqual([]);
  });
});

test.describe('Vòng 10 — Khung làm việc, bộ lọc, tổng quan và thông báo (C.1–C.5, D)', () => {
  test('thanh điều hướng đủ Thông báo/Tài khoản, nhóm BQL, thẻ đếm, bộ lọc chip và tin nhà vườn không lặp', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    const width = page.viewportSize()!.width;
    const isDesktop = width >= 768;

    // Khách mua: tổng quan có bốn thẻ, danh sách đơn sỉ giữ bộ lọc chip và Xóa bộ lọc.
    await login(page, buyerEmail);
    await expect(page).toHaveURL(/\/khach-hang$/);
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(4);
    const nav = await openWorkspaceNav(page);
    await expect(nav.getByRole('link', { name: /^Thông báo/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tài khoản' })).toBeVisible();
    // B4 & C2: Đơn sỉ dùng nhãn "n đơn trễ hạn" tông danger; span số không mang aria-label.
    const buyerOrdersLink = nav.getByRole('link', { name: /Đơn sỉ \d+ đơn trễ hạn/ });
    await expect(buyerOrdersLink).toBeVisible();
    await expect(buyerOrdersLink.locator('span[aria-hidden="true"]').last()).not.toHaveAttribute(
      'aria-label',
      /.+/,
    );
    const ordersBadgeBg = await buyerOrdersLink
      .locator('span[aria-hidden="true"]')
      .last()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const reqBadgeBg = await nav
      .getByRole('link', { name: /Yêu cầu báo giá \d+ mục cần xử lý/ })
      .locator('span[aria-hidden="true"]')
      .last()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(ordersBadgeBg).not.toBe(reqBadgeBg);
    await closeWorkspaceNav(page);

    await expect(
      page.locator('footer').getByRole('heading', { name: 'Ghé thăm Tây Tựu' }),
    ).toHaveCount(0);
    await expect(page.locator('footer')).toContainText('Ban quản lý làng hoa Tây Tựu');
    await page.goto('/don-hang');
    await page.getByLabel('Trạng thái').selectOption('in_production');
    await expect(page).toHaveURL(/trang-thai=in_production/);
    await expect(page.getByRole('button', { name: /Bỏ lọc Trạng thái/ })).toBeVisible();
    await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
    await expect(page).not.toHaveURL(/trang-thai=/);
    await noHorizontalOverflow(page);

    // Nhà vườn: tổng quan 4 thẻ đếm + tin ghim và lịch điện nước không lặp mục, tin điện/nước ghim chỉ ở cột Lịch cúp điện, nước
    await page.context().clearCookies();
    await login(page, artisanEmail);
    await expect(page).toHaveURL(/\/quan-ly$/);
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(4);
    const newsSection = page.locator('section[aria-labelledby="artisan-news"]');
    const newsLinks = await newsSection
      .locator('a[href^="/tin-tuc/"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(new Set(newsLinks).size).toBe(newsLinks.length);
    const utilityNews = (await (
      await page.request.get('/api/news?category=lich-cup-dien-nuoc&pageSize=5')
    ).json()) as { items: { slug: string; pinned: boolean }[] };
    const pinnedOutage = utilityNews.items.find((item) => item.pinned);
    if (pinnedOutage) {
      const pinnedCol = newsSection
        .getByRole('heading', { level: 3, name: 'Tin ghim' })
        .locator('..');
      const utilityCol = newsSection
        .getByRole('heading', { level: 3, name: 'Lịch cúp điện, nước' })
        .locator('..');
      await expect(utilityCol.locator(`a[href="/tin-tuc/${pinnedOutage.slug}"]`)).toBeVisible();
      await expect(pinnedCol.locator(`a[href="/tin-tuc/${pinnedOutage.slug}"]`)).toHaveCount(0);
    }
    await noHorizontalOverflow(page);

    // Admin: 4 thẻ đếm, Tổng quan đứng riêng, các nhóm dùng <ul> + aria-labelledby ở nhãn thật, danh sách việc cần xử lý bổ sung thông tin
    await page.context().clearCookies();
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/quan-tri$/);
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(4);
    const adminTodo = page.getByRole('region', { name: 'Việc cần xử lý' });
    await expect(adminTodo).toContainText(/Chờ|Quá hạn|Có phần trễ hạn/);
    await expect(adminTodo).not.toContainText(/\d+ mục/);
    await openWorkspaceNav(page);
    // B3 & C3: Tổng quan không nằm trong nhóm "Duyệt & điều phối"
    const approvalGroupList = nav.getByRole('list', { name: 'Duyệt & điều phối' });
    await expect(approvalGroupList).toHaveCount(1);
    await expect(approvalGroupList.getByRole('link', { name: 'Tổng quan' })).toHaveCount(0);
    await expect(nav.getByRole('list', { name: 'Đơn hàng & phản ánh' })).toHaveCount(1);
    await expect(nav.getByRole('list', { name: 'Danh mục & nội dung' })).toHaveCount(1);
    await expect(nav.getByRole('list', { name: 'Cá nhân' })).toHaveCount(1);
    if (isDesktop) {
      await expect(nav).toContainText('Duyệt & điều phối');
      await expect(nav).toContainText('Đơn hàng & phản ánh');
      await expect(nav).toContainText('Danh mục & nội dung');
      expect(await nav.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    } else {
      // B7: trên điện thoại, nút chuyển mục nêu mục đang mở (kể cả mục cuối) và bảng đánh dấu đúng mục đó.
      await page.goto('/quan-tri/tin');
      await expect(
        nav.getByRole('button', { name: /^Chuyển mục, đang ở Tin cộng đồng/ }),
      ).toBeVisible();
      await openWorkspaceNav(page);
      await expect(nav.getByRole('link', { name: 'Tin cộng đồng' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }

    // B6: phân trang ở /hoa dùng cùng một kiểu nút viền rõ cho cả Trang trước (tắt) và Trang sau.
    await page.goto('/hoa');
    const pager = page.getByRole('navigation', { name: 'Phân trang' });
    const prevBtn = pager.getByRole('button', { name: 'Trang trước' });
    const nextBtn = pager.getByRole('button', { name: 'Trang sau' });
    await expect(prevBtn).toBeDisabled();
    await expect(nextBtn).toBeEnabled();
    expect(await prevBtn.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
    expect(await nextBtn.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
    expect(await nextBtn.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe('none');

    await noHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test('thông báo thật từ PostgreSQL: nhóm theo ngày, tab bàn phím, mở là đã đọc và Đánh dấu tất cả', async ({
    browser,
  }) => {
    const tag = unique();
    const freshBuyerEmail = `tb-${tag}@test.example`;
    const context = await browser.newContext({ viewport: test.info().project.use.viewport });
    const grower = await browser.newPage();
    const buyer = await context.newPage();
    const errors = trackErrors(buyer);

    try {
      const reg = await buyer.request.post('/api/auth/register', {
        headers: { 'X-vCraft-Request': '1' },
        data: {
          email: freshBuyerEmail,
          password: 'Matkhau123',
          fullName: `Khách Thông Báo ${tag}`,
          phone: '0987654321',
        },
      });
      expect(reg.status()).toBe(201);
      await verifyBuyer(buyer.request, freshBuyerEmail);
      await login(buyer, freshBuyerEmail, 'Matkhau123');

      const cats = (await (await buyer.request.get('/api/categories')).json()) as {
        id: string;
        slug: string;
      }[];
      const hoaCucId = cats.find((c) => c.slug === 'hoa-cuc')!.id;
      const headers = { 'X-vCraft-Request': '1' };
      const req1 = await buyer.request.post('/api/quotation-requests', {
        headers,
        data: {
          categoryId: hoaCucId,
          title: `Thử thông báo 1 ${tag}`,
          specification: 'Hoa cúc vàng cắt cành đạt chuẩn xuất sỉ thử nghiệm.',
          quantity: 1000,
          unit: 'canh',
          neededOn: vnDay(20),
          receiveMethod: 'pickup',
          scope: 'general',
          contactName: 'Khách Thông Báo',
          contactPhone: '0987654321',
          contactEmail: freshBuyerEmail,
        },
      });
      expect(req1.status()).toBe(201);
      const id1 = (await req1.json()).id as string;
      expect(
        (await buyer.request.post(`/api/quotation-requests/${id1}/send`, { headers })).status(),
      ).toBe(200);

      const req2 = await buyer.request.post('/api/quotation-requests', {
        headers,
        data: {
          categoryId: hoaCucId,
          title: `Thử thông báo 2 ${tag}`,
          specification: 'Hoa cúc vàng cắt cành đợt hai đạt chuẩn thử nghiệm.',
          quantity: 1200,
          unit: 'canh',
          neededOn: vnDay(22),
          receiveMethod: 'pickup',
          scope: 'general',
          contactName: 'Khách Thông Báo',
          contactPhone: '0987654321',
          contactEmail: freshBuyerEmail,
        },
      });
      expect(req2.status()).toBe(201);
      const id2 = (await req2.json()).id as string;
      expect(
        (await buyer.request.post(`/api/quotation-requests/${id2}/send`, { headers })).status(),
      ).toBe(200);

      const req3 = await buyer.request.post('/api/quotation-requests', {
        headers,
        data: {
          categoryId: hoaCucId,
          title: `Thử thông báo 3 ${tag}`,
          specification: 'Hoa cúc vàng cắt cành đợt ba đạt chuẩn thử nghiệm.',
          quantity: 1400,
          unit: 'canh',
          neededOn: vnDay(24),
          receiveMethod: 'pickup',
          scope: 'general',
          contactName: 'Khách Thông Báo',
          contactPhone: '0987654321',
          contactEmail: freshBuyerEmail,
        },
      });
      expect(req3.status()).toBe(201);
      const id3 = (await req3.json()).id as string;
      expect(
        (await buyer.request.post(`/api/quotation-requests/${id3}/send`, { headers })).status(),
      ).toBe(200);

      // Nhà vườn gửi 3 chào giá thật -> khách mua nhận 3 thông báo chưa đọc thật trong DB
      await login(grower, artisanEmail);
      for (const reqId of [id1, id2, id3]) {
        const res = await grower.request.put(`/api/my/invitations/${reqId}/bid`, {
          headers,
          data: {
            unitPrice: 3000,
            quantity: 1000,
            deliverableOn: vnDay(10),
            validUntil: vnDay(12),
          },
        });
        expect(res.status()).toBe(200);
      }

      // B1: dòng chưa đọc chỉ có chấm + tiêu đề đậm (không có pill "Chưa đọc") và có nút icon >= 44 px.
      await buyer.goto('/thong-bao');
      await expect(buyer.getByRole('heading', { level: 2, name: 'Hôm nay' })).toBeVisible();
      await expect(buyer.locator('main').getByText('3 chưa đọc', { exact: true })).toBeVisible();
      await expect(buyer.locator('main ul li').getByText('Chưa đọc', { exact: true })).toHaveCount(
        0,
      );
      await expect(buyer.locator('main ul li [class*="pill"]')).toHaveCount(0);
      const firstMarkBtn = buyer.getByRole('button', { name: /^Đánh dấu đã đọc: / }).first();
      await expect(firstMarkBtn).toBeVisible();
      const markBox = await firstMarkBtn.boundingBox();
      expect(markBox!.width).toBeGreaterThanOrEqual(44);
      expect(markBox!.height).toBeGreaterThanOrEqual(44);

      const tabAll = buyer.getByRole('tab', { name: 'Tất cả' });
      const tabUnread = buyer.getByRole('tab', { name: /Chưa đọc/ });
      await tabAll.focus();
      await buyer.keyboard.press('ArrowRight');
      await expect(tabUnread).toBeFocused();
      await expect(tabUnread).toHaveAttribute('aria-selected', 'true');
      await buyer.keyboard.press('ArrowLeft');
      await expect(tabAll).toBeFocused();

      // Đánh dấu 1 mục bằng nút icon kiểm (còn 2 chưa đọc): giữ trạng thái bận rõ ràng chỉ trên dòng đang gửi,
      // giữ focus và chặn gửi lặp khi bấm thêm lần nữa trong lúc request đang chờ.
      const secondMarkBtn = buyer.getByRole('button', { name: /^Đánh dấu đã đọc: / }).nth(1);
      const markAllBtn = buyer.getByRole('button', { name: 'Đánh dấu tất cả' });
      const idleBg = await firstMarkBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
      let markRequests = 0;
      let releaseMark!: () => void;
      const markGate = new Promise<void>((resolve) => {
        releaseMark = resolve;
      });
      const markHandler = async (route: Route) => {
        markRequests += 1;
        await markGate;
        await route.continue();
      };
      await buyer.route('**/api/notifications/read', markHandler);

      await firstMarkBtn.click();
      await expect(firstMarkBtn).toHaveAttribute('aria-disabled', 'true');
      await expect(firstMarkBtn).toHaveAttribute('aria-busy', 'true');
      await expect(firstMarkBtn).not.toHaveAttribute('disabled', '');
      await expect(firstMarkBtn).toBeFocused();
      await expect(firstMarkBtn.locator('[class*="notifSpinner"]')).toBeVisible();
      const busyBg = await firstMarkBtn.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(busyBg).not.toBe(idleBg);
      await expect(secondMarkBtn).not.toHaveAttribute('aria-disabled', 'true');
      await expect(secondMarkBtn).not.toHaveAttribute('aria-busy', 'true');
      await expect(secondMarkBtn.locator('svg')).toBeVisible();
      expect(await secondMarkBtn.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
        idleBg,
      );
      await expect(markAllBtn).not.toHaveAttribute('aria-busy', 'true');

      await firstMarkBtn.click({ force: true });
      await buyer.keyboard.press('Enter');
      expect(markRequests).toBe(1);

      const markResponse = buyer.waitForResponse('**/api/notifications/read');
      releaseMark();
      await markResponse;
      await buyer.unroute('**/api/notifications/read', markHandler);
      await expect(buyer.locator('main').getByText('2 chưa đọc', { exact: true })).toBeVisible();

      // Mở thông báo đầu tiên -> điều hướng và tự đánh dấu đã đọc (còn 1 chưa đọc)
      await buyer.locator(`a[href*="${id1}"]`).first().click();
      await expect(buyer).toHaveURL(new RegExp(id1));

      await buyer.goto('/thong-bao');
      await expect(buyer.locator('main').getByText('1 chưa đọc', { exact: true })).toBeVisible();
      await buyer.getByRole('button', { name: 'Đánh dấu tất cả' }).click();
      await expect(buyer.locator('main').getByText('0 chưa đọc', { exact: true })).toBeVisible();

      await noHorizontalOverflow(buyer);
      expect(errors).toEqual([]);
    } finally {
      await grower.close();
      await context.close();
    }
  });

  test('trợ năng bàn phím, focus-visible, reduced-motion và zoom 200%', async ({ page }) => {
    const errors = trackErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/dang-nhap');
    await page.getByRole('heading', { level: 1, name: 'Chào bạn trở lại' }).click();
    await page.keyboard.press('Tab');
    const emailInput = page.getByLabel('Email', { exact: true });
    await expect(emailInput).toBeFocused();
    const focusedOutline = await emailInput.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(focusedOutline).not.toBe('none');

    // Kiểm tra zoom 200% trên khổ máy tính (1440 px → tương đương 720 px CSS) không vỡ khung hay tràn ngang
    const width = page.viewportSize()!.width;
    await login(page, buyerEmail);
    await page.goto('/tai-khoan');
    if (width >= 1024) {
      await page.evaluate(() => {
        document.documentElement.style.zoom = '2';
      });
      await noHorizontalOverflow(page);
      const header = page.locator('#root > header');
      const brandBox = await header.getByRole('link', { name: /vBloom Hoa Tây Tựu/ }).boundingBox();
      const searchBox = await header
        .getByRole('button', { name: /Tìm nhanh mục làm việc/ })
        .boundingBox();
      expect(brandBox!.x + brandBox!.width).toBeLessThanOrEqual(searchBox!.x);
      await page.evaluate(() => {
        document.documentElement.style.zoom = '';
      });
    } else {
      await noHorizontalOverflow(page);
    }

    // Nhà vườn chờ duyệt vẫn thấy Thông báo & Tài khoản ở thanh điều hướng
    const tag = unique();
    const pending = await page.request.post('/api/artisans/register', {
      headers: { 'X-vCraft-Request': '1' },
      multipart: {
        email: `cho-${tag}@test.example`,
        password: 'Matkhau123',
        ownerName: 'Chủ vườn chờ',
        phone: '0912345678',
        name: `Vườn chờ ${tag}`,
        address: 'Tây Tựu, Hà Nội',
        mainCategoryId: (await (await page.request.get('/api/categories')).json())[0].id,
        files: { name: 'proof.jpg', mimeType: 'image/jpeg', buffer: samplePhoto },
      },
    });
    expect(pending.status()).toBe(201);
    await page.context().clearCookies();
    await login(page, `cho-${tag}@test.example`, 'Matkhau123');
    const nav = await openWorkspaceNav(page);
    await expect(nav.getByRole('link', { name: 'Hồ sơ vườn' })).toBeVisible();
    await expect(nav.getByRole('link', { name: /^Thông báo/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tài khoản' })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('A2 hồi quy: tìm kiếm giữ nguyên dấu cách khi gõ chậm quá 300 ms', async ({ page }) => {
    const errors = trackErrors(page);
    await login(page, buyerEmail);
    await page.goto('/yeu-cau-bao-gia');

    const searchInput = page.getByLabel('Tìm kiếm', { exact: true });
    await searchInput.click();
    await searchInput.pressSequentially('hoa ');
    await page.waitForTimeout(600);
    await searchInput.pressSequentially('hong');

    await expect(searchInput).toHaveValue('hoa hong');
    await expect.poll(() => new URL(page.url()).searchParams.get('tim')).toBe('hoa hong');
    expect(page.url()).toMatch(/tim=hoa(\+|%20)hong/);
    expect(errors).toEqual([]);
  });

  test('A3 hồi quy: tìm kiếm thay thế mục lịch sử trình duyệt, bấm Back quay về trang trước', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await login(page, buyerEmail);
    await page.goto('/tai-khoan');
    await (await openWorkspaceNav(page)).getByRole('link', { name: /^Yêu cầu báo giá/ }).click();
    await expect(page).toHaveURL(/\/yeu-cau-bao-gia$/);

    const beforeLen = await page.evaluate(() => history.length);
    const searchInput = page.getByLabel('Tìm kiếm', { exact: true });
    await searchInput.click();
    await searchInput.pressSequentially('h');
    await page.waitForTimeout(450);
    await searchInput.pressSequentially('o');
    await page.waitForTimeout(450);
    await searchInput.pressSequentially('a');
    await expect.poll(() => new URL(page.url()).searchParams.get('tim')).toBe('hoa');

    const afterLen = await page.evaluate(() => history.length);
    expect(afterLen - beforeLen).toBeLessThanOrEqual(1);

    await page.goBack();
    await expect(page).toHaveURL(/\/tai-khoan$/);

    // Đổi bộ lọc select vẫn thêm mục lịch sử như trước.
    await (await openWorkspaceNav(page)).getByRole('link', { name: /^Yêu cầu báo giá/ }).click();
    await expect(page).toHaveURL(/\/yeu-cau-bao-gia$/);
    const beforeSelectLen = await page.evaluate(() => history.length);
    await page.getByLabel('Trạng thái').selectOption('bidding');
    await expect(page).toHaveURL(/trang-thai=bidding/);
    const afterSelectLen = await page.evaluate(() => history.length);
    expect(afterSelectLen).toBe(beforeSelectLen + 1);
    expect(errors).toEqual([]);
  });

  test('A5 hồi quy: lỗi đếm thẻ tổng quan hiện dấu – (Không tải được), ẩn huy hiệu nav và có nút Thử lại', async ({
    page,
  }) => {
    const errors = trackErrors(page, ['status of 500']);

    // Khách mua: hỏng endpoint trễ hạn
    await login(page, buyerEmail);
    let failBuyerLate = true;
    await page.route('**/api/orders?late=1&pageSize=1', (route) =>
      failBuyerLate
        ? route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'Lỗi máy chủ thử nghiệm.' }),
          })
        : route.continue(),
    );

    await page.goto('/yeu-cau-bao-gia');
    const summary = page.getByRole('list', { name: 'Tóm tắt công việc' });
    const lateTile = summary.getByRole('listitem').filter({ hasText: 'Trễ hạn' });
    await expect(lateTile).toContainText('Không tải được', { timeout: 15_000 });
    await expect(lateTile).toContainText('–');
    await expect(lateTile).not.toContainText('0');

    const nav = await openWorkspaceNav(page);
    const ordersLink = nav.getByRole('link', { name: /^Đơn sỉ/ });
    await expect(ordersLink).toHaveText('Đơn sỉ');
    await closeWorkspaceNav(page);

    const retryBuyerBtn = page.getByRole('button', { name: 'Thử lại' });
    await expect(retryBuyerBtn).toBeVisible();
    failBuyerLate = false;
    await retryBuyerBtn.click();
    await expect(lateTile).not.toContainText('Không tải được');
    await expect(lateTile).toContainText(/\d+/);

    // BQL: hỏng một endpoint phản ánh mở
    await page.context().clearCookies();
    await login(page, adminEmail, adminPassword);
    let failComplaints = true;
    await page.route('**/api/admin/complaints?status=open&pageSize=1', (route) =>
      failComplaints
        ? route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'Lỗi máy chủ thử nghiệm.' }),
          })
        : route.continue(),
    );

    await page.goto('/quan-tri');
    const complaintTile = summary.getByRole('listitem').filter({ hasText: 'Phản ánh mở' });
    await expect(complaintTile).toContainText('Không tải được', { timeout: 15_000 });
    await expect(complaintTile).toContainText('–');
    const pendingTile = summary.getByRole('listitem').filter({ hasText: 'Hồ sơ chờ duyệt' });
    await expect(pendingTile).toContainText(/\d+/);

    await openWorkspaceNav(page);
    const complaintsLink = nav.getByRole('link', { name: /^Phản ánh/ });
    await expect(complaintsLink).toHaveText('Phản ánh');
    await closeWorkspaceNav(page);

    const adminTodoPanel = page.getByRole('region', { name: 'Việc cần xử lý' });
    const retryAdminBtn = adminTodoPanel.getByRole('button', { name: 'Thử lại' });
    await expect(retryAdminBtn).toBeVisible();
    failComplaints = false;
    await retryAdminBtn.click();
    await expect(complaintTile).not.toContainText('Không tải được');
    await expect(complaintTile).toContainText(/\d+/);

    expect(errors).toEqual([]);
  });

  test('Cải tiến workspace: nguồn khỏe vẫn hiện, retry chỉ gọi nguồn lỗi, mục lâu nhất khớp danh sách đích, ghi làm mới huy hiệu và giảm request', async ({
    browser,
    page,
  }) => {
    const errors = trackErrors(page, ['status of 500']);

    // 1. BQL: một nguồn lỗi nhưng các nguồn khỏe mạnh (thẻ & mục lâu nhất) vẫn hiện; bấm Thử lại chỉ gọi lại nguồn lỗi
    await login(page, adminEmail, adminPassword);
    let failComplaints = true;
    const adminRequests: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.pathname.startsWith('/api/')) adminRequests.push(url.pathname + url.search);
    });
    await page.route('**/api/admin/complaints?status=open&pageSize=1', (route) =>
      failComplaints
        ? route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'Lỗi phản ánh thử nghiệm.' }),
          })
        : route.continue(),
    );

    await page.goto('/quan-tri');
    const summary = page.getByRole('list', { name: 'Tóm tắt công việc' });
    const complaintTile = summary.getByRole('listitem').filter({ hasText: 'Phản ánh mở' });
    await expect(complaintTile).toContainText('Không tải được', { timeout: 15_000 });
    await expect(complaintTile).toContainText('–');

    const adminTodoPanel = page.getByRole('region', { name: 'Việc cần xử lý' });
    // Các thẻ và mục lâu nhất của nguồn khỏe vẫn hiện, không bị ErrorState che mất toàn bộ vùng
    await expect(summary.getByRole('listitem').filter({ hasText: 'Trễ hạn' })).toContainText(/\d+/);
    const healthyItemsCount = await adminTodoPanel.locator('ul li').count();
    expect(healthyItemsCount).toBeGreaterThan(0);

    const beforeRetryCount = adminRequests.length;
    failComplaints = false;
    await adminTodoPanel.getByRole('button', { name: 'Thử lại' }).click();
    await expect(complaintTile).not.toContainText('Không tải được');
    await expect(complaintTile).toContainText(/\d+/);

    const retryCalls = adminRequests.slice(beforeRetryCount);
    expect(retryCalls).toContain('/api/admin/complaints?status=open&pageSize=1');
    expect(retryCalls).not.toContain('/api/admin/artisans?status=pending&pageSize=1');
    expect(retryCalls).not.toContain('/api/admin/quotation-requests?coordination=1&pageSize=1');
    expect(retryCalls).not.toContain('/api/orders?late=1&pageSize=1');
    await maybeShot(page, 'admin-overview');

    // Mục lâu nhất trên tổng quan BQL khớp mục đầu tiên trên từng danh sách đích
    const overviewTargets = await adminTodoPanel
      .locator('ul li a')
      .evaluateAll((els) =>
        els.map((el) => ({ href: el.getAttribute('href')!, text: el.textContent ?? '' })),
      );
    expect(overviewTargets.length).toBeGreaterThan(0);
    const listMap: Array<[RegExp, string, string]> = [
      [
        /^\/quan-tri\/duyet-nha-vuon\//,
        '/quan-tri/duyet-nha-vuon?trang-thai=pending',
        'a[href^="/quan-tri/duyet-nha-vuon/"]',
      ],
      [/^\/quan-tri\/dieu-phoi\//, '/quan-tri/dieu-phoi', 'a[href^="/quan-tri/dieu-phoi/"]'],
    ];
    for (const [pattern, dest, itemSelector] of listMap) {
      const head = overviewTargets.find((t) => pattern.test(t.href));
      if (!head) continue;
      await page.goto(dest);
      await expect(page.locator(itemSelector).first()).toHaveAttribute('href', head.href);
    }
    const lateHead = overviewTargets.find((t) => /^\/quan-tri\/don-hang\//.test(t.href));
    if (lateHead) {
      await page.goto('/quan-tri/don-hang?tre-han=1');
      await expect(page.locator('a[href^="/quan-tri/don-hang/"]').first()).toHaveAttribute(
        'href',
        lateHead.href,
      );
    }

    // 2. Khách mua riêng biệt: giảm request dư trên /don-hang, dedupe giữa nav và tiles, thao tác ghi làm mới cả huy hiệu lẫn tổng quan
    const tag = unique();
    const freshEmail = `ws-${tag}@test.example`;
    const buyerCtx = await browser.newContext({ viewport: test.info().project.use.viewport });
    const buyerPage = await buyerCtx.newPage();
    const buyerErrors = trackErrors(buyerPage);
    try {
      expect(
        (
          await buyerPage.request.post('/api/auth/register', {
            headers: { 'X-vCraft-Request': '1' },
            data: {
              email: freshEmail,
              password: 'Matkhau123',
              fullName: `Khách Workspace ${tag}`,
              phone: '0987654321',
            },
          })
        ).status(),
      ).toBe(201);
      await verifyBuyer(buyerPage.request, freshEmail);
      const buyerSession = await buyerPage.request.post('/api/auth/login', {
        headers: { 'X-vCraft-Request': '1' },
        data: { email: freshEmail, password: 'Matkhau123' },
      });
      expect(buyerSession.status()).toBe(200);

      const buyerCalls: string[] = [];
      buyerPage.on('request', (req) => {
        const u = new URL(req.url());
        if (u.pathname.startsWith('/api/')) buyerCalls.push(u.pathname + u.search);
      });

      // Mở /don-hang: chỉ có nav badges, KHÔNG gọi /api/orders?status=in_production&pageSize=1
      const [turnResponse, lateResponse] = await Promise.all([
        buyerPage.waitForResponse('**/api/quotation-requests?turn=1&pageSize=1'),
        buyerPage.waitForResponse('**/api/orders?late=1&pageSize=1'),
        buyerPage.goto('/don-hang'),
      ]);
      expect(turnResponse.status()).toBe(200);
      expect(lateResponse.status()).toBe(200);
      await expect(
        buyerPage.getByRole('heading', { level: 1, name: 'Đơn sỉ của tôi' }),
      ).toBeVisible();
      expect(
        buyerCalls.filter((c) => c === '/api/orders?status=in_production&pageSize=1'),
      ).toHaveLength(0);
      expect(
        buyerCalls.filter((c) => c === '/api/quotation-requests?turn=1&pageSize=1'),
      ).toHaveLength(1);
      expect(buyerCalls.filter((c) => c === '/api/orders?late=1&pageSize=1')).toHaveLength(1);

      // Tạo 1 bản nháp -> reload /yeu-cau-bao-gia (chỉ 1 request mỗi metric dù cả nav và tổng quan cùng dùng)
      const cats = (await (await buyerPage.request.get('/api/categories')).json()) as {
        id: string;
        slug: string;
      }[];
      const hoaCucId = cats.find((c) => c.slug === 'hoa-cuc')!.id;
      const draftRes = await buyerPage.request.post('/api/quotation-requests', {
        headers: { 'X-vCraft-Request': '1' },
        data: {
          categoryId: hoaCucId,
          title: `Yêu cầu thử badge ${tag}`,
          specification: 'Hoa cúc vàng cắt cành thử làm mới huy hiệu và tổng quan.',
          quantity: 100,
          unit: 'canh',
          neededOn: vnDay(15),
          receiveMethod: 'pickup',
          scope: 'general',
          contactName: 'Khách Workspace',
          contactPhone: '0987654321',
          contactEmail: freshEmail,
        },
      });
      expect(draftRes.status()).toBe(201);
      const draftId = (await draftRes.json()).id as string;
      expect(
        (
          await buyerPage.request.post(`/api/quotation-requests/${draftId}/send`, {
            headers: { 'X-vCraft-Request': '1' },
          })
        ).status(),
      ).toBe(200);

      // Mở chi tiết và hủy bằng nút Command để dùng useWrite -> invalidateWorkspaceQueries
      // Trước hết gửi một chào giá thật để yêu cầu thành 'bidding' (Đến lượt bạn = 1)
      const growerCtx = await browser.newContext();
      const growerPage = await growerCtx.newPage();
      try {
        await login(growerPage, artisanEmail);
        expect(
          (
            await growerPage.request.put(`/api/my/invitations/${draftId}/bid`, {
              headers: { 'X-vCraft-Request': '1' },
              data: {
                unitPrice: 3500,
                quantity: 100,
                deliverableOn: vnDay(10),
                validUntil: vnDay(12),
              },
            })
          ).status(),
        ).toBe(200);
      } finally {
        await growerCtx.close();
      }

      buyerCalls.length = 0;
      await buyerPage.goto('/yeu-cau-bao-gia');
      const buyerNav = buyerPage.getByRole('navigation', { name: 'Không gian làm việc' });
      const turnTile = buyerPage
        .getByRole('list', { name: 'Tóm tắt công việc' })
        .getByRole('listitem')
        .filter({ hasText: 'Đến lượt bạn' });
      await expect(turnTile).toContainText('1');
      await openWorkspaceNav(buyerPage);
      await expect(
        buyerNav.getByRole('link', { name: /Yêu cầu báo giá 1 mục cần xử lý/ }),
      ).toBeVisible();
      await closeWorkspaceNav(buyerPage);
      expect(
        buyerCalls.filter((c) => c === '/api/quotation-requests?turn=1&pageSize=1'),
      ).toHaveLength(1);
      expect(
        buyerCalls.filter((c) => c === '/api/orders?status=in_production&pageSize=1'),
      ).toHaveLength(1);

      // Hủy yêu cầu trên giao diện: làm mới cả huy hiệu nav lẫn thẻ tổng quan về 0
      await buyerPage.goto(`/yeu-cau-bao-gia/${draftId}`);
      await chooseMenuAction(buyerPage, 'Hủy yêu cầu');
      await confirmAction(buyerPage, 'Hủy yêu cầu');
      await expect(buyerPage.locator('main')).toContainText('Đã hủy');
      await openWorkspaceNav(buyerPage);
      await expect(buyerNav.getByRole('link', { name: 'Yêu cầu báo giá', exact: true })).toHaveText(
        'Yêu cầu báo giá',
      );
      await buyerNav.getByRole('link', { name: 'Yêu cầu báo giá', exact: true }).click();
      await expect(turnTile).toContainText('0');
      expect(buyerErrors).toEqual([]);
    } finally {
      await buyerCtx.close();
    }

    // 3. Nhà vườn: /api/my/work chỉ gọi 1 lần cho cả nav, 4 thẻ và bảng Việc cần làm
    await page.context().clearCookies();
    const artisanCalls: string[] = [];
    page.on('request', (req) => {
      const u = new URL(req.url());
      if (u.pathname === '/api/my/work') artisanCalls.push(u.pathname);
    });
    const [workResponse] = await Promise.all([
      page.waitForResponse('**/api/my/work'),
      login(page, artisanEmail),
    ]);
    expect(workResponse.status()).toBe(200);
    await expect(page).toHaveURL('/quan-ly');
    await expect(page.getByRole('heading', { level: 1, name: 'Tổng quan nhà vườn' })).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(4);
    expect(artisanCalls).toHaveLength(1);
    await maybeShot(page, 'artisan-overview');

    await noHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test('Định giá 2.400.000.000 đ và thông báo giao thiếu 400/1.000 cành khớp chi tiết đơn trên UI', async ({
    browser,
    page,
  }) => {
    const errors = trackErrors(page);
    const tag = unique();
    const freshEmail = `ord-${tag}@test.example`;
    const headers = { 'X-vCraft-Request': '1' };

    expect(
      (
        await page.request.post('/api/auth/register', {
          headers,
          data: {
            email: freshEmail,
            password: 'Matkhau123',
            fullName: `Khách Đơn Lớn ${tag}`,
            phone: '0987654321',
          },
        })
      ).status(),
    ).toBe(201);
    await verifyBuyer(page.request, freshEmail);
    await login(page, freshEmail, 'Matkhau123');

    const cats = (await (await page.request.get('/api/categories')).json()) as {
      id: string;
      slug: string;
    }[];
    const hoaCucId = cats.find((c) => c.slug === 'hoa-cuc')!.id;

    const growerCtx = await browser.newContext();
    const growerPage = await growerCtx.newPage();
    try {
      await login(growerPage, artisanEmail);
      const artisanSlug = (
        (await (await growerPage.request.get('/api/artisans/me')).json()) as { slug: string }
      ).slug;

      // Tạo yêu cầu chỉ định 30.000 bó cho nhà vườn, giá chào 80.000 đ/bó = 2.400.000.000 đ
      const bigReqRes = await page.request.post('/api/quotation-requests', {
        headers,
        data: {
          categoryId: hoaCucId,
          title: `Đơn sỉ 2,4 tỷ ${tag}`,
          specification: 'Hoa cúc vàng bó lớn 30.000 bó cho sự kiện lớn.',
          quantity: 30_000,
          unit: 'bo',
          neededOn: vnDay(20),
          receiveMethod: 'pickup',
          scope: 'targeted',
          targetArtisanSlug: artisanSlug,
          contactName: 'Khách Đơn Lớn',
          contactPhone: '0987654321',
          contactEmail: freshEmail,
        },
      });
      expect(bigReqRes.status()).toBe(201);
      const bigReqId = (await bigReqRes.json()).id as string;
      expect(
        (await page.request.post(`/api/quotation-requests/${bigReqId}/send`, { headers })).status(),
      ).toBe(200);

      // Tạo yêu cầu chỉ định 1.000 cành cho kiểm tra giao thiếu 400/1.000 cành
      const shortReqRes = await page.request.post('/api/quotation-requests', {
        headers,
        data: {
          categoryId: hoaCucId,
          title: `Đơn giao thiếu ${tag}`,
          specification: 'Hoa cúc vàng cắt cành kiểm tra thông báo giao thiếu 400/1.000.',
          quantity: 1000,
          unit: 'canh',
          neededOn: vnDay(20),
          receiveMethod: 'pickup',
          scope: 'targeted',
          targetArtisanSlug: artisanSlug,
          contactName: 'Khách Đơn Lớn',
          contactPhone: '0987654321',
          contactEmail: freshEmail,
        },
      });
      expect(shortReqRes.status()).toBe(201);
      const shortReqId = (await shortReqRes.json()).id as string;
      expect(
        (
          await page.request.post(`/api/quotation-requests/${shortReqId}/send`, { headers })
        ).status(),
      ).toBe(200);

      expect(
        (
          await growerPage.request.put(`/api/my/invitations/${bigReqId}/bid`, {
            headers,
            data: {
              unitPrice: 80_000,
              quantity: 30_000,
              deliverableOn: vnDay(10),
              validUntil: vnDay(15),
            },
          })
        ).status(),
      ).toBe(200);
      expect(
        (
          await growerPage.request.put(`/api/my/invitations/${shortReqId}/bid`, {
            headers,
            data: {
              unitPrice: 4000,
              quantity: 1000,
              deliverableOn: vnDay(10),
              validUntil: vnDay(15),
            },
          })
        ).status(),
      ).toBe(200);

      // Chấp nhận trực tiếp đơn 2,4 tỷ qua UI của khách mua
      await page.goto(`/yeu-cau-bao-gia/${bigReqId}`);
      await expect(page.locator('main')).toContainText('2.400.000.000');
      await page.getByRole('button', { name: 'Chấp nhận chào giá' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Chấp nhận chào giá' }).click();
      await expect(page).toHaveURL(/\/don-hang\/[0-9a-f-]+$/);
      await expect(page.locator('main')).toContainText('2.400.000.000');
      await noHorizontalOverflow(page);
      await maybeShot(page, 'order-2400m');

      // Chấp nhận và giao thiếu 400/1.000 cành cho đơn thứ hai
      const shortDetail = (await (
        await page.request.get(`/api/quotation-requests/${shortReqId}`)
      ).json()) as {
        bids: { id: string; version: number }[];
      };
      const shortAccept = await page.request.post(
        `/api/quotation-requests/${shortReqId}/accept-bid`,
        {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data: { bidId: shortDetail.bids[0]!.id, bidVersion: shortDetail.bids[0]!.version },
        },
      );
      expect(shortAccept.status()).toBe(200);
      const shortOrder = (await shortAccept.json()) as {
        id: string;
        allocations: { id: string }[];
      };
      await markHistoricalOrder(shortOrder.id);
      const allocId = shortOrder.allocations[0]!.id;
      expect(
        (await growerPage.request.post(`/api/allocations/${allocId}/start`, { headers })).status(),
      ).toBe(200);
      expect(
        (
          await growerPage.request.post(`/api/allocations/${allocId}/deliver`, {
            headers,
            data: {
              deliveredOn: vnDay(0),
              deliveredQty: 600,
              shortfallReason: 'Mưa dập 400 cành ngoài ruộng.',
            },
          })
        ).status(),
      ).toBe(200);

      await page.goto('/thong-bao');
      const noticeLink = page
        .locator(`a[href="/don-hang/${shortOrder.id}"]`)
        .filter({ hasText: /^Đơn hàng / })
        .first();
      await expect(noticeLink).toBeVisible();
      await expect(noticeLink).toContainText('thiếu 400 cành');
      await expect(noticeLink).not.toContainText('đã giao đủ');
      await expect(page.locator('li', { has: noticeLink }).first()).toContainText(
        'Đã giao 600/1.000 cành, thiếu 400 cành',
      );
      await maybeShot(page, 'notif-shortfall');
      await noticeLink.click();
      await expect(page).toHaveURL(`/don-hang/${shortOrder.id}`);
      await expect(page.locator('main')).toContainText('600/1.000 cành');
      await expect(page.locator('main')).toContainText('400 cành');
      await noHorizontalOverflow(page);
    } finally {
      await growerCtx.close();
    }

    expect(errors).toEqual([]);
  });
});
