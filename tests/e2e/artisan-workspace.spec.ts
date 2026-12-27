import { markHistoricalOrder, test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { sentValue } from './combobox';
import { confirmAction } from './confirm';
import { toast } from './toast';
import { expect, type Page } from '@playwright/test';

async function enter(page: Page, email: string, password = 'Demo12345') {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

const todayVN = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

test('KB-02: nhà vườn tạo lô, thêm nhiều ảnh trên điện thoại, công bố và tải tem', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page, 'vuoncuclam@demo.vbloom.example');
  await page.goto('/quan-ly/lo');
  await page.getByRole('link', { name: 'Tạo lô hoa' }).click();
  const products = page.getByLabel('Sản phẩm', { exact: true });
  await expect(products.locator('option').nth(1)).toBeAttached();
  await products.selectOption({ index: 1 });
  const name = 'Lô nhật ký ' + randomUUID().slice(0, 8);
  await page.getByLabel('Tên lứa').fill(name);
  await page.getByLabel('Ngày bắt đầu').fill(todayVN());
  await page
    .getByLabel('Câu chuyện của lô')
    .fill('Lứa hoa trồng thử ở Tây Tựu để kiểm tra nhật ký sản xuất.');
  await page.getByRole('button', { name: 'Tạo lô hoa' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await page.getByLabel('Tên công đoạn', { exact: true }).fill('Lên luống');
  await page
    .getByLabel('Ảnh công đoạn', { exact: true })
    .setInputFiles([
      'apps/api/seed-assets/photos/f61103982.jpg',
      'apps/api/seed-assets/photos/f61104286.jpg',
    ]);
  await page.getByRole('button', { name: 'Thêm mốc nhật ký' }).click();
  await expect(page.getByRole('heading', { name: 'Nhật ký (1)' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Lên luống/ })).toHaveCount(2);
  await page.getByRole('button', { name: 'Công bố lô' }).click();
  await confirmAction(page, 'Công bố lô');
  const qr = page.getByRole('img', { name: /^Mã QR lô/ });
  await expect(qr).toBeVisible();
  await expect(page.getByRole('button', { name: 'In tem lô' })).toBeEnabled();
  const downloadPending = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Tải tem QR' }).click();
  const download = await downloadPending;
  expect(download.suggestedFilename()).toMatch(/^qr-TT-.*\.png$/);
  const publicLink = page.getByRole('link', { name: 'Mở trang truy xuất' });
  await expect(publicLink).toHaveAttribute('href', /\/lo\/TT-/);
  await publicLink.click();
  await expect(page.getByRole('heading', { name: 'Lên luống' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Mã QR mở nhật ký lô/ })).toBeVisible();
});

test('KB-04: vườn chào đủ, khách chấp nhận trực tiếp, vườn giao và khách xác nhận', async ({
  browser,
}) => {
  const buyer = await browser.newPage();
  const grower = await browser.newPage();
  const title = 'Đặt 300 bó hồng ' + randomUUID().slice(0, 8);
  const day = (offset: number) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
      new Date(Date.now() + offset * 86_400_000),
    );
  try {
    await enter(buyer, 'khachmua1@demo.vbloom.example');
    const gardens = await (await buyer.request.get('/api/artisans?q=Hạnh')).json();
    const gardener = gardens.items.find(({ mainCategory }: { mainCategory: string }) =>
      mainCategory.includes('hồng'),
    );
    expect(gardener).toBeTruthy();
    await buyer.goto(`/nha-vuon/${gardener.slug}`);
    await buyer.getByRole('link', { name: 'Yêu cầu báo giá nhà vườn' }).click();
    await expect(buyer.getByText(`Gửi chỉ định tới nhà vườn: ${gardener.name}`)).toBeVisible();
    await buyer.getByLabel('Tiêu đề', { exact: true }).fill(title);
    await buyer.getByLabel('Mô tả quy cách').fill('Bó hồng 10 cành, gói giấy kraft tại vườn.');
    await buyer.getByLabel('Số lượng', { exact: true }).fill('300');
    await buyer.getByLabel('Đơn vị tính').selectOption('bo');
    await buyer.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(buyer.getByRole('combobox', { name: 'Nhà vườn nhận yêu cầu' })).toHaveValue(
      gardener.name,
    );
    await expect(sentValue(buyer, 'targetArtisanSlug')).toHaveValue(gardener.slug);
    await buyer.getByLabel('Ngày cần giao').fill(day(10));
    await buyer.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await buyer.getByRole('button', { name: 'Gửi yêu cầu báo giá' }).click();
    await confirmAction(buyer, 'Gửi yêu cầu');
    await expect(toast(buyer, 'Đã gửi yêu cầu báo giá.')).toBeVisible();
    const id = new URL(buyer.url()).pathname.split('/').at(-1);
    await enter(grower, 'hongbahanh@demo.vbloom.example');
    await grower.goto(`/quan-ly/yeu-cau-nhan-duoc/${id}`);
    await expect(grower.getByRole('heading', { name: title })).toBeVisible();
    // Đơn vị của yêu cầu (bó) mang sang form chào giá; ngày hết hiệu lực điền sẵn bằng ngày của hạn nhận chào giá
    // (mặc định ba ngày sau ngày tạo, QĐ-14/QĐ-23); gõ "60.000" có dấu chấm vẫn là 60.000 đồng.
    await expect(grower.getByLabel('Số lượng cung ứng (bó)')).toBeVisible();
    await expect(grower.getByLabel('Ngày hết hiệu lực')).toHaveValue(day(3));
    await grower.getByLabel('Đơn giá (đồng/bó)').fill('60.000');
    await grower.getByLabel('Số lượng cung ứng').fill('300');
    const estimate = grower.getByRole('status').filter({ hasText: 'Thành tiền dự kiến' });
    await expect(estimate).toContainText('18.000.000');
    await grower.getByLabel('Ngày giao được').fill(day(5));
    await grower.getByLabel('Ngày hết hiệu lực').fill(day(4));
    await grower.getByRole('button', { name: 'Gửi chào giá' }).click();
    await expect(toast(grower, 'Đã lưu chào giá')).toBeVisible();
    await buyer.reload();
    await buyer.getByRole('button', { name: 'Chấp nhận chào giá' }).click();
    await confirmAction(buyer, 'Chấp nhận chào giá');
    await expect(buyer).toHaveURL(/\/don-hang\//);
    const orderId = new URL(buyer.url()).pathname.split('/').at(-1);
    await markHistoricalOrder(orderId!);
    await grower.goto(`/quan-ly/phan-viec/${orderId}`);
    await grower.getByRole('button', { name: 'Bắt đầu phần việc' }).click();
    await grower.getByText('Ghi nhận giao hàng', { exact: true }).click();
    await grower.getByLabel('Ngày giao thực tế').fill(todayVN());
    await grower.getByRole('button', { name: 'Xác nhận đã giao' }).click();
    await confirmAction(grower, 'Ghi nhận đã giao');
    await expect(grower.getByText('Đã giao', { exact: true }).first()).toBeVisible();
    await buyer.reload();
    await buyer.getByRole('button', { name: 'Xác nhận đã nhận hàng' }).click();
    await confirmAction(buyer, 'Xác nhận đã nhận hàng');
    await expect(buyer.getByText('Khách đã nhận', { exact: true })).toBeVisible();
  } finally {
    await Promise.all([buyer.close(), grower.close()]);
  }
});
