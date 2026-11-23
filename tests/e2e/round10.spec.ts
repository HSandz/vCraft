import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';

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

    // Các route auth còn lại đều hiển thị Đăng nhập ở góc phải header + footer tối giản; trang quên/đặt lại dùng thẻ hẹp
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
    await expect(page.locator('main aside')).toHaveCount(0);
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
    await expect(page.locator('main aside')).toHaveCount(0);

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

    // Khách mua: footer gọn, nav có Thông báo & Tài khoản, huy hiệu Đơn hàng kiểu danger ("n đơn trễ hạn"), hàng 3 thẻ đếm, bộ lọc chip + Xóa bộ lọc
    await login(page, buyerEmail);
    const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
    await expect(nav.getByRole('link', { name: /^Thông báo/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tài khoản' })).toBeVisible();
    // B4 & C2: Đơn hàng dùng nhãn "n đơn trễ hạn" tông danger; span số không mang aria-label.
    const buyerOrdersLink = nav.getByRole('link', { name: /Đơn hàng \d+ đơn trễ hạn/ });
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

    await expect(
      page.locator('footer').getByRole('heading', { name: 'Ghé thăm Tây Tựu' }),
    ).toHaveCount(0);
    await expect(page.locator('footer')).toContainText('Ban quản lý làng hoa Tây Tựu');
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(3);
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
      // B7: trên mobile, điều hướng tới tab cuối vẫn tự cuộn tab hiện tại vào khung nhìn.
      await page.goto('/quan-tri/tin');
      const activeTab = nav.getByRole('link', { name: 'Tin cộng đồng' });
      await expect(activeTab).toHaveAttribute('aria-current', 'page');
      await expect
        .poll(async () =>
          nav.evaluate((el) => {
            const current = el.querySelector('a[aria-current="page"]');
            if (!current) return false;
            const navRect = el.getBoundingClientRect();
            const curRect = current.getBoundingClientRect();
            return (
              el.scrollLeft > 0 &&
              curRect.left >= navRect.left - 1 &&
              curRect.right <= navRect.right + 1
            );
          }),
        )
        .toBe(true);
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
    const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
    await expect(nav.getByRole('link', { name: 'Hồ sơ' })).toBeVisible();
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
    await page
      .getByRole('navigation', { name: 'Không gian làm việc' })
      .getByRole('link', { name: /^Yêu cầu báo giá/ })
      .click();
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
    await page
      .getByRole('navigation', { name: 'Không gian làm việc' })
      .getByRole('link', { name: /^Yêu cầu báo giá/ })
      .click();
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

    const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
    const ordersLink = nav.getByRole('link', { name: /^Đơn hàng/ });
    await expect(ordersLink).toHaveText('Đơn hàng');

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

    const complaintsLink = nav.getByRole('link', { name: /^Phản ánh/ });
    await expect(complaintsLink).toHaveText('Phản ánh');

    const adminTodoPanel = page.getByRole('region', { name: 'Việc cần xử lý' });
    const retryAdminBtn = adminTodoPanel.getByRole('button', { name: 'Thử lại' });
    await expect(retryAdminBtn).toBeVisible();
    failComplaints = false;
    await retryAdminBtn.click();
    await expect(complaintTile).not.toContainText('Không tải được');
    await expect(complaintTile).toContainText(/\d+/);

    expect(errors).toEqual([]);
  });
});
