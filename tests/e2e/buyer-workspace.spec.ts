import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('khách mua từ hồ sơ vườn gửi yêu cầu chỉ định, xem tiến trình và lọc danh sách', async ({
  page,
  request,
}) => {
  const gardens = await (await request.get('/api/artisans')).json();
  const garden = gardens.items[0];
  expect(garden).toBeTruthy();
  const title = 'Đặt hoa thử ' + randomUUID().slice(0, 8);
  const delivery = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/nha-vuon/${garden.slug}`);
  await page.getByRole('link', { name: 'Yêu cầu báo giá nhà vườn' }).click();
  await expect(page).toHaveURL(/dang-nhap\?tiep-tuc=/);
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/yeu-cau-bao-gia\/tao\?nha-vuon=/);
  await expect(page.getByLabel('Nhà vườn nhận yêu cầu')).toHaveValue(garden.slug);
  await page.getByLabel('Tiêu đề', { exact: true }).fill(title);
  await page
    .getByLabel('Mô tả quy cách')
    .fill('Chọn hoa đều, giao trong ngày để dùng tại sự kiện.');
  await page.getByLabel('Số lượng', { exact: true }).fill('300');
  await page.getByLabel('Đơn vị tính').selectOption('bo');
  await page.getByLabel('Ngày cần giao').fill(delivery);
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await expect(page.getByRole('heading', { name: 'Chỉnh sửa bản nháp' })).toBeVisible();
  await page.getByRole('button', { name: 'Gửi yêu cầu báo giá' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã gửi yêu cầu báo giá' }),
  ).toBeVisible();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Đã gửi tới nhà vườn' }),
  ).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText('Người thực hiện tiếp theo')).toBeVisible();
  await page.getByRole('link', { name: 'Danh sách yêu cầu' }).click();
  await page.getByLabel('Tìm kiếm', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await expect(page.getByRole('link', { name: title })).toHaveCount(1);
  await page.getByRole('link', { name: title }).click();
  await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
  await expect(page.locator('main').getByText('Đã hủy', { exact: true })).toBeVisible();
});
