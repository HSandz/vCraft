import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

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
    await expect(page.locator('main')).toContainText('Chưa có tài khoản?');
    await expect(page.locator('main').getByRole('link', { name: 'Quên mật khẩu?' })).toBeVisible();
    await noHorizontalOverflow(page);

    // Sai mật khẩu: hộp alert nhận focus và chứa liên kết Quên mật khẩu?
    await page.getByLabel('Email', { exact: true }).fill(buyerEmail);
    await page.getByLabel('Mật khẩu', { exact: true }).fill('SaiMatKhau123');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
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
});

test.describe('Vòng 10 — Khung làm việc, bộ lọc, tổng quan và thông báo (C.1–C.5, D)', () => {
  test('thanh điều hướng đủ Thông báo/Tài khoản, nhóm BQL, thẻ đếm, bộ lọc chip và tin nhà vườn không lặp', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    const width = page.viewportSize()!.width;
    const isDesktop = width >= 768;

    // Khách mua: footer gọn, nav có Thông báo & Tài khoản, hàng 3 thẻ đếm, bộ lọc chip + Xóa bộ lọc
    await login(page, buyerEmail);
    const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
    await expect(nav.getByRole('link', { name: /^Thông báo/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tài khoản' })).toBeVisible();
    await expect(
      page.locator('footer').getByRole('heading', { name: 'Ghé thăm Tây Tựu' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(3);
    await page.getByLabel('Trạng thái').selectOption('in_production');
    await expect(page).toHaveURL(/trang-thai=in_production/);
    await expect(page.getByRole('button', { name: /Bỏ lọc Trạng thái/ })).toBeVisible();
    await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
    await expect(page).not.toHaveURL(/trang-thai=/);
    await noHorizontalOverflow(page);

    // Nhà vườn: tổng quan 4 thẻ đếm + tin ghim và lịch điện nước không lặp mục
    await page.context().clearCookies();
    await login(page, artisanEmail);
    await expect(page).toHaveURL(/\/quan-ly$/);
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(4);
    const newsLinks = await page
      .locator('section[aria-labelledby="artisan-news"] a[href^="/tin-tuc/"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(new Set(newsLinks).size).toBe(newsLinks.length);
    await noHorizontalOverflow(page);

    // Admin: 4 thẻ đếm, nhóm điều hướng rõ ràng ở desktop, side nav dính
    await page.context().clearCookies();
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/quan-tri$/);
    await expect(
      page.getByRole('list', { name: 'Tóm tắt công việc' }).getByRole('listitem'),
    ).toHaveCount(4);
    if (isDesktop) {
      await expect(nav).toContainText('Duyệt & điều phối');
      await expect(nav).toContainText('Đơn hàng & phản ánh');
      await expect(nav).toContainText('Danh mục & nội dung');
      expect(await nav.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    }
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

      // Nhà vườn gửi 2 chào giá thật -> khách mua nhận 2 thông báo chưa đọc thật trong DB
      await login(grower, artisanEmail);
      for (const reqId of [id1, id2]) {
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

      await buyer.goto('/thong-bao');
      await expect(buyer.getByRole('heading', { level: 2, name: 'Hôm nay' })).toBeVisible();
      await expect(buyer.locator('main').getByText('2 chưa đọc', { exact: true })).toBeVisible();

      const tabAll = buyer.getByRole('tab', { name: 'Tất cả' });
      const tabUnread = buyer.getByRole('tab', { name: /Chưa đọc/ });
      await tabAll.focus();
      await buyer.keyboard.press('ArrowRight');
      await expect(tabUnread).toBeFocused();
      await expect(tabUnread).toHaveAttribute('aria-selected', 'true');
      await buyer.keyboard.press('ArrowLeft');
      await expect(tabAll).toBeFocused();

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
});
