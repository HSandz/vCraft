import { test } from './fixtures';
import { expect, type Page } from '@playwright/test';

async function login(page: Page, email: string, password = 'Demo12345') {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

const roles = [
  ['khachmua1@demo.vbloom.example', 'Demo12345', '/yeu-cau-bao-gia', 'Yêu cầu báo giá'],
  ['vuoncuclam@demo.vbloom.example', 'Demo12345', '/quan-ly', 'Tổng quan nhà vườn'],
  ['quantri@vbloom.example', 'Admin12345', '/quan-tri', 'Tổng quan Ban quản lý'],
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
      await expect(page).toHaveURL(target);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      for (const path of ['/', `/lo/${home.batches[0].code}`]) {
        await page.goto(path);
        const header = page.locator('#root > header');
        await expect(header).toHaveCount(1);
        await expect(header).toHaveAttribute('data-theme', 'dark');
        await expect(page.getByRole('navigation', { name: 'Không gian cá nhân' })).toHaveCount(0);
        const hero = page.locator('main > :is(section, header)').first();
        await expect(hero).toBeVisible();
        const rect = await hero.boundingBox();
        expect(Math.abs(rect!.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(rect!.height - height)).toBeLessThanOrEqual(1);
      }
      const header = page.locator('#root > header');
      if (width === 390) await header.getByRole('button', { name: /^Menu/ }).click();
      else await header.locator('button[popovertarget="account-menu"]').click();
      const menu = header.getByRole('navigation', { name: 'Tài khoản và công việc' });
      await expect(menu.getByRole('link', { name: 'Tài khoản', exact: true })).toHaveAttribute(
        'href',
        '/tai-khoan',
      );
      await expect(menu.getByRole('link', { name: /^Thông báo/ })).toBeVisible();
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
  await page.goto('/hoa?loai=hoa-cuc');
  await page
    .locator('#root > header')
    .getByRole('link', { name: 'Đăng nhập', exact: true })
    .click();
  await login(page, roles[0][0]);
  await expect(page).toHaveURL('/hoa?loai=hoa-cuc');
  await context.clearCookies();
  await page.goto('/dang-nhap');
  await login(page, 'vuonhoamoi@demo.vbloom.example');
  await expect(page).toHaveURL('/quan-ly/ho-so');
  await expect(page.getByRole('heading', { name: 'Đang chờ Ban quản lý duyệt' })).toBeVisible();
});
