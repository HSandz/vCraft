import { test } from './fixtures';
import { expect, type Page } from '@playwright/test';

async function login(page: Page, email: string, password = 'Demo12345') {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

const roles = [
  ['khachmua1@demo.vbloom.example', 'Demo12345', '/khach-hang', 'Tổng quan mua hàng'],
  ['vuoncuclam@demo.vbloom.example', 'Demo12345', '/quan-ly', 'Tổng quan nhà vườn'],
  ['quantri@vbloom.example', 'Admin12345', '/quan-tri', 'Bàn điều hành'],
] as const;

for (const [email, password, target, heading] of roles) {
  test(`TK-36/37: ${heading} có đúng trang đích và một header ở 390 và 1440 px`, async ({
    page,
    request,
  }) => {
    const home = await (await request.get('/api/home')).json();
    for (const width of [390, 1440]) {
      const height = width === 390 ? 844 : 900;
      await page.setViewportSize({ width, height });
      await page.goto('/dang-nhap');
      await login(page, email, password);
      // Chủ vườn là thành viên: đăng nhập về /khach-hang, vào Kênh nhà vườn bằng nút ở header.
      if (target === '/quan-ly') {
        await expect(page).toHaveURL('/khach-hang');
        await page.goto('/quan-ly');
        // Lớp chữ dùng chung của khu làm việc không được thu nhỏ tên vườn và việc chính.
        const ledger = page.getByRole('region', { name: 'Sổ vườn hôm nay' });
        const name = ledger.getByRole('heading', { level: 2 });
        await expect(name).toBeVisible();
        await expect(name).toHaveCSS('font-family', /Fraunces/);
        await expect(ledger).not.toContainText('Chủ nhà vườn');
        await expect(ledger.getByRole('link', { name: /Toàn vườn/ })).toBeVisible();
        const priority = ledger.getByRole('heading', { level: 3 }).first();
        const fontSize = (element: Element) => parseFloat(getComputedStyle(element).fontSize);
        expect(await name.evaluate(fontSize)).toBeGreaterThanOrEqual(24);
        expect(await priority.evaluate(fontSize)).toBeGreaterThanOrEqual(18);
        await expect(ledger.getByRole('link').first()).toBeInViewport({ ratio: 1 });
      }
      await expect(page).toHaveURL(target);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      for (const path of ['/', `/lo/${home.batches[0].code}`]) {
        await page.goto(path);
        const header = page.locator('#root > header');
        await expect(header).toHaveCount(1);
        await expect(page.getByRole('navigation', { name: 'Không gian cá nhân' })).toHaveCount(0);
        const hero = page.locator('main > :is(section, header)').first();
        await expect(hero).toBeVisible();
        const rect = await hero.boundingBox();
        if (path === '/') {
          await expect(header).toHaveAttribute('data-theme', 'dark');
          expect(Math.abs(rect!.y)).toBeLessThanOrEqual(1);
          expect(Math.abs(rect!.height - height)).toBeLessThanOrEqual(1);
        } else {
          // Trang lô mở bằng ảnh bên cạnh nhật ký và header sáng có khoảng riêng.
          await expect(header).not.toHaveAttribute('data-theme', 'dark');
          const masthead = (await header.boundingBox())!;
          expect(rect!.y).toBeGreaterThanOrEqual(masthead.y + masthead.height - 1);
          await expect(hero.locator('h1')).toBeInViewport({ ratio: 1 });
          await expect(hero.getByRole('link', { name: 'Xem nhật ký', exact: true })).toBeInViewport(
            { ratio: 1 },
          );
          await expect(hero).toContainText(home.batches[0].code);
        }
      }
      const header = page.locator('#root > header');
      if (width === 390) await header.getByRole('button', { name: /^Menu/ }).click();
      else await header.locator('button[popovertarget="account-menu"]').click();
      const menu = header.getByRole('navigation', { name: 'Tài khoản và công việc' });
      await expect(menu.getByRole('link', { name: 'Tài khoản', exact: true })).toHaveAttribute(
        'href',
        '/tai-khoan',
      );
      // Thông báo có nút chuông riêng trên header, không nằm trong menu tài khoản.
      await expect(header.getByRole('button', { name: /^Thông báo/ })).toBeVisible();
      await menu.getByRole('button', { name: 'Đăng xuất' }).click();
      await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await expect(page).toHaveURL('/');
      await expect(header).toHaveAttribute('data-theme', 'dark');
      if (width === 390) await header.getByRole('button', { name: /^Menu/ }).click();
      await expect(header.getByRole('link', { name: 'Đăng nhập', exact: true })).toBeVisible();
    }
  });
}

test('TK-37: khách mua quay lại trang công khai và hồ sơ chờ duyệt về đúng màn hình', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Tham số cũ `?loai=` vẫn lọc được và được chuẩn hóa thành `?phan-loai=`.
  await page.goto('/hoa?loai=hoa-cuc');
  await expect(page).toHaveURL('/hoa?phan-loai=hoa-cuc');
  await page
    .locator('#root > header')
    .getByRole('link', { name: 'Đăng nhập', exact: true })
    .click();
  await login(page, roles[0][0]);
  await expect(page).toHaveURL('/hoa?phan-loai=hoa-cuc');
  await context.clearCookies();
  await page.goto('/dang-nhap');
  await login(page, 'vuonhoamoi@demo.vbloom.example');
  await expect(page).toHaveURL('/khach-hang');
  await page.goto('/quan-ly');
  await expect(page).toHaveURL('/quan-ly/ho-so');
  await expect(page.getByRole('heading', { name: 'Đang chờ Ban quản lý duyệt' })).toBeVisible();
});

test('Các vai trò BQL chuyên trách vào Tổng quan và đi tới hàng chờ được cấp quyền', async ({
  page,
}) => {
  for (const [account, menu, target, heading] of [
    ['moderator', /^Nhà vườn/, '/quan-tri/duyet-nha-vuon', 'Nhà vườn'],
    ['coordinator', /^Điều phối/, '/quan-tri/dieu-phoi', 'Điều phối'],
    ['finance-admin', /^Tài chính/, '/quan-tri/tai-chinh', 'Tài chính'],
  ] as const) {
    await page.context().clearCookies();
    await page.goto('/dang-nhap');
    await login(page, account + '@demo.vbloom.example', 'Demo12345');
    await expect(page).toHaveURL('/quan-tri');
    await expect(page.getByRole('heading', { level: 1, name: 'Bàn điều hành' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Việc cần xử lý' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
    await expect(nav.getByRole('link', { name: /^Tài khoản/ })).toHaveCount(0);
    await nav.getByRole('link', { name: menu }).click();
    await expect(page).toHaveURL(target);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    // Logo trong khu làm việc đưa BQL về Tổng quan.
    await page.getByRole('link', { name: 'vBloom Hoa Tây Tựu, tổng quan Ban quản lý' }).click();
    await expect(page).toHaveURL('/quan-tri');
  }
});
