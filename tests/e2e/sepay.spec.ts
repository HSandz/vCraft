import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { registerMember } from './accounts';
import { test } from './fixtures';
import { verifyBuyer } from './verification';

// Thanh toán chuyển khoản SePay trên API và trình duyệt thật: người mua đặt hàng bán lẻ, thấy hướng dẫn chuyển khoản,
// rồi "ngân hàng" báo tiền về bằng webhook thật tới /api/payments/ipn/sepay (khóa API cấu hình ở playwright.config.ts).
// Chỉ ảnh QR của qr.sepay.vn bị thay bằng ảnh PNG nội bộ để kiểm thử không phụ thuộc mạng ngoài.
const apiKey = process.env.E2E_SEPAY_WEBHOOK_KEY!;
const accountNumber = '0123456789';
const garden = 'hong-tay-tuu-ba-hanh';
const csrf = { 'X-vCraft-Request': '1' };
const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
let sequence = Math.floor(Math.random() * 1_000_000) + 5_000_000;

async function call<T>(api: APIRequestContext, path: string, method: string, data?: object) {
  const response = await api.fetch(path, {
    method,
    data,
    headers: { ...csrf, 'Idempotency-Key': randomUUID() },
  });
  expect(response.ok(), `${path} · ${response.status()} · ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

/** Giao dịch như SePay gửi: nhiều trường thừa, số tiền là số nguyên, nội dung chứa mã thanh toán. */
const bankTransfer = (code: string, amount: number) => ({
  id: ++sequence,
  gateway: 'VPBank',
  transactionDate: '2026-12-19 09:30:00',
  accountNumber,
  subAccount: null,
  code,
  content: `${code} thanh toan hoa`,
  transferType: 'in',
  description: 'BankAPINotify',
  transferAmount: amount,
  referenceCode: `FT${sequence}`,
  accumulated: 0,
});

test('SePay: hướng dẫn chuyển khoản, webhook sai số tiền không ghi đã trả, đúng số tiền thì trang tự cập nhật', async ({
  page,
  request,
}) => {
  test.slow();
  const email = `sepay-${randomUUID().slice(0, 8)}@test.example`;
  // Ảnh QR là tài nguyên ngoài: ghi lại địa chỉ yêu cầu rồi trả ảnh 1×1 để vẫn kiểm được `src`.
  const qrRequests: string[] = [];
  await page.route('https://qr.sepay.vn/**', (route) => {
    qrRequests.push(route.request().url());
    return route.fulfill({ contentType: 'image/png', body: pixel });
  });

  // Thành viên mới có email đã xác minh, một địa chỉ giao hàng và một sản phẩm bán lẻ trong giỏ.
  await registerMember(page.request, {
    email,
    password: 'Matkhau123',
    fullName: 'Người mua SePay',
  });
  await verifyBuyer(page.request, email);
  await call(page.request, '/api/auth/addresses', 'POST', {
    label: 'Cửa hàng',
    recipientName: 'Trần Lan Anh',
    recipientPhone: '0988888888',
    address: '12 đường Tây Tựu',
    ward: 'Tây Tựu',
    district: 'Bắc Từ Liêm',
    isDefault: true,
  });
  const list = await call<{ items: { slug: string }[] }>(
    request,
    `/api/products?artisan=${garden}&channel=retail`,
    'GET',
  );
  let variantId = '';
  for (const { slug } of list.items) {
    const detail = await call<{ variants?: { id: string; isActive: boolean; stockQty: number }[] }>(
      request,
      `/api/products/${slug}`,
      'GET',
    );
    variantId = detail.variants?.find((v) => v.isActive && v.stockQty > 3)?.id ?? '';
    if (variantId) break;
  }
  expect(variantId).not.toBe('');
  await call(page.request, '/api/cart/items', 'PUT', { variantId, quantity: 1 });

  await page.goto('/thanh-toan');
  // SePay đã cấu hình nên là phương thức mặc định.
  await expect(page.getByRole('radio', { name: /SePay/ })).toBeChecked();
  await page.getByRole('button', { name: /^Đặt mua ·/ }).click();

  const panel = page.locator('section', { has: page.locator('#placed') });
  await expect(panel.getByText('VPBank', { exact: true })).toBeVisible();
  await expect(panel.getByText(accountNumber, { exact: true })).toBeVisible();
  await expect(panel.getByText('CONG TY E2E VBLOOM')).toBeVisible();
  const field = (label: string) =>
    panel.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');
  const code = (await field('Nội dung chuyển khoản').textContent())!.trim();
  expect(code).toMatch(/^VBL[A-Z0-9]{10}$/);
  const amount = Number((await field('Số tiền').textContent())!.replace(/\D/g, ''));
  expect(amount).toBeGreaterThan(0);
  const qr = panel.getByRole('img', { name: /Mã QR chuyển khoản/ });
  await expect(qr).toBeVisible();
  const source = new URL((await qr.getAttribute('src'))!);
  expect(source.origin + source.pathname).toBe('https://qr.sepay.vn/img');
  expect(Object.fromEntries(source.searchParams)).toEqual({
    acc: accountNumber,
    bank: 'VPBank',
    amount: String(amount),
    des: code,
  });
  await expect.poll(() => qrRequests.length).toBeGreaterThan(0);
  // Nút chép nội dung và không tràn ngang ở cả hai khổ màn hình.
  await expect(panel.getByRole('button', { name: 'Sao chép nội dung chuyển khoản' })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  const hook = (body: object, key = apiKey) =>
    page.request.post('/api/payments/ipn/sepay', {
      headers: { Authorization: `Apikey ${key}` },
      data: body,
    });
  // Sai khóa: từ chối, trang không đổi.
  expect((await hook(bankTransfer(code, amount), 'khoa-sai-khoa-sai-khoa')).status()).toBe(401);
  // Sai số tiền: ghi nhận chờ đối soát, không đánh dấu đã trả; người mua thấy thông báo ngay trên trang.
  const short = await hook(bankTransfer(code, amount - 1));
  expect(short.status()).toBe(200);
  expect(await short.json()).toMatchObject({ success: true, reviewPending: true });
  await expect(panel.getByText(/số tiền không khớp/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Đã nhận thanh toán', { exact: true })).toHaveCount(0);
  await expect(qr).toBeVisible();

  // Đúng số tiền: trang tự chuyển sang đã nhận thanh toán nhờ thăm dò trạng thái, không tải lại.
  await page.evaluate(() => {
    (window as unknown as { __stillSamePage: boolean }).__stillSamePage = true;
  });
  const exact = bankTransfer(code, amount);
  const paid = await hook(exact);
  expect(await paid.json()).toMatchObject({ success: true, duplicate: false });
  await expect(page.getByText('Đã nhận thanh toán', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  expect(
    await page.evaluate(() => (window as unknown as { __stillSamePage?: boolean }).__stillSamePage),
  ).toBe(true);
  await expect(qr).toHaveCount(0);
  // Gửi lại cùng giao dịch: idempotent, không tạo thêm khoản thanh toán.
  expect(await (await hook(exact)).json()).toMatchObject({ success: true, duplicate: true });

  const orders = await call<{ items: { id: string; status: string }[] }>(
    page.request,
    '/api/retail-orders',
    'GET',
  );
  expect(orders.items.map((item) => item.status)).toEqual(['confirmed']);
  await page.goto(`/don-mua/${orders.items[0]!.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('SePay: webhook không gắn được với giao dịch nào được bỏ qua và không làm hỏng đơn khác', async ({
  request,
}) => {
  const unknown = await request.post('/api/payments/ipn/sepay', {
    headers: { Authorization: `Apikey ${apiKey}` },
    data: bankTransfer('VBLZZZZZZZZZZ', 5000),
  });
  expect(unknown.status()).toBe(200);
  expect(await unknown.json()).toEqual({ success: true, ignored: 'unknown_payment_code' });
  const missing = await request.post('/api/payments/ipn/sepay', { data: bankTransfer('X', 1) });
  expect(missing.status()).toBe(401);
});
