import { test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { sentValue } from './combobox';
import { chooseMenuAction, confirmAction } from './confirm';
import { toast } from './toast';
import { expect } from '@playwright/test';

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
  // Tóm tắt nhà vườn chỉ định hiện ngay trên bước 1; ô gợi ý + slug ẩn nằm ở bước 2.
  await expect(page.getByText(`Gửi chỉ định tới nhà vườn: ${garden.name}`)).toBeVisible();
  await page.getByLabel('Tiêu đề', { exact: true }).fill(title);
  await page
    .getByLabel('Mô tả quy cách')
    .fill('Chọn hoa đều, giao trong ngày để dùng tại sự kiện.');
  await page.getByLabel('Số lượng', { exact: true }).fill('300');
  await page.getByLabel('Đơn vị tính').selectOption('bo');
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Nhà vườn nhận yêu cầu' })).toHaveValue(
    garden.name,
  );
  await expect(sentValue(page, 'targetArtisanSlug')).toHaveValue(garden.slug);
  await page.getByLabel('Ngày cần giao').fill(delivery);
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await expect(page.getByRole('heading', { name: 'Chỉnh sửa bản nháp' })).toBeVisible();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi yêu cầu báo giá' }).click();
  await confirmAction(page, 'Gửi yêu cầu');
  await expect(toast(page, 'Đã gửi yêu cầu báo giá.')).toBeVisible();
  const sent = page.getByRole('listitem').filter({ hasText: 'Đã gửi tới nhà vườn' });
  await expect(sent).toHaveAttribute('aria-current', 'step');
  // Sáu bước phân biệt rõ: Nháp đã xong, bước hiện tại nổi bật, các bước sau chưa tới.
  await expect(page.getByRole('listitem').filter({ hasText: /^Nháp/ })).toHaveAttribute(
    'data-state',
    'done',
  );
  await expect(sent).toHaveAttribute('data-state', 'current');
  await expect(sent).toContainText('Đang ở bước này');
  await expect(page.getByRole('listitem').filter({ hasText: 'Đã giao' }).last()).toHaveAttribute(
    'data-state',
    'upcoming',
  );
  await expect(page.getByText(/^Bước tiếp theo/)).toBeVisible();
  // Màn rộng về danh sách bằng đường dẫn đầu trang; dưới 1000px đường dẫn ẩn và có liên kết quay lại.
  await page
    .getByRole('navigation', { name: 'Đường dẫn' })
    .getByRole('link', { name: 'Yêu cầu báo giá' })
    .or(page.getByRole('link', { name: 'Danh sách yêu cầu', exact: true }))
    .click();
  await page.getByLabel('Tìm kiếm', { exact: true }).fill(title);
  await expect(page).toHaveURL(/tim=/);
  await expect(page.getByRole('link', { name: title })).toHaveCount(1);
  await page.getByRole('link', { name: title }).click();
  await chooseMenuAction(page, 'Hủy yêu cầu');
  await confirmAction(page, 'Hủy yêu cầu');
  await expect(page.locator('main').getByText('Đã hủy', { exact: true })).toBeVisible();
  // Lời báo vẫn hiện dù nút hủy không còn trong menu sau thao tác.
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã thực hiện: hủy yêu cầu.' }),
  ).toBeVisible();
  // Yêu cầu bị hủy khi mới gửi: bước "Đã gửi tới nhà vườn" được đánh dấu là nơi dừng.
  const stopped = page.getByRole('listitem').filter({ hasText: 'Dừng tại đây' });
  await expect(stopped).toHaveCount(1);
  await expect(stopped).toContainText('Đã gửi tới nhà vườn');
  await expect(stopped).toContainText('Đã hủy');
  await expect(stopped).toHaveAttribute('data-state', 'stopped');
});

test('hủy yêu cầu: thoát khỏi hộp xác nhận không gọi API và không đổi gì', async ({
  page,
  request,
}) => {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
  const list = await (await page.request.get('/api/quotation-requests?q=cúc vàng')).json();
  const target = list.items.find(({ status }: { status: string }) => status === 'bidding');
  expect(target).toBeTruthy();
  const writes: string[] = [];
  page.on('request', (call) => {
    if (call.method() !== 'GET') writes.push(call.url());
  });
  await page.goto(`/yeu-cau-bao-gia/${target.id}`);
  await chooseMenuAction(page, 'Hủy yêu cầu');
  const dialog = page.getByRole('dialog', { name: 'Hủy yêu cầu?' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Không hoàn tác được');
  await expect(dialog.getByRole('button', { name: 'Quay lại' })).toBeFocused();
  await dialog.getByLabel('Lý do hủy yêu cầu').fill('Chỉ thử hộp xác nhận.');
  // Quay lại, rồi mở lại và thoát bằng Esc: cả hai đường đều không gửi gì.
  await dialog.getByRole('button', { name: 'Quay lại' }).click();
  await expect(dialog).toBeHidden();
  // Tiêu điểm trở về nút mở menu.
  await expect(page.getByRole('button', { name: 'Thao tác khác', exact: true })).toBeFocused();
  await chooseMenuAction(page, 'Hủy yêu cầu');
  await expect(dialog).toBeVisible();
  // Lý do đã nhập vẫn còn khi mở lại.
  await expect(dialog.getByLabel('Lý do hủy yêu cầu')).toHaveValue('Chỉ thử hộp xác nhận.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(writes).toEqual([]);
  const after = await (await request.get('/api/health')).json();
  expect(after.status).toBe('ok');
  const detail = await (await page.request.get(`/api/quotation-requests/${target.id}`)).json();
  expect(detail.status).toBe('bidding');
  await expect(page.getByRole('listitem').filter({ hasText: 'Nhà vườn chào giá' })).toHaveAttribute(
    'aria-current',
    'step',
  );
});

test('ô tiền: gõ "3.200" hay "3200" đều là 3.200 đồng, bàn phím số trên điện thoại', async ({
  page,
}) => {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
  await page.goto('/yeu-cau-bao-gia/tao');
  const price = page.getByLabel('Đơn giá mong muốn (đồng)');
  const sent = page.locator('input[type="hidden"][name="desiredUnitPrice"]');
  await expect(price).toHaveAttribute('inputmode', 'numeric');
  for (const typed of ['3.200', '3200']) {
    await price.fill('');
    await price.pressSequentially(typed);
    await expect(price).toHaveValue('3.200');
    await expect(sent).toHaveValue('3200');
  }
  await price.fill('1200000');
  await expect(price).toHaveValue('1.200.000');
  await expect(sent).toHaveValue('1200000');
  // Quá mức tối đa 100.000.000 đồng: báo lỗi tại trường và không có giá trị gửi đi.
  await price.fill('100000001');
  await price.blur();
  await expect(page.getByText('Tối đa 100.000.000 đồng.')).toBeVisible();
  await expect(price).toHaveAttribute('aria-invalid', 'true');
});

test('điện thoại: thanh tab dưới cùng và bảng "Thêm" liệt kê đủ mục theo nhóm, đóng sau khi chọn', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill('hongbahanh@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
  // Chủ vườn là thành viên nên về /khach-hang; chuyển sang Kênh nhà vườn bằng nút ở header.
  await page.goto('/quan-ly');
  const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
  const toggle = nav.getByRole('button', { name: /^Thêm/ });
  await expect(toggle).toBeVisible();
  expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Thanh tab đáy hiện 4 mục chính trước khi mở bảng "Thêm".
  await expect(nav.getByRole('link')).toHaveCount(4);

  await toggle.click();
  const close = nav.getByRole('button', { name: 'Đóng', exact: true });
  await expect(close).toBeVisible();
  for (const group of ['Bán hàng', 'Vườn', 'Tiền', 'Phản hồi', 'Cá nhân'])
    await expect(nav.getByRole('list', { name: group })).toBeAttached();
  await expect(nav.getByRole('link', { name: 'Tổng quan' }).last()).toHaveAttribute(
    'aria-current',
    'page',
  );
  const last = nav.getByRole('link', { name: 'Tài khoản' });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  // Chọn mục khác trong bảng: sang trang mới và bảng đóng.
  await nav
    .getByRole('link', { name: /^Sản phẩm/ })
    .last()
    .click();
  await expect(page).toHaveURL(/\/quan-ly\/san-pham$/);
  await expect(close).toBeHidden();

  // Chọn lại đúng mục đang mở cũng đóng bảng.
  await toggle.click();
  await expect(close).toBeVisible();
  await nav
    .getByRole('link', { name: /^Sản phẩm/ })
    .last()
    .click();
  await expect(close).toBeHidden();

  // Esc đóng bảng và trả tiêu điểm về nút mở.
  await toggle.click();
  await expect(close).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(close).toBeHidden();
  await expect(toggle).toBeFocused();
});
