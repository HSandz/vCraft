import { confirmAction } from './confirm';
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from './fixtures';
import { verificationLink } from './verification';

const csrf = { 'X-vCraft-Request': '1' };

test('chỉnh hồ sơ, địa chỉ và thuế, xác minh email rồi gửi RFQ từ sản phẩm cây giống', async ({
  page,
  request,
}) => {
  const tag = randomUUID().slice(0, 8);
  const email = `phase0-${tag}@test.example`;
  const registered = await page.request.post('/api/auth/register', {
    headers: csrf,
    data: {
      email,
      password: 'Matkhau123',
      fullName: 'Khách thử Phase 0',
      privacyConsent: true,
      phone: '0912345678',
    },
  });
  expect(registered.status()).toBe(201);
  await page.goto('/tai-khoan');
  await page.getByLabel('Họ và tên').fill('Nguyễn Ánh Mai');
  await page.getByLabel('Số điện thoại', { exact: true }).fill('+84 982 345 678');
  await page.getByLabel('Tổ chức', { exact: true }).fill('Hoa Ánh Mai');
  await page.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
  await expect(page.getByText('Đã lưu thông tin tài khoản.')).toBeVisible();

  await page.getByRole('tab', { name: 'Địa chỉ' }).click();
  await page.getByRole('button', { name: 'Thêm địa chỉ' }).click();
  await page.getByLabel('Tên gợi nhớ', { exact: true }).fill('Văn phòng');
  await page.getByLabel('Tên người nhận', { exact: true }).fill('Nguyễn Ánh Mai');
  await page.getByLabel('Số điện thoại người nhận', { exact: true }).fill('0982345678');
  // Chọn khu lớn trước (Tỉnh / Thành phố) rồi mới mở khóa khu bé (Phường / Xã).
  const wardCombo = page.getByRole('combobox', { name: 'Phường / Xã' });
  await expect(wardCombo).toBeDisabled();
  const provinceCombo = page.getByRole('combobox', { name: 'Tỉnh / Thành phố' });
  await provinceCombo.fill('Hà Nội');
  await page.getByRole('option', { name: 'Thành phố Hà Nội' }).click();
  await expect(wardCombo).toBeEnabled();
  await wardCombo.fill('Tây Tựu');
  await page.getByRole('option', { name: 'Phường Tây Tựu' }).click();
  await page
    .getByLabel('Địa chỉ chi tiết (số nhà, ngõ, tên đường)', { exact: true })
    .fill('12 đường Tây Tựu');
  await page.getByLabel('Dùng làm địa chỉ giao hàng mặc định').check();
  await page.getByRole('button', { name: 'Lưu địa chỉ' }).click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Văn phòng' }).getByText('Mặc định'),
  ).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Văn phòng' })).toContainText(
    'Phường Tây Tựu, Thành phố Hà Nội',
  );

  await page.getByRole('tab', { name: 'Hóa đơn' }).click();
  await page.getByLabel('Tên công ty').fill('Hoa Ánh Mai');
  await page.getByLabel('Mã số thuế').fill('0123456789');
  await page.getByLabel('Địa chỉ xuất hóa đơn').fill('12 đường Tây Tựu');
  await page.getByLabel('Email nhận hóa đơn').fill(email);
  await page.getByRole('button', { name: 'Lưu thông tin hóa đơn' }).click();
  await expect(page.getByText('Đã lưu thông tin xuất hóa đơn.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Mã số thuế')).toHaveValue('0123456789');
  await page.getByRole('tab', { name: 'Hồ sơ' }).click();
  await expect(page.getByLabel('Họ và tên')).toHaveValue('Nguyễn Ánh Mai');
  await expect(page.getByLabel('Số điện thoại', { exact: true })).toHaveValue('0982345678');
  await page.getByRole('tab', { name: 'Địa chỉ' }).click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Văn phòng' }).getByText('Mặc định'),
  ).toBeVisible();

  const products = (await (await request.get('/api/products?form=seedling')).json()) as {
    items: { slug: string; unit: string; artisan: { slug: string } }[];
  };
  const seedling = products.items.find(({ unit }) => unit === 'cay')!;
  expect(seedling).toBeDefined();
  await page.goto(`/hoa/${seedling.slug}`);
  await page.getByRole('link', { name: 'Yêu cầu báo giá', exact: true }).click();
  await expect(page.getByLabel('Đơn vị tính', { exact: true })).toHaveValue('cay');
  await page.getByLabel('Mô tả quy cách').fill('Cây giống khỏe và sạch sâu bệnh, đóng theo khay.');
  await page.getByLabel('Số lượng', { exact: true }).fill('120');
  await page
    .locator('input[type=file]')
    .setInputFiles('apps/web/src/assets/brand/hoa-cuc-still-768.webp');
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByLabel('Tên liên hệ', { exact: true })).toHaveValue('Nguyễn Ánh Mai');
  await page.getByLabel('Hình thức nhận hàng', { exact: true }).selectOption('delivery');
  await expect(page.getByLabel('Địa chỉ nhận hàng', { exact: true })).toHaveValue(
    /12 đường Tây Tựu/,
  );
  await page
    .getByLabel('Ngày cần giao')
    .fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi yêu cầu báo giá', exact: true }).click();
  await confirmAction(page, 'Gửi yêu cầu');
  await expect(
    page.getByText('Vui lòng xác minh email trước khi gửi yêu cầu báo giá.'),
  ).toBeVisible();

  await page.goto(await verificationLink(request, email));
  await page.getByRole('button', { name: 'Xác minh địa chỉ email' }).click();
  await expect(page.getByText('Email đã được xác minh.')).toBeVisible();
  const drafts = (await (
    await page.request.get('/api/quotation-requests?status=draft')
  ).json()) as {
    items: { id: string; unit: string }[];
  };
  const [draft] = drafts.items;
  expect(draft?.unit).toBe('cay');
  const path = `/api/quotation-requests/${draft!.id}`;
  const detail = (await (await page.request.get(path)).json()) as { images: { large: string }[] };
  expect(detail.images).toHaveLength(1);
  expect((await request.get(detail.images[0]!.large)).status()).toBe(404);
  const key = randomUUID();
  const sent = await page.request.post(`${path}/send`, {
    headers: { ...csrf, 'Idempotency-Key': key },
  });
  const replay = await page.request.post(`${path}/send`, {
    headers: { ...csrf, 'Idempotency-Key': key },
  });
  expect(sent.status()).toBe(200);
  expect(await replay.json()).toEqual(await sent.json());
});

test('danh mục tìm không dấu, chọn mùa và mở được cửa hàng từ thẻ hoa', async ({ page }) => {
  await page.goto('/');
  const growing = page.getByRole('link', { name: /lứa còn trên luống/ });
  const soon = page.getByRole('link', { name: /lứa sắp cắt trong hai tuần tới/ });
  expect(await growing.getAttribute('href')).not.toBe(await soon.getAttribute('href'));
  await page.getByRole('radio', { name: 'Tháng 2', exact: true }).check();
  await page.getByRole('region', { name: 'Mùa hoa tháng 2' }).locator('ul a').first().click();
  await expect(page).toHaveURL(/\/hoa\?phan-loai=[^&]+&thang=2$/);
  await expect(page.getByRole('button', { name: /Mùa hoa tháng 2/ })).toBeVisible();

  await page.goto('/hoa?tim=cuc');
  const cards = page.locator('main article');
  const shop = cards.locator('a[href^="/nha-vuon/"]').first();
  await expect(shop).toBeVisible();
  await shop.click();
  await expect(page).toHaveURL(/\/nha-vuon\//);
});
