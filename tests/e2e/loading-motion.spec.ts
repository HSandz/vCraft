import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = 'Demo12345';

test.beforeEach(() => {
  test.skip(
    ['tablet', 'mobile'].includes(test.info().project.name),
    'Tự đặt khổ màn hình trong từng ca.',
  );
});

async function apiLogin(page: Page, email: string) {
  const [a, b, c] = randomBytes(3);
  const res = await page.request.post('/api/auth/login', {
    headers: {
      'X-vCraft-Request': '1',
      'Idempotency-Key': randomUUID(),
      'X-Forwarded-For': `10.${a}.${b}.${c}`,
    },
    data: { email, password: DEMO_PASSWORD },
  });
  expect(res.ok(), `Đăng nhập ${email} thất bại (${res.status()})`).toBe(true);
}

test('Tài chính: không lóe Loading to khi đổi tab nhanh; mạng chậm hiện khung bảng + trạng thái rồi trả dữ liệu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apiLogin(page, 'finance-admin@demo.vbloom.example');
  await page.goto('/quan-tri/tai-chinh');
  await expect(page.getByRole('tab', { name: /^Biên lai chờ đối soát/ })).toBeVisible();

  // Giữ phản hồi Hoàn tiền lại bằng cổng Promise để xác nhận khung bảng + nhãn trạng thái và không có nút duyệt cũ.
  let releaseRefunds!: () => void;
  const refundsGate = new Promise<void>((resolve) => {
    releaseRefunds = resolve;
  });
  await page.route('**/api/admin/refunds*', async (route) => {
    await refundsGate;
    await route.continue();
  });

  await page.getByRole('tab', { name: /^Hoàn tiền/ }).click();
  await expect(page.getByRole('group', { name: 'Lọc theo trạng thái hoàn' })).toBeVisible();
  await expect(page.getByText('Đang tải danh sách khoản chờ hoàn…')).toBeVisible();
  await expect(page.locator('[class*="stateLoading"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ghi nhận đã hoàn' })).toHaveCount(0);

  releaseRefunds();
  await expect(
    page
      .getByRole('table', { name: 'Khoản chờ hoàn' })
      .or(page.getByText('Không còn khoản chờ hoàn')),
  ).toBeVisible();
  await page.unroute('**/api/admin/refunds*');

  // Sổ giao dịch: giữ nguyên thanh lọc khi đang đợi, hiện khung bảng 6 cột, không lóe Loading to.
  let releaseLedger!: () => void;
  const ledgerGate = new Promise<void>((resolve) => {
    releaseLedger = resolve;
  });
  await page.route('**/api/admin/finance/transactions*', async (route) => {
    await ledgerGate;
    await route.continue();
  });

  await page.getByRole('tab', { name: /^Sổ giao dịch/ }).click();
  await expect(page.getByPlaceholder('Nhập mã tham chiếu thanh toán…')).toBeVisible();
  await expect(page.getByText('Đang tải sổ giao dịch…')).toBeVisible();
  await expect(page.locator('[class*="stateLoading"]')).toHaveCount(0);

  releaseLedger();
  await expect(
    page.getByRole('table', { name: 'Sổ giao dịch' }).or(page.getByText('Chưa có giao dịch')),
  ).toBeVisible();
  await page.unroute('**/api/admin/finance/transactions*');
});

test('Vé tham quan bị báo (390 px): chuyển tab không giữ nút quyết định cũ và tôn trọng reduced-motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await apiLogin(page, 'super-admin@demo.vbloom.example');
  await page.goto('/quan-tri/ve-tham-quan');
  await expect(page.getByRole('tab', { name: 'Chờ xử lý', selected: true })).toBeVisible();

  let releaseReports!: () => void;
  const reportsGate = new Promise<void>((resolve) => {
    releaseReports = resolve;
  });
  await page.route('**/api/admin/tour-bookings/reports*', async (route) => {
    await reportsGate;
    await route.continue();
  });

  await page.getByRole('tab', { name: 'Đã xử lý' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Vé tham quan' })).toBeVisible();
  await expect(page.getByText('Đang tải báo cáo đã xử lý…')).toBeVisible();
  await expect(page.locator('[class*="stateLoading"]')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Xử lý tiền vé' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hoàn tiền cho khách' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Trả tiền cho vườn' })).toHaveCount(0);

  const shimmerAnim = await page.evaluate(() => {
    const skel = document.querySelector<HTMLElement>('[class*="skeleton"]');
    return skel ? getComputedStyle(skel).animationName : null;
  });
  expect(shimmerAnim).toBe('none');

  releaseReports();
  await expect(
    page.locator('ul[class*="reports"]').or(page.getByText('Chưa xử lý báo cáo nào')),
  ).toBeVisible();
  await page.unroute('**/api/admin/tour-bookings/reports*');
});

test('Lỗi quyền/mạng khi chuyển hàng chờ vẫn hiện ErrorState và Thử lại hồi phục được', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apiLogin(page, 'finance-admin@demo.vbloom.example');
  await page.goto('/quan-tri/tai-chinh');
  await expect(page.getByRole('tab', { name: /^Biên lai chờ đối soát/ })).toBeVisible();

  let blocked = true;
  await page.route('**/api/admin/refunds*', async (route) => {
    if (blocked) {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Không đủ quyền xem hàng chờ này.' }),
      });
      return;
    }
    await route.continue();
  });

  await page.getByRole('tab', { name: /^Hoàn tiền/ }).click();
  await expect(page.getByRole('alert')).toContainText('Bạn không đủ quyền xem nội dung này');

  blocked = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(
    page
      .getByRole('table', { name: 'Khoản chờ hoàn' })
      .or(page.getByText('Không còn khoản chờ hoàn')),
  ).toBeVisible();
});

test('Vé bị báo buộc chọn bên nhận trước khi xác nhận, hủy không ghi và không giữ căn cứ cho bên khác', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await apiLogin(page, 'super-admin@demo.vbloom.example');
  const code = 'TTV-2612-TEST';
  const id = randomUUID();
  const writes: string[] = [];
  await page.route('**/api/admin/tour-bookings/reports*', (route) =>
    route.fulfill({
      json: {
        total: 1,
        items: [
          {
            id,
            code,
            status: 'paid',
            guests: 2,
            totalVnd: '120000',
            reportedAt: '2026-12-21T06:30:00.000Z',
            reportReason: 'Vườn chưa mở cửa.',
            reportResolution: null,
            reportResolvedAt: null,
            reportNote: null,
            canResolve: true,
            experienceTitle: 'Buổi sớm ở Tây Tựu',
            farmName: 'Vườn Cúc',
            buyerName: 'Minh Anh',
            visitDate: '2026-12-21',
            startTime: '08:00',
            endTime: '10:00',
          },
        ],
      },
    }),
  );
  await page.route(`**/api/admin/tour-bookings/${id}/resolve`, (route) => {
    writes.push(route.request().method());
    return route.abort();
  });
  await page.goto('/quan-tri/ve-tham-quan');
  const choices = page.getByRole('group', { name: 'Xử lý tiền vé' });
  await expect(choices.getByRole('radio')).toHaveCount(2);
  await expect(choices.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^(Hoàn tiền cho khách|Trả tiền cho vườn)$/ }),
  ).toHaveCount(0);
  await choices.getByRole('radio', { name: /Hoàn tiền cho khách Minh Anh/ }).check();
  await page.getByRole('button', { name: 'Hoàn tiền cho khách' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(code);
  await expect(dialog).toContainText(/Minh Anh nhận lại đủ 120.000/);
  await dialog.getByLabel('Căn cứ quyết định').fill('Chờ kiểm tra thêm');
  await dialog.getByRole('button', { name: 'Quay lại' }).click();
  await choices.getByRole('radio', { name: /Trả tiền cho vườn Vườn Cúc/ }).check();
  await expect(page.getByRole('button', { name: 'Hoàn tiền cho khách' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Trả tiền cho vườn' }).click();
  await expect(dialog).toContainText(/Vườn Cúc nhận tiền vé TTV-2612-TEST.*phí sàn.*120.000/);
  await expect(dialog.getByLabel('Căn cứ quyết định')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Trả tiền cho vườn' }).click();
  await expect(dialog.getByLabel('Căn cứ quyết định')).toBeFocused();
  await dialog.getByRole('button', { name: 'Quay lại' }).click();
  await expect(dialog).toBeHidden();
  expect(writes).toEqual([]);
});
