import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';

const password = 'Demo12345';
const adminEmail = process.env.ADMIN_EMAIL || 'quantri@vbloom.example';
const adminPassword = process.env.ADMIN_PASSWORD || 'Admin12345';

async function login(page: Page, email: string, secret = password) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test('SC-09 & bảng giá sỉ: đặt tham quan từ nhà vườn, QR check-in, xem bảng giá', async ({
  browser,
  page,
}) => {
  // Homepage price snapshot & public wholesale price board
  await page.goto('/');
  await expect(page.getByText('Cúc đại đóa vàng Tây Tựu')).toBeVisible();
  await page.goto('/gia-hoa');
  await expect(
    page.getByRole('heading', { name: 'Bảng giá hoa sỉ tham khảo Tây Tựu' }),
  ).toBeVisible();
  await expect(page.getByText('Cúc đại đóa vàng Tây Tựu')).toBeVisible();
  await fits(page);

  // Storefront tour CTA -> experience booking -> payment -> QR gate check-in
  await page.goto('/nha-vuon/vuon-cuc-ong-lam');
  await page
    .getByRole('navigation', { name: 'Khám phá nhà vườn' })
    .getByRole('link', { name: /Lịch đón/ })
    .click();
  await expect(page).toHaveURL(/muc=lich-don/);
  await fits(page);
  await page.getByRole('link', { name: 'Đặt lịch tham quan' }).first().click();
  await expect(page).toHaveURL(/\/trai-nghiem\//);
  await expect(page.getByRole('heading', { name: 'Chọn ngày và khung giờ' })).toBeVisible();
  await fits(page);

  // Sign in as buyer and reserve slot
  const expUrl = page.url();
  await login(page, 'khachmua1@demo.vbloom.example');
  await page.goto(expUrl);
  await page.getByLabel('Số lượng khách', { exact: true }).fill('1');
  // SePay là mặc định khi đã cấu hình; ca này kiểm đường VietQR có mô phỏng của sandbox nên chọn rõ.
  const method = page.getByLabel('Phương thức thanh toán');
  await expect(method).toHaveValue('sepay');
  await method.selectOption('vietqr');
  await page.getByRole('button', { name: 'Đặt giữ chỗ & thanh toán' }).click();
  await expect(page).toHaveURL(/\/ve-tham-quan\/TTV-/);
  const code = page.url().split('/').pop()!;
  await fits(page);

  await page.getByRole('button', { name: 'Mô phỏng thanh toán' }).click();
  await expect(page.getByRole('img', { name: `Mã QR vé ${code}` })).toBeVisible();

  const gateCode = await page.getByText(/^TTV-[0-9]{4}-[A-Z0-9]{4}[.][A-F0-9]{16}$/).textContent();
  await page.goto('/khach-hang');
  await expect(page.getByText(code)).toBeVisible();
  await fits(page);

  // Farm owner checks in the pass via manual QR code input
  const farmContext = await browser.newContext();
  const farmPage = await farmContext.newPage();
  try {
    await login(farmPage, 'vuoncuclam@demo.vbloom.example');
    await farmPage.goto('/quan-ly/tham-quan');
    await expect(farmPage.getByRole('heading', { name: 'Soát vé QR tại cổng vườn' })).toBeVisible();
    await farmPage.getByLabel('Mã vé tham quan', { exact: true }).fill(gateCode!);
    await farmPage.getByRole('button', { name: 'Xác nhận soát vé' }).click();
    await expect(farmPage.getByText('Chỉ được soát vé trong khung giờ tham quan.')).toBeVisible();
    await fits(farmPage);

    // Farm analytics & CSV link
    await farmPage.goto('/quan-ly/thong-ke');
    await expect(
      farmPage.getByRole('heading', { name: 'Doanh thu theo 3 kênh (khớp sổ cái)' }),
    ).toBeVisible();
    await expect(farmPage.getByRole('img', { name: /^Biểu đồ doanh thu theo ngày/ })).toBeVisible();
    await expect(farmPage.getByText('Số dư ví khớp sổ cái')).toBeVisible();
    await farmPage.getByText('7 ngày', { exact: true }).click();
    await expect(farmPage.getByRole('radio', { name: '7 ngày', exact: true })).toBeChecked();
    await expect(farmPage).toHaveURL(/ky=7d/);
    await expect(farmPage.getByRole('link', { name: 'Tải CSV đối soát' })).toHaveAttribute(
      'href',
      '/api/my/analytics/export.csv?period=7d',
    );
    await fits(farmPage);

    // Farm wallet ledger link for tourism entries -> /quan-ly/tham-quan (never /quan-ly/phan-viec/null)
    await farmPage.goto('/quan-ly/vi-tien');
    await farmPage.getByRole('tab', { name: 'Ký quỹ và phí' }).click();
    await expect(farmPage.getByRole('heading', { name: 'Lịch sử ký quỹ và phí' })).toBeVisible();
    await expect(farmPage.locator('a[href="/quan-ly/phan-viec/null"]')).toHaveCount(0);
    // Khoản vừa nhận chưa có mã nguồn. Đi tới danh sách đặt vé, không đoán mã từ ID.
    const visitLink = farmPage
      .getByRole('link', { name: 'Xem lịch đón khách', exact: true })
      .first();
    await expect(visitLink).toBeVisible();
    await expect(visitLink).toHaveAttribute('href', '/quan-ly/tham-quan?buoi=all');
    await visitLink.click();
    await expect(farmPage).toHaveURL(/quan-ly\/tham-quan\?buoi=all$/);
    await farmPage.getByLabel('Tìm tên khách hoặc mã vé').fill(code);
    await expect(farmPage).toHaveURL(new RegExp('tim=' + code));
    await expect(farmPage.getByText(code, { exact: true })).toBeVisible();
    await fits(farmPage);
  } finally {
    await farmContext.close();
  }
});

test('Quản trị bảng giá, thống kê toàn sàn & quyền riêng tư NĐ 13 trên /tai-khoan', async ({
  browser,
  page,
}) => {
  await login(page, 'khachmua1@demo.vbloom.example');
  await page.goto('/tai-khoan');
  await page.getByRole('tab', { name: 'Thông báo' }).click();
  await expect(page.getByRole('heading', { name: 'Tùy chọn nhận thông báo' })).toBeVisible();
  await page.getByRole('button', { name: 'Lưu tùy chọn thông báo' }).click();
  await expect(page.getByText('Đã lưu tùy chọn thông báo.')).toBeVisible();

  await page.getByRole('tab', { name: 'Quyền riêng tư' }).click();
  await expect(
    page.getByRole('heading', { name: 'Quyền riêng tư & Dữ liệu cá nhân (NĐ 13/2023)' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Yêu cầu ẩn danh tài khoản' }).click();
  await expect(page.getByRole('heading', { name: 'Xác nhận ẩn danh tài khoản?' })).toBeVisible();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await fits(page);

  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  try {
    await login(adminPage, adminEmail, adminPassword);
    await adminPage.goto('/quan-tri/gia-hoa');
    await expect(adminPage.getByRole('heading', { name: 'Bảng giá sỉ', level: 1 })).toBeVisible();
    await fits(adminPage);

    await adminPage.goto('/quan-tri/thong-ke');
    await expect(adminPage.getByRole('heading', { name: 'Phễu yêu cầu báo giá sỉ' })).toBeVisible();
    await expect(adminPage.getByRole('heading', { name: 'Việc vận hành quá hạn' })).toBeVisible();
    await expect(
      adminPage.getByRole('heading', { name: 'Phễu duyệt hồ sơ nhà vườn' }),
    ).toBeVisible();
    await expect(
      adminPage.getByRole('heading', { name: 'Doanh số toàn sàn và đối soát ký quỹ' }),
    ).toBeVisible();
    if (await adminPage.evaluate(() => !matchMedia('(min-width: 640px)').matches)) {
      await expect(
        adminPage.getByRole('figure', { name: /^Doanh thu toàn sàn theo tuần/ }),
      ).toBeVisible();
      await adminPage.getByRole('button', { name: 'Xem từng ngày' }).click();
      await expect(adminPage.getByRole('button', { name: 'Gộp theo tuần' })).toBeVisible();
    }
    await expect(
      adminPage.getByRole('figure', { name: /^Doanh thu toàn sàn theo ngày/ }),
    ).toBeVisible();
    await expect(adminPage.getByText('Chênh lệch ký quỹ: 0 đ')).toBeVisible();
    await fits(adminPage);
  } finally {
    await adminContext.close();
  }
});

test('Nhà vườn mở phần việc từ lịch sử chuyến và quay về đúng dòng bằng nút lẫn nút trình duyệt', async ({
  page,
}) => {
  await login(page, 'vuonlycothu@demo.vbloom.example');
  await page.goto('/giao-hang');

  const wide = (page.viewportSize()?.width ?? 1280) >= 1000;
  const breadcrumb = page.getByRole('navigation', { name: 'Đường dẫn' });
  const historyReturnLink = wide
    ? breadcrumb.getByRole('link', { name: 'Lịch sử chuyến', exact: true })
    : page.getByRole('link', { name: 'Về lịch sử chuyến', exact: true });
  const defaultReturnLink = wide
    ? breadcrumb.getByRole('link', { name: 'Phần việc', exact: true })
    : page.getByRole('link', { name: 'Về danh sách', exact: true });

  const pastTrips = page.getByRole('table', { name: 'Chuyến các ngày trước' });
  await expect(pastTrips).toBeVisible();
  const rows = pastTrips.locator('tbody tr');
  const rowCount = await rows.count();
  expect(rowCount).toBeGreaterThan(1);

  // Chọn một dòng không phải dòng đầu để chứng minh tiêu điểm trả về đúng dòng đã mở.
  const targetIndex = Math.min(2, rowCount - 1);
  const targetRow = rows.nth(targetIndex);
  const tripId = await targetRow.locator('[data-past-trip]').getAttribute('data-past-trip');
  expect(tripId).toBeTruthy();

  const rowLinkByTrip = () =>
    pastTrips
      .locator('tbody tr')
      .filter({ has: page.locator(`[data-past-trip="${tripId}"]`) })
      .getByRole('link');

  const initialLink = rowLinkByTrip();
  const expectedHref = await initialLink.getAttribute('href');
  expect(expectedHref).toMatch(/^\/quan-ly\/phan-viec\/[^/?]+$/);

  // Cách 1: quay về bằng liên kết ngữ cảnh (breadcrumb máy tính "Lịch sử chuyến" / nút điện thoại "Về lịch sử chuyến").
  await initialLink.click();
  await expect(page).toHaveURL(new RegExp(`${expectedHref}$`));
  await expect(
    page.getByRole('heading', { name: 'Phần việc được giao', exact: true }),
  ).toBeVisible();
  await expect(historyReturnLink).toBeVisible();
  await expect(historyReturnLink).toHaveAttribute('href', '/giao-hang');
  await fits(page);

  await historyReturnLink.click();
  await expect(page).toHaveURL(/\/giao-hang$/);
  await expect(pastTrips).toBeVisible();
  await expect(rowLinkByTrip()).toBeVisible();
  await expect(rowLinkByTrip()).toBeFocused();

  // Cách 2: mở lại cùng dòng rồi quay về bằng nút Back của trình duyệt.
  await rowLinkByTrip().click();
  await expect(page).toHaveURL(new RegExp(`${expectedHref}$`));
  await expect(historyReturnLink).toBeVisible();
  await expect(historyReturnLink).toHaveAttribute('href', '/giao-hang');
  await page.goBack();
  await expect(page).toHaveURL(/\/giao-hang$/);
  await expect(pastTrips).toBeVisible();
  await expect(rowLinkByTrip()).toBeVisible();
  await expect(rowLinkByTrip()).toBeFocused();

  // Mở từ lịch sử để nạp sessionStorage, sau đó rời sang danh sách phần việc rồi kiểm tra hai đường không đi từ lịch sử:
  // 1) bấm vào phần việc từ /quan-ly/phan-viec; 2) mở thẳng URL từ một trang khác (không phải reload cùng trang).
  await rowLinkByTrip().click();
  await expect(page).toHaveURL(new RegExp(`${expectedHref}$`));

  await page.goto('/quan-ly/phan-viec');
  const workList = page.getByRole('table', { name: 'Danh sách phần việc' });
  await expect(workList).toBeVisible();
  const workLink = workList.locator(`a[href="${expectedHref}"]`).first();
  await expect(workLink).toBeVisible();
  await workLink.click();
  await expect(page).toHaveURL(new RegExp(`${expectedHref}$`));
  await expect(
    page.getByRole('heading', { name: 'Phần việc được giao', exact: true }),
  ).toBeVisible();
  await expect(defaultReturnLink).toBeVisible();
  await expect(defaultReturnLink).toHaveAttribute('href', '/quan-ly/phan-viec');
  await expect(historyReturnLink).toHaveCount(0);

  await page.goto('/quan-ly');
  await page.goto(expectedHref!);
  await expect(
    page.getByRole('heading', { name: 'Phần việc được giao', exact: true }),
  ).toBeVisible();
  await expect(defaultReturnLink).toBeVisible();
  await expect(defaultReturnLink).toHaveAttribute('href', '/quan-ly/phan-viec');
  await expect(historyReturnLink).toHaveCount(0);
  await fits(page);
});
