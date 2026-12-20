import { randomUUID } from 'node:crypto';
import { test } from './fixtures';
import { expect, type Page } from '@playwright/test';

// Mô hình tài khoản chung: ai cũng đăng ký thành viên; chủ vườn có thêm Kênh nhà vườn nhưng vẫn mua hàng
// như thành viên, trừ sản phẩm/trải nghiệm của chính nhà vườn mình. Dữ liệu là bộ demo thật trên API.
const password = 'Demo12345';
const owner = 'vuoncuclam@demo.vbloom.example';
const pendingFarm = 'vuonhoamoi@demo.vbloom.example';

async function login(page: Page, email: string) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

/** Liên kết chuyển không gian nằm trên header (máy tính) hoặc trong menu (điện thoại, tài khoản). */
async function headerLink(page: Page, name: string) {
  const header = page.locator('#root > header');
  if ((page.viewportSize()?.width ?? 1440) > 1100)
    return header.getByRole('link', { name, exact: true }).first();
  await header.getByRole('button', { name: /^Menu/ }).click();
  return page
    .getByRole('dialog', { name: 'Menu điều hướng' })
    .getByRole('link', { name, exact: true });
}

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

test('đăng ký tối thiểu vào /khach-hang, header mời Mở nhà vườn, chưa xác minh email thì chưa nộp hồ sơ', async ({
  page,
}) => {
  await page.goto('/dang-ky');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Thành viên mới');
  await page
    .getByLabel('Email', { exact: true })
    .fill(`tv-${randomUUID().slice(0, 8)}@test.example`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Matkhau123');
  await page.getByRole('checkbox', { name: /Nghị định 13/ }).check();
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(page).toHaveURL('/khach-hang');
  await expect(await headerLink(page, 'Mở nhà vườn')).toBeVisible();
  await page.goto('/mo-nha-vuon');
  await expect(
    page.getByRole('heading', { name: 'Xác minh email trước khi nộp hồ sơ' }),
  ).toBeVisible();
  await expect(page.getByLabel('Tên nhà vườn')).toHaveCount(0);
  // Thành viên chưa có vườn không vào được Kênh nhà vườn.
  await page.goto('/quan-ly');
  await expect(page.getByRole('heading', { name: 'Bạn chưa có nhà vườn' })).toBeVisible();
  await noOverflow(page);
});

test('đường đăng ký nhà vườn cũ chuyển tới /mo-nha-vuon và khách chưa đăng nhập phải đăng nhập', async ({
  page,
}) => {
  await page.goto('/dang-ky/nha-vuon');
  await expect(page).toHaveURL(/dang-nhap\?tiep-tuc=%2Fmo-nha-vuon/);
});

test('chủ vườn: header có Kênh nhà vườn, vào /quan-ly rồi Về mua hàng', async ({ page }) => {
  await login(page, owner);
  await expect(page).toHaveURL('/khach-hang');
  await (await headerLink(page, 'Kênh nhà vườn')).click();
  await expect(page).toHaveURL('/quan-ly');
  await expect(page.getByRole('heading', { level: 1, name: 'Tổng quan nhà vườn' })).toBeVisible();
  await noOverflow(page);
  await (await headerLink(page, 'Về mua hàng')).click();
  await expect(page).toHaveURL('/khach-hang');
});

test('sản phẩm của chính nhà vườn hiện ghi chú thay nút mua; sản phẩm vườn khác vẫn thêm được vào giỏ', async ({
  page,
}) => {
  await login(page, owner);
  const me = (await (await page.request.get('/api/auth/me')).json()) as {
    user: { farm: { slug: string } };
  };
  const mine = me.user.farm.slug;
  const query = (q: string) => page.request.get(`/api/products?pageSize=24${q}`);
  const list = (await (await query(`&artisan=${mine}`)).json()) as {
    items: { slug: string; artisan: { slug: string } }[];
  };
  const own = list.items[0];
  expect(own, 'cần sản phẩm của nhà vườn chủ tài khoản').toBeDefined();
  await page.goto(`/hoa/${own!.slug}`);
  await expect(page.getByText('Sản phẩm của nhà vườn bạn')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thêm vào giỏ' })).toHaveCount(0);
  await noOverflow(page);

  let added = false;
  const others = (await (await query('')).json()) as {
    items: { slug: string; artisan: { slug: string } }[];
  };
  for (const other of others.items.filter((p) => p.artisan.slug !== mine)) {
    await page.goto(`/hoa/${other.slug}`);
    // Chỉ nút của khối mua chính; thẻ sản phẩm liên quan bên dưới cũng có nút "Thêm vào giỏ".
    const add = page
      .getByRole('form', { name: 'Mua hoa' })
      .getByRole('button', { name: 'Thêm vào giỏ' });
    // Chờ trang sản phẩm dựng xong; isVisible() ngay sau goto trả false khi máy tải chậm (chạy song song).
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const canAdd = await add.waitFor({ state: 'visible', timeout: 3000 }).then(
      () => true,
      () => false,
    );
    if (!canAdd) continue;
    await expect(page.getByText('Sản phẩm của nhà vườn bạn')).toHaveCount(0);
    await add.click();
    await page.goto('/gio-hang');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/Chọn hoa có bán lẻ/)).toHaveCount(0);
    added = true;
    break;
  }
  expect(added, 'phải thêm được một sản phẩm của vườn khác vào giỏ').toBe(true);
});

test('chủ vườn chờ duyệt: bị chuyển từ /quan-ly/san-pham về hồ sơ nhưng vẫn mở giỏ hàng và báo giá', async ({
  page,
}) => {
  await login(page, pendingFarm);
  await expect(page).toHaveURL('/khach-hang');
  await page.goto('/quan-ly/san-pham');
  await expect(page).toHaveURL('/quan-ly/ho-so');
  await expect(page.getByRole('heading', { name: 'Đang chờ Ban quản lý duyệt' })).toBeVisible();
  await page.goto('/gio-hang');
  await expect(page).toHaveURL('/gio-hang');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/yeu-cau-bao-gia');
  await expect(page).toHaveURL('/yeu-cau-bao-gia');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await noOverflow(page);
});
