import { randomBytes } from 'node:crypto';
import { expect, test as base, type Page } from '@playwright/test';

const DEMO_PASSWORD = 'Demo12345';

const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use) => {
    const [a, b, c] = randomBytes(3);
    await use({ ...extraHTTPHeaders, 'X-Forwarded-For': `10.${a}.${b}.${c}` });
  },
});

async function login(page: Page, email: string) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/dang-nhap/);
}

test('nhà vườn giữ phản hồi khi phiên xác thực hoàn tiền lẻ hết hạn', async ({ page }) => {
  await login(page, 'vuoncuclam@demo.vbloom.example');
  const list = await page.request.get('/api/retail-disputes?as=farm');
  expect(list.ok()).toBeTruthy();
  const { items }: { items: { id: string; status: string; code: string }[] } = await list.json();
  const claim = items.find((row) => row.status === 'awaiting_vendor_response');
  if (!claim) throw new Error('Thiếu khiếu nại bán lẻ chờ chủ vườn trong dữ liệu kiểm thử.');

  // Dùng hồ sơ thật của seed, chỉ mô phỏng vòng đời phiên và chặn thao tác ghi tiền.
  let verified = false;
  const writes: unknown[] = [];
  await page.route('**/api/auth/2fa', (route) =>
    route.fulfill({ json: { enabled: true, required: false, verified } }),
  );
  await page.route('**/api/auth/2fa/verify', (route) => {
    verified = true;
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/retail-disputes/*/respond', (route) => {
    writes.push(route.request().postDataJSON());
    verified = false;
    return route.fulfill({
      status: 403,
      json: { code: 'TWO_FACTOR_REQUIRED', message: 'Phiên đã hết hạn.' },
    });
  });
  await page.goto('/quan-ly/khieu-nai/ban-le/' + claim.id);
  const status = page.getByRole('region', { name: 'Trạng thái và bước tiếp theo' });
  await expect(status.getByText(/Hạn phản hồi/)).toBeVisible();
  const facts = status.getByRole('button', { name: /^Thông tin đơn BL-/ });
  const fullCode = status.getByRole('button', { name: 'Sao chép mã đơn ' + claim.code });
  const narrow = page.viewportSize()!.width < 960;
  if (narrow) {
    await expect(fullCode).toBeHidden();
    await facts.press('Enter');
    await expect(facts).toHaveAttribute('aria-expanded', 'true');
  } else {
    await expect(facts).toBeHidden();
  }
  await expect(fullCode).toBeVisible();
  if (narrow) {
    await facts.press('Space');
    await expect(fullCode).toBeHidden();
  }
  await status.getByRole('link', { name: 'Phản hồi khiếu nại' }).click();
  const submit = page.getByRole('button', { name: 'Gửi phản hồi', exact: true });
  const verify = page.getByRole('button', { name: 'Xác thực phiên', exact: true });
  const response = page.getByLabel('Nội dung phản hồi');
  const draft = 'Đã đối chiếu số lượng và ảnh khách gửi.';
  await expect(verify).toBeVisible();
  await expect(submit).toHaveCount(0);
  await response.fill(draft);
  await page.getByLabel('Cách phản hồi').selectOption('contest');
  await expect(submit).toBeVisible();
  await expect(verify).toHaveCount(0);
  await page.getByLabel('Cách phản hồi').selectOption('accept');
  for (const attempt of [0, 1]) {
    await page.getByLabel('Mã 6 số từ ứng dụng xác thực').fill('123456');
    await verify.click();
    await expect(submit).toBeVisible();
    await expect(response).toHaveValue(draft);
    expect(writes).toHaveLength(attempt);
    if (attempt === 0) {
      await submit.click();
      await expect(page.getByText(/Phiên xác thực đã hết hạn/)).toBeVisible();
      await expect(submit).toHaveCount(0);
      await expect(verify).toBeVisible();
    }
  }
  expect(writes).toEqual([expect.objectContaining({ action: 'accept', response: draft })]);
});

test('khi GET /api/auth/2fa lỗi: hiện trạng thái lỗi và nút Kiểm tra lại 2FA, thử lại khôi phục nút thao tác', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await login(page, 'finance-admin@demo.vbloom.example');

  let failFactor = true;
  let factorRequests = 0;
  await page.route('**/api/auth/2fa', async (route) => {
    if (
      route.request().method() !== 'GET' ||
      new URL(route.request().url()).pathname !== '/api/auth/2fa'
    ) {
      await route.continue();
      return;
    }
    factorRequests += 1;
    if (failFactor) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'INTERNAL_ERROR',
          message: 'Tạm thời không kiểm tra được trạng thái xác thực hai bước.',
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ enabled: true, required: true, verified: true }),
    });
  });

  await page.goto('/quan-tri/tai-chinh');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tài chính', exact: true }),
  ).toBeVisible();

  const bannerAlert = page
    .getByRole('alert')
    .filter({ hasText: 'Không kiểm tra được trạng thái xác thực hai bước' })
    .first();
  await expect(
    bannerAlert.getByText('Không kiểm tra được trạng thái xác thực hai bước', { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    bannerAlert.getByText('Tạm thời không kiểm tra được trạng thái xác thực hai bước.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    bannerAlert.getByRole('button', { name: 'Kiểm tra lại 2FA', exact: true }),
  ).toBeVisible();

  let checkedErrorQueues = 0;
  let hasReceipt = false;
  let hasWaitingPayout = false;
  let hasRetryableRefund = false;

  // Biên lai: chờ bảng tải xong, kiểm tra ngăn biên lai hiện lỗi và nút thử lại, không lộ lệnh duyệt.
  const receiptTable = page.getByRole('table', { name: 'Biên lai chờ đối soát' });
  await expect(
    receiptTable.or(page.getByText('Chưa có biên lai chờ đối soát', { exact: true })),
  ).toBeVisible();
  if (await receiptTable.isVisible()) {
    hasReceipt = true;
    checkedErrorQueues += 1;
    await receiptTable
      .getByRole('button', { name: /^Xem biên lai/ })
      .first()
      .click();
    const receiptDialog = page.getByRole('dialog', { name: /^Biên lai / });
    await expect(receiptDialog).toBeVisible();
    await expect(
      receiptDialog.getByText('Không kiểm tra được trạng thái xác thực hai bước', { exact: true }),
    ).toBeVisible();
    await expect(
      receiptDialog.getByText('Tạm thời không kiểm tra được trạng thái xác thực hai bước.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      receiptDialog.getByRole('button', { name: 'Kiểm tra lại 2FA', exact: true }),
    ).toBeVisible();
    await expect(
      receiptDialog.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }),
    ).toHaveCount(0);
    await expect(
      receiptDialog.getByRole('button', { name: 'Từ chối biên lai', exact: true }),
    ).toHaveCount(0);
    await receiptDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(receiptDialog).toHaveCount(0);
  }

  // Rút tiền: chờ bảng tải xong, kiểm tra dòng chờ duyệt hiện trạng thái lỗi và nút Kiểm tra lại 2FA.
  await page.getByRole('tab', { name: /^Rút tiền chờ duyệt/ }).click();
  await expect(page).toHaveURL(/muc=rut-tien/);
  const payoutTable = page.getByRole('table', { name: 'Yêu cầu rút tiền' });
  await expect(
    payoutTable.or(page.getByText('Chưa có yêu cầu rút tiền', { exact: true })),
  ).toBeVisible();
  if (await payoutTable.isVisible()) {
    const waitingRows = payoutTable.getByRole('row').filter({ hasText: /Chờ duyệt|Đã duyệt/ });
    if ((await waitingRows.count()) > 0) {
      hasWaitingPayout = true;
      checkedErrorQueues += 1;
      await expect(
        payoutTable.getByText('Không kiểm tra được trạng thái 2FA.', { exact: true }).first(),
      ).toBeVisible();
      await expect(
        payoutTable.getByRole('button', { name: 'Kiểm tra lại 2FA', exact: true }).first(),
      ).toBeVisible();
      await expect(
        payoutTable.getByRole('button', { name: 'Duyệt rút tiền', exact: true }),
      ).toHaveCount(0);
      await expect(
        payoutTable.getByRole('button', { name: 'Ghi nhận đã chuyển tiền', exact: true }),
      ).toHaveCount(0);
    }
  }

  // Hoàn tiền: chờ bảng tải xong, kiểm tra dòng đủ kênh hoàn hiện trạng thái lỗi và nút Kiểm tra lại 2FA.
  await page.getByRole('tab', { name: /^Hoàn tiền/ }).click();
  await expect(page).toHaveURL(/muc=hoan-tien/);
  const refundTable = page.getByRole('table', { name: 'Khoản chờ hoàn' });
  await expect(
    refundTable.or(page.getByText('Không còn khoản chờ hoàn', { exact: true })),
  ).toBeVisible();
  if (await refundTable.isVisible()) {
    const retryInRefunds = refundTable.getByRole('button', {
      name: 'Kiểm tra lại 2FA',
      exact: true,
    });
    if ((await retryInRefunds.count()) > 0) {
      hasRetryableRefund = true;
      checkedErrorQueues += 1;
      await expect(
        refundTable
          .getByText('Không kiểm tra được trạng thái 2FA. Hãy kiểm tra lại để tiếp tục.', {
            exact: true,
          })
          .first(),
      ).toBeVisible();
      await expect(retryInRefunds.first()).toBeVisible();
      await expect(
        refundTable.getByRole('button', { name: 'Ghi nhận đã hoàn', exact: true }),
      ).toHaveCount(0);
    }
  }

  expect(
    checkedErrorQueues,
    'Dữ liệu demo cần có ít nhất một hàng chờ tài chính để kiểm chứng trạng thái lỗi 2FA',
  ).toBeGreaterThan(0);

  // Chờ các lượt tự thử lại nền của React Query kết thúc hẳn trước khi mở lại API rồi bấm thử lại thủ công.
  const bannerRetry = bannerAlert.getByRole('button', { name: 'Kiểm tra lại 2FA', exact: true });
  await expect(bannerRetry).not.toHaveAttribute('aria-busy', 'true', { timeout: 15_000 });

  // Bấm Kiểm tra lại 2FA sau khi API ổn định: banner lỗi biến mất, mở lại nút thao tác.
  const requestsBeforeRetry = factorRequests;
  failFactor = false;
  await bannerRetry.click();
  await expect(
    page.getByText('Phiên này đã được xác thực hai bước.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Không kiểm tra được trạng thái xác thực hai bước', { exact: true }),
  ).toHaveCount(0);
  expect(factorRequests).toBeGreaterThan(requestsBeforeRetry);

  if (hasRetryableRefund) {
    await expect(
      refundTable.getByRole('button', { name: 'Ghi nhận đã hoàn', exact: true }).first(),
    ).toBeVisible();
  } else if (hasWaitingPayout) {
    await page.getByRole('tab', { name: /^Rút tiền chờ duyệt/ }).click();
    await expect(
      payoutTable
        .getByRole('button', { name: 'Duyệt rút tiền', exact: true })
        .or(payoutTable.getByRole('button', { name: 'Ghi nhận đã chuyển tiền', exact: true }))
        .first(),
    ).toBeVisible();
  } else if (hasReceipt) {
    await page.getByRole('tab', { name: /^Biên lai chờ đối soát/ }).click();
    await receiptTable
      .getByRole('button', { name: /^Xem biên lai/ })
      .first()
      .click();
    const receiptDialog = page.getByRole('dialog', { name: /^Biên lai / });
    await expect(
      receiptDialog.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }),
    ).toBeVisible();
  }
});

test('khi phiên 2FA hết hạn 10 phút (403 TWO_FACTOR_REQUIRED): thu hồi xác nhận, làm mới 2FA, xác minh lại đúng khoản và không tự gửi lại', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await login(page, 'finance-admin@demo.vbloom.example');

  let factorVerified = true;
  let factorFetches = 0;
  let receiptWrites = 0;
  let payoutWrites = 0;
  let refundWrites = 0;

  await page.route('**/api/auth/2fa', async (route) => {
    if (
      route.request().method() !== 'GET' ||
      new URL(route.request().url()).pathname !== '/api/auth/2fa'
    ) {
      await route.continue();
      return;
    }
    factorFetches += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ enabled: true, required: true, verified: factorVerified }),
    });
  });

  await page.route('**/api/auth/2fa/verify', async (route) => {
    factorVerified = true;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ enabled: true, required: true, verified: true }),
    });
  });

  const expiredResponse = {
    status: 403,
    contentType: 'application/json',
    body: JSON.stringify({
      code: 'TWO_FACTOR_REQUIRED',
      message: 'Hãy xác thực hai bước trong mục Tài khoản để tiếp tục.',
    }),
  };

  await page.route('**/api/admin/payments/*/verify', async (route) => {
    receiptWrites += 1;
    factorVerified = false;
    await route.fulfill(expiredResponse);
  });

  await page.route('**/api/admin/payouts/*/transition', async (route) => {
    payoutWrites += 1;
    factorVerified = false;
    await route.fulfill(expiredResponse);
  });

  await page.route('**/api/admin/refunds/*/complete', async (route) => {
    refundWrites += 1;
    factorVerified = false;
    await route.fulfill(expiredResponse);
  });

  await page.goto('/quan-tri/tai-chinh');
  await expect(
    page.getByText('Phiên này đã được xác thực hai bước.', { exact: true }),
  ).toBeVisible();

  let recoveredQueues = 0;

  // 1. Biên lai: chờ bảng tải xong, kiểm tra thu hồi hộp xác nhận, giữ đúng biên lai, không tự gửi lại.
  const receiptTable = page.getByRole('table', { name: 'Biên lai chờ đối soát' });
  await expect(
    receiptTable.or(page.getByText('Chưa có biên lai chờ đối soát', { exact: true })),
  ).toBeVisible();
  if (await receiptTable.isVisible()) {
    recoveredQueues += 1;
    await receiptTable
      .getByRole('button', { name: /^Xem biên lai/ })
      .first()
      .click();
    const receiptDialog = page.getByRole('dialog', { name: /^Biên lai / });
    await expect(receiptDialog).toBeVisible();
    const receiptHeading = await receiptDialog.getByRole('heading', { level: 2 }).textContent();

    await receiptDialog.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();
    const confirmDialog = page.getByRole('dialog', { name: 'Xác nhận đã nhận tiền?' });
    await expect(confirmDialog).toBeVisible();

    const fetchesBefore = factorFetches;
    await confirmDialog.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();

    await expect(confirmDialog).toHaveCount(0);
    await expect(receiptDialog).toBeVisible();
    await expect(receiptDialog.getByRole('heading', { level: 2 })).toHaveText(receiptHeading!);
    await expect(
      receiptDialog.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }),
    ).toHaveCount(0);
    await expect(
      receiptDialog.getByText(/Phiên xác thực hai bước \(10 phút\) đã hết hạn/),
    ).toBeVisible();
    await expect.poll(() => factorFetches).toBeGreaterThan(fetchesBefore);

    await receiptDialog.getByLabel('Mã 6 số từ ứng dụng xác thực', { exact: true }).fill('123456');
    await receiptDialog.getByRole('button', { name: 'Xác thực phiên', exact: true }).click();
    await expect(
      receiptDialog.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }),
    ).toBeVisible();
    await expect(
      receiptDialog.getByRole('button', { name: 'Từ chối biên lai', exact: true }),
    ).toBeVisible();
    expect(receiptWrites).toBe(1);

    await receiptDialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(receiptDialog).toHaveCount(0);
  }

  // 2. Rút tiền: chờ bảng tải xong, kiểm tra thu hồi hộp xác nhận, mở đúng khoản rút, không tự gửi lại.
  await page.getByRole('tab', { name: /^Rút tiền chờ duyệt/ }).click();
  await expect(page).toHaveURL(/muc=rut-tien/);
  const payoutTable = page.getByRole('table', { name: 'Yêu cầu rút tiền' });
  await expect(
    payoutTable.or(page.getByText('Chưa có yêu cầu rút tiền', { exact: true })),
  ).toBeVisible();
  if (await payoutTable.isVisible()) {
    const approveBtn = payoutTable.getByRole('button', { name: 'Duyệt rút tiền', exact: true });
    const payBtn = payoutTable.getByRole('button', {
      name: 'Ghi nhận đã chuyển tiền',
      exact: true,
    });
    const isApprove = (await approveBtn.count()) > 0;
    const isPay = !isApprove && (await payBtn.count()) > 0;
    if (isApprove || isPay) {
      recoveredQueues += 1;
      const actionLabel = isApprove ? 'Duyệt rút tiền' : 'Ghi nhận đã chuyển tiền';
      await (isApprove ? approveBtn : payBtn).first().click();
      const confirmDialog = page.getByRole('dialog', { name: `${actionLabel}?` });
      await expect(confirmDialog).toBeVisible();
      if (isPay) {
        await confirmDialog
          .getByLabel('Mã giao dịch ngân hàng', { exact: true })
          .fill('E2E-EXPIRED-PAYOUT');
      }

      const fetchesBefore = factorFetches;
      await confirmDialog.getByRole('button', { name: actionLabel, exact: true }).click();

      await expect(confirmDialog).toHaveCount(0);
      const stepUpDialog = page.getByRole('dialog', { name: /^Xác thực hai bước cho yêu cầu rút/ });
      await expect(stepUpDialog).toBeVisible();
      await expect(
        stepUpDialog.getByText(/Phiên xác thực hai bước \(10 phút\) đã hết hạn/),
      ).toBeVisible();
      await expect.poll(() => factorFetches).toBeGreaterThan(fetchesBefore);

      await stepUpDialog.getByLabel('Mã 6 số từ ứng dụng xác thực', { exact: true }).fill('123456');
      await stepUpDialog.getByRole('button', { name: 'Xác thực phiên', exact: true }).click();
      await expect(stepUpDialog).toHaveCount(0);
      await expect(
        payoutTable.getByRole('button', { name: actionLabel, exact: true }).first(),
      ).toBeVisible();
      expect(payoutWrites).toBe(1);
    }
  }

  // 3. Hoàn tiền: chờ bảng tải xong, kiểm tra thu hồi hộp xác nhận, mở đúng khoản hoàn, không tự gửi lại.
  await page.getByRole('tab', { name: /^Hoàn tiền/ }).click();
  await expect(page).toHaveURL(/muc=hoan-tien/);
  const refundTable = page.getByRole('table', { name: 'Khoản chờ hoàn' });
  await expect(
    refundTable.or(page.getByText('Không còn khoản chờ hoàn', { exact: true })),
  ).toBeVisible();
  if (await refundTable.isVisible()) {
    const completeRefund = refundTable.getByRole('button', {
      name: 'Ghi nhận đã hoàn',
      exact: true,
    });
    if ((await completeRefund.count()) > 0) {
      recoveredQueues += 1;
      await completeRefund.first().click();
      const confirmDialog = page.getByRole('dialog', { name: 'Ghi nhận đã hoàn?' });
      await expect(confirmDialog).toBeVisible();
      await confirmDialog.getByLabel('Mã giao dịch hoàn', { exact: true }).fill('E2E-EXPIRED-2FA');

      const fetchesBefore = factorFetches;
      await confirmDialog.getByRole('button', { name: 'Ghi nhận đã hoàn', exact: true }).click();

      await expect(confirmDialog).toHaveCount(0);
      const stepUpDialog = page.getByRole('dialog', { name: /^Xác thực hai bước cho khoản hoàn/ });
      await expect(stepUpDialog).toBeVisible();
      await expect(
        stepUpDialog.getByText(/Phiên xác thực hai bước \(10 phút\) đã hết hạn/),
      ).toBeVisible();
      await expect.poll(() => factorFetches).toBeGreaterThan(fetchesBefore);

      await stepUpDialog.getByLabel('Mã 6 số từ ứng dụng xác thực', { exact: true }).fill('123456');
      await stepUpDialog.getByRole('button', { name: 'Xác thực phiên', exact: true }).click();
      await expect(stepUpDialog).toHaveCount(0);
      await expect(
        refundTable.getByRole('button', { name: 'Ghi nhận đã hoàn', exact: true }).first(),
      ).toBeVisible();
      expect(refundWrites).toBe(1);
    }
  }

  expect(
    recoveredQueues,
    'Dữ liệu demo cần có ít nhất một hàng chờ tài chính để kiểm chứng phục hồi 2FA khi hết hạn',
  ).toBeGreaterThan(0);
  expect(receiptWrites + payoutWrites + refundWrites).toBe(recoveredQueues);
});
