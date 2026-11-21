import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * QT-TK-08 (vòng 9, B5): quên mật khẩu qua email, chạy toàn bộ luồng qua Mailpit ở khổ 390 px. Mailpit là máy chủ
 * SMTP thật cục bộ (compose.yaml); API E2E gửi thư tới đó và test đọc liên kết từ API HTTP của Mailpit. Đặt
 * E2E_SHOTS=<thư mục> để lưu ảnh chụp từng màn hình.
 */
const mailpit = `http://127.0.0.1:${process.env.MAILPIT_HTTP_PORT || '8025'}`;
const unique = () => randomUUID().slice(0, 8);

async function shot(page: Page, name: string) {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({
    path: join(dir, `r9-${name}-${page.viewportSize()!.width}.png`),
    fullPage: true,
  });
}

/** Thư gần nhất gửi tới một địa chỉ; chờ tới khi Mailpit nhận (API gửi thư không chờ SMTP xong). */
async function mailTo(request: Page['request'], email: string, expected = 1) {
  let found: { ID: string }[] = [];
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
        );
        found = ((await response.json()) as { messages: { ID: string }[] }).messages ?? [];
        return found.length;
      },
      { timeout: 15_000 },
    )
    .toBe(expected);
  const message = await (await request.get(`${mailpit}/api/v1/message/${found[0]!.ID}`)).json();
  return message as {
    Subject: string;
    Text: string;
    To: { Address: string }[];
    From: { Address: string };
  };
}

test('quên mật khẩu qua Mailpit: gửi liên kết, đặt mật khẩu mới, mọi phiên đóng, liên kết dùng một lần', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const tag = unique();
  const email = `quen-${tag}@test.example`;
  const oldPassword = 'MatKhauCu123';
  const newPassword = 'MatKhauMoi456';
  // Tài khoản mới tạo riêng cho ca này, qua API đăng ký thật.
  const registered = await page.request.fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'X-vCraft-Request': '1' },
    data: { email, password: oldPassword, fullName: 'Khách quên mật khẩu', phone: '0987654321' },
  });
  expect(registered.status()).toBe(201);
  // Một phiên đăng nhập khác của cùng tài khoản: phải bị đóng sau khi đặt lại.
  const other = await browser.newPage();
  await other.goto('/dang-nhap');
  await other.getByLabel('Email', { exact: true }).fill(email);
  await other.getByLabel('Mật khẩu', { exact: true }).fill(oldPassword);
  await other.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(other).not.toHaveURL(/dang-nhap/);
  await page.context().clearCookies();

  // Lối vào từ trang đăng nhập.
  await page.goto('/dang-nhap');
  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click();
  await expect(page).toHaveURL(/\/quen-mat-khau$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Quên mật khẩu?' })).toBeVisible();
  await expect(page.getByText('Hệ thống chưa gửi được email')).toHaveCount(0);
  await shot(page, 'b5-forgot');

  // Email sai định dạng bị báo cạnh ô; email lạ nhận cùng thông báo như email thật nhưng không có thư.
  const field = page.getByLabel('Email', { exact: true });
  await field.fill('khong-phai-email');
  await page.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
  await expect(page.getByText('Nhập email hợp lệ.')).toBeVisible();
  const unknown = `khong-co-${tag}@test.example`;
  await field.fill(unknown);
  await page.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
  const generic = page.getByRole('status').filter({ hasText: 'Hãy kiểm tra hộp thư của bạn' });
  await expect(generic).toContainText('Nếu email này có tài khoản');
  const unknownText = await generic.innerText();
  await page.waitForTimeout(500);
  const none = await (
    await page.request.get(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${unknown}`)}`)
  ).json();
  expect(none.messages ?? []).toHaveLength(0);

  // Email thật: cùng thông báo, và có đúng một thư với liên kết trỏ về địa chỉ cấu hình của máy chủ.
  await page.goto('/quen-mat-khau');
  await page.getByLabel('Email', { exact: true }).fill(email.toUpperCase());
  await page.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
  const sent = page.getByRole('status').filter({ hasText: 'Hãy kiểm tra hộp thư của bạn' });
  await expect(sent).toBeVisible();
  expect(await sent.innerText()).toBe(unknownText);
  await shot(page, 'b5-sent');
  const message = await mailTo(page.request, email);
  expect(message.Subject).toMatch(/Đặt lại mật khẩu/);
  expect(message.To[0]!.Address).toBe(email);
  const link = message.Text.match(/http\S+/)![0];
  expect(link.startsWith('http://127.0.0.1:3100/dat-lai-mat-khau?token=')).toBe(true);

  // Mở liên kết: mã bị gỡ khỏi thanh địa chỉ; mật khẩu yếu và không khớp bị báo; đặt đúng thì thành công.
  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1, name: 'Đặt mật khẩu mới' })).toBeVisible();
  await expect(page).toHaveURL(/\/dat-lai-mat-khau$/);
  await shot(page, 'b5-reset');
  const first = page.getByLabel('Mật khẩu mới', { exact: true });
  const second = page.getByLabel('Nhập lại mật khẩu mới', { exact: true });
  await first.fill('ngan1');
  await second.fill('ngan1');
  await page.getByRole('button', { name: 'Đặt mật khẩu mới' }).click();
  await expect(page.getByText('Từ 8–128 ký tự, có chữ và số.').first()).toBeVisible();
  await first.fill(newPassword);
  await second.fill(newPassword + 'x');
  await page.getByRole('button', { name: 'Đặt mật khẩu mới' }).click();
  await expect(page.getByText('Hai mật khẩu chưa giống nhau.')).toBeVisible();
  await second.fill(newPassword);
  await page.getByRole('button', { name: 'Đặt mật khẩu mới' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã đặt lại mật khẩu' })).toBeVisible();
  await shot(page, 'b5-done');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);

  // Mọi phiên cũ đã đóng; mật khẩu cũ hết dùng; mật khẩu mới đăng nhập được.
  await other.goto('/yeu-cau-bao-gia');
  await expect(other).toHaveURL(/dang-nhap/);
  await page.getByRole('link', { name: 'Đăng nhập' }).last().click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(oldPassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText('Email hoặc mật khẩu không đúng.')).toBeVisible();
  await page.getByLabel('Mật khẩu', { exact: true }).fill(newPassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);

  // Liên kết đã dùng: không đặt lại lần hai; trang báo lỗi và mời xin liên kết mới.
  await page.context().clearCookies();
  await page.goto(link);
  await first.fill('LanHai12345');
  await second.fill('LanHai12345');
  await page.getByRole('button', { name: 'Đặt mật khẩu mới' }).click();
  await expect(page.getByRole('alert')).toContainText('không hợp lệ hoặc đã hết hạn');
  await expect(page.getByRole('link', { name: 'Yêu cầu liên kết mới' })).toBeVisible();
  await shot(page, 'b5-reused');
  // Trang đặt lại không có mã: cùng trạng thái lỗi.
  await page.goto('/dat-lai-mat-khau');
  await expect(page.getByRole('link', { name: 'Yêu cầu liên kết mới' })).toBeVisible();
  await other.close();
});

test('khi máy chủ chưa cấu hình gửi email, trang Quên mật khẩu chỉ hướng dẫn nhờ BQL cấp mật khẩu tạm', async ({
  page,
}) => {
  // Máy chủ E2E có SMTP; nhánh "chưa cấu hình" (production hiện nay) được kiểm bằng cách đổi phản hồi trạng thái.
  // Phía máy chủ của nhánh này (503, không ghi gì) được kiểm bằng kiểm thử tích hợp password-reset.test.mjs.
  await page.route('**/api/auth/password-reset/status', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ emailEnabled: false }),
    }),
  );
  await page.goto('/quen-mat-khau');
  await expect(page.getByText('Hệ thống chưa gửi được email đặt lại mật khẩu.')).toBeVisible();
  await expect(page.getByText('mật khẩu tạm thời')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi liên kết đặt lại' })).toHaveCount(0);
  await expect(page.getByLabel('Email', { exact: true })).toHaveCount(0);
  await shot(page, 'b5-fallback');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
});

test('trạng thái lỗi: không tải được trạng thái email thì có khung lỗi và nút Thử lại', async ({
  page,
}) => {
  await page.route('**/api/auth/password-reset/status', (route) => route.abort());
  await page.goto('/quen-mat-khau');
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await page.unroute('**/api/auth/password-reset/status');
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
});
