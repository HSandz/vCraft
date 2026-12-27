import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';

const DEMO_PASSWORD = 'Demo12345';
const ADMIN_EMAIL = 'quantri@vbloom.example';
const ADMIN_PASSWORD = 'Admin12345';

async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/dang-nhap/);
}

async function settleFrames(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function expectNoHorizontalOverflow(page: Page, context: string) {
  await settleFrames(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${context} không được tràn ngang`).toBeLessThanOrEqual(1);
}

test('tài chính chờ 2FA: ưu tiên việc ở đầu tổng quan và không cho mở hộp xác nhận khi thiếu 2FA', async ({
  page,
}) => {
  await login(page, 'finance-admin@demo.vbloom.example');
  await expect(page).toHaveURL('/quan-tri');
  await expect(page.getByRole('heading', { level: 1, name: 'Bàn điều hành' })).toBeVisible();

  const financeLead = page.locator('section[aria-label="Việc tài chính"]');
  const figures = page.locator('section[aria-label*="ngày qua"]');
  await expect(financeLead).toBeVisible();
  await expect(figures).toBeVisible();

  // Khối ưu tiên tài chính phải nằm trên phần doanh số/biểu đồ.
  const leadBox = await financeLead.boundingBox();
  const figuresBox = await figures.boundingBox();
  expect(leadBox).not.toBeNull();
  expect(figuresBox).not.toBeNull();
  expect(leadBox!.y).toBeLessThan(figuresBox!.y);

  await expect(
    financeLead.getByText(
      'Bạn vẫn có thể xem các khoản. Cần xác thực hai bước trước khi ghi nhận.',
    ),
  ).toBeVisible();
  await expect(
    financeLead.getByRole('link', { name: /Thiết lập xác thực hai bước|Xác thực phiên/ }),
  ).toHaveAttribute('href', '/tai-khoan?muc=bao-mat#xac-thuc-hai-buoc');
  await expect(financeLead.getByRole('link', { name: 'Mở danh sách xử lý' })).toHaveCount(0);

  await page.goto('/quan-tri/tai-chinh');
  await expect(page.getByRole('heading', { level: 1, name: 'Tài chính' })).toBeVisible();
  // Chờ trạng thái 2FA tải xong trước khi kiểm tra các nút thao tác theo từng hàng chờ.
  const factorBanner = page
    .getByText('Cần thiết lập xác thực hai bước (2FA)')
    .or(page.getByText('Duyệt và chi tiền cần xác thực hai bước'));
  await expect(factorBanner).toBeVisible();

  let checkedGatedQueues = 0;

  // Hàng chờ biên lai: chỉ kiểm tra hộp thoại khi dữ liệu demo có biên lai đang chờ.
  await expect(
    page
      .getByRole('table', { name: 'Biên lai chờ đối soát' })
      .or(page.getByText('Chưa có biên lai chờ đối soát')),
  ).toBeVisible();
  const viewReceipt = page.getByRole('button', { name: /^Xem biên lai/ }).first();
  if ((await viewReceipt.count()) > 0) {
    checkedGatedQueues += 1;
    await viewReceipt.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(
        /(Thiết lập xác thực hai bước|Xác thực phiên hai bước) để xác nhận hoặc từ chối biên lai này/,
      ),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Xác nhận đã nhận tiền' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Từ chối biên lai' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }

  // Hàng chờ rút tiền: không lộ nút duyệt/chi tiền; bấm nút 2FA chỉ mở hộp thoại xác thực bước hai.
  await page.getByRole('tab', { name: /^Rút tiền chờ duyệt/ }).click();
  await expect(page).toHaveURL(/muc=rut-tien/);
  await expect(
    page
      .getByRole('table', { name: 'Yêu cầu rút tiền' })
      .or(page.getByText('Chưa có yêu cầu rút tiền')),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Duyệt rút tiền' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ghi nhận đã chuyển tiền' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Từ chối rút tiền' })).toHaveCount(0);
  const payoutGateBtn = page
    .getByRole('button', { name: /^(Thiết lập|Xác thực) 2FA để duyệt$/ })
    .first();
  if ((await payoutGateBtn.count()) > 0) {
    checkedGatedQueues += 1;
    await payoutGateBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('heading', { name: /^Xác thực hai bước cho yêu cầu rút/ }),
    ).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: /Duyệt rút tiền|Ghi nhận đã chuyển tiền/ }),
    ).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }

  // Hàng chờ hoàn tiền: không lộ nút "Ghi nhận đã hoàn" khi chưa đủ 2FA.
  await page.getByRole('tab', { name: /^Hoàn tiền/ }).click();
  await expect(page).toHaveURL(/muc=hoan-tien/);
  await expect(
    page
      .getByRole('table', { name: 'Khoản chờ hoàn' })
      .or(page.getByText('Không còn khoản chờ hoàn')),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ghi nhận đã hoàn' })).toHaveCount(0);
  const refundGateBtn = page
    .getByRole('button', { name: /^(Thiết lập|Xác thực) 2FA để ghi hoàn$/ })
    .first();
  if ((await refundGateBtn.count()) > 0) {
    checkedGatedQueues += 1;
    await refundGateBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('heading', { name: /^Xác thực hai bước cho khoản hoàn/ }),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Ghi nhận đã hoàn' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }

  expect(
    checkedGatedQueues,
    'Dữ liệu demo cần có ít nhất một hàng chờ tài chính để kiểm chứng cổng 2FA',
  ).toBeGreaterThan(0);
});

test('danh sách quản trị đổi giữa bảng và thẻ từ 320 đến 1440 px không tràn ngang', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const resizeErrors: string[] = [];
  page.on('pageerror', (error) => {
    if (error.message.includes('ResizeObserver')) resizeErrors.push(error.message);
  });
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await expect(page).toHaveURL('/quan-tri');

  const routes = [
    { path: '/quan-tri/duyet-nha-vuon', table: 'Hồ sơ nhà vườn' },
    { path: '/quan-tri/don-ban-le', table: 'Danh sách đơn bán lẻ' },
    { path: '/quan-tri/tai-chinh?muc=hoan-tien', table: 'Khoản chờ hoàn' },
    { path: '/quan-tri/tai-chinh?muc=hoa-don', table: 'Yêu cầu hóa đơn GTGT' },
  ] as const;

  const widths = [1440, 390, 320, 999, 1000, 1024] as const;

  for (const route of routes) {
    await page.goto(route.path);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.getByRole('table', { name: route.table })).toBeVisible();

    for (const width of widths) {
      await page.setViewportSize({ width, height: width === 320 ? 780 : 900 });
      await expectNoHorizontalOverflow(page, `${route.path} @ ${width}px`);

      if (route.path === '/quan-tri/duyet-nha-vuon' && width <= 390) {
        const title = page.getByRole('table', { name: route.table }).getByRole('rowheader').first();
        await expect(title).toHaveCSS('font-size', '16px');
      }

      const nav = page.getByRole('navigation', { name: 'Không gian làm việc' });
      await expect(nav).toBeVisible();
      if (width < 1000) {
        const more = nav.getByRole('button', { name: 'Thêm mục điều hướng', exact: true });
        await expect(more).toBeVisible();
      }

      if (route.path === '/quan-tri/tai-chinh?muc=hoa-don') {
        const pdfLink = page.getByRole('link', { name: /^Tải PDF/ }).first();
        if ((await pdfLink.count()) > 0) {
          const box = await pdfLink.boundingBox();
          expect(box, `Tải PDF @ ${width}px`).not.toBeNull();
          expect(box!.width, `Tải PDF @ ${width}px không bị ép dọc`).toBeGreaterThanOrEqual(48);
          expect(
            box!.height,
            `Tải PDF @ ${width}px không vỡ thành cột chữ dọc`,
          ).toBeLessThanOrEqual(64);
        }
      }
    }
  }
  expect(resizeErrors, 'Đổi giữa bảng và thẻ không tạo vòng lặp đo kích thước').toEqual([]);
});

test('vào chi tiết bằng bàn phím nhận tiêu điểm h1 và qua breadcrumb về đúng URL có lọc, giữ dòng', async ({
  page,
}) => {
  // Breadcrumb khu làm việc hiển thị từ 1.000 px trở lên.
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page, 'moderator@demo.vbloom.example');
  await expect(page).toHaveURL('/quan-tri');

  await page.goto('/quan-tri/duyet-nha-vuon');
  const statusGroup = page.getByRole('group', { name: 'Lọc hồ sơ theo trạng thái' });
  const activeChip = statusGroup.getByRole('button', { name: /^Đang hoạt động/ });
  await activeChip.click();
  await expect(page).toHaveURL('/quan-tri/duyet-nha-vuon?trang-thai=active');

  const table = page.getByRole('table', { name: 'Hồ sơ nhà vườn' });
  const rowLinks = table.locator('tbody th a[href^="/quan-tri/duyet-nha-vuon/"]');
  await expect(rowLinks.first()).toBeVisible();
  const linkCount = await rowLinks.count();
  expect(linkCount).toBeGreaterThan(0);

  // Chọn dòng thứ 3 nếu có để chắc chắn tiêu điểm trả về đúng dòng đã mở, không phải dòng đầu.
  const targetIndex = Math.min(2, linkCount - 1);
  const targetLink = rowLinks.nth(targetIndex);
  const expectedHref = await targetLink.getAttribute('href');
  expect(expectedHref).toMatch(/^\/quan-tri\/duyet-nha-vuon\/[^/?]+\?ve=%3Ftrang-thai%3Dactive$/);
  const farmName = (await targetLink.locator('span').last().innerText()).trim();
  expect(farmName.length).toBeGreaterThan(0);

  await targetLink.focus();
  await expect(targetLink).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(/\/quan-tri\/duyet-nha-vuon\/[^/?]+\?ve=%3Ftrang-thai%3Dactive$/);
  const detailHeading = page.locator('main h1');
  await expect(detailHeading).toHaveText(farmName);
  await expect(detailHeading).toBeFocused();

  const breadcrumb = page.getByRole('navigation', { name: 'Đường dẫn' });
  const backCrumb = breadcrumb.getByRole('link', { name: 'Nhà vườn', exact: true });
  await expect(backCrumb).toHaveAttribute('href', '/quan-tri/duyet-nha-vuon?trang-thai=active');
  await expect(backCrumb).toBeVisible();
  expect((await backCrumb.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  await backCrumb.click();

  await expect(page).toHaveURL('/quan-tri/duyet-nha-vuon?trang-thai=active');
  await expect(activeChip).toHaveAttribute('aria-pressed', 'true');

  const returnedLink = page.locator(`main table tbody th a[href="${expectedHref}"]`);
  await expect(returnedLink).toBeVisible();
  await expect(returnedLink).toBeFocused();
});
