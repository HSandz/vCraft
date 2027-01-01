import { markHistoricalOrder, test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { chooseMenuAction, confirmAction } from './confirm';

const demoPassword = 'Demo12345';
const buyerEmail = 'khachmua1@demo.vbloom.example';
const growerEmail = 'vuoncuclam@demo.vbloom.example';
const hanhEmail = 'hongbahanh@demo.vbloom.example';
const csrf = { 'X-vCraft-Request': '1' };

const vnDay = (offset = 0) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

async function login(page: Page, email: string, password = demoPassword) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

test('Trang chủ không gọi /api/trace/ hay /api/map/pins và menu di động đóng khi bấm thương hiệu', async ({
  page,
}) => {
  const unwanted: string[] = [];
  page.on('request', (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname.startsWith('/api/trace/') || pathname.startsWith('/api/map/pins')) {
      unwanted.push(pathname);
    }
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Sắc hoa tháng/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Theo một lứa hoa/ })).toBeVisible();
  expect(unwanted).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hoa');
  const toggle = page.getByRole('button', { name: /Menu/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const drawer = page.locator('#mobile-menu');
  await expect(drawer).toBeVisible();
  await drawer.locator('a[href="/"]').click();
  await expect(page).toHaveURL('/');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('Khách mua lưu nháp yêu cầu báo giá thiếu trường qua Lưu nháp', async ({ page }) => {
  const title = 'Nháp thiếu trường ' + randomUUID().slice(0, 8);
  await login(page, buyerEmail);
  await page.goto('/yeu-cau-bao-gia/tao');
  await page.getByLabel('Tiêu đề', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/yeu-cau-bao-gia\/[a-f0-9-]+/);
  await expect(page.getByLabel('Tiêu đề', { exact: true })).toHaveValue(title);
  const id = new URL(page.url()).pathname.split('/').at(-1);
  await page.request.delete(`/api/quotation-requests/${id}`, { headers: csrf });
});

test('Nhà vườn xóa sản phẩm nháp chưa dùng bằng nút Xóa sản phẩm', async ({ page }) => {
  await login(page, growerEmail);
  const categories = await (await page.request.get('/api/categories')).json();
  const created = await page.request.post('/api/my/products', {
    headers: csrf,
    data: {
      name: 'Cúc nháp xóa ' + randomUUID().slice(0, 8),
      categoryId: categories[0].id,
      form: 'cut',
      description: 'Sản phẩm nháp chưa có lô công khai dùng để kiểm tra nút xóa.',
      unit: 'canh',
      referencePrice: 2500,
    },
  });
  expect(created.ok()).toBe(true);
  const product = await created.json();

  await page.goto(`/quan-ly/san-pham?id=${product.id}`);
  await expect(page.getByRole('link', { name: 'Tạo lô hoa mới' })).toBeVisible();
  await expect(page.getByText('Mùa hoa thường có', { exact: true })).toBeVisible();
  const bundle = page.locator('input[name="bundleSize"]');
  await expect(bundle).toHaveCount(0);
  await page.locator('select[name="unit"]').selectOption('bo');
  await expect(bundle).toBeVisible();
  await expect(bundle).toHaveAttribute('required', '');
  await page.locator('select[name="unit"]').selectOption('canh');
  await expect(bundle).toHaveCount(0);
  await page.getByRole('link', { name: 'Tạo lô hoa mới' }).click();
  await expect(page.locator('select[name="productId"]')).toHaveValue(product.id);
  await expect(page.locator('select[name="expectedUnit"]')).toHaveValue(product.unit);
  await expect(page.getByLabel('Nhận đơn đến')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Tạo lô hoa mới' })).toBeVisible();
  await chooseMenuAction(page, 'Xóa sản phẩm');
  await confirmAction(page, 'Xóa sản phẩm');
  await expect(page).toHaveURL(/\/quan-ly\/san-pham$/);
  // Lời báo theo sang trang đích của lần chuyển.
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã thực hiện: xóa sản phẩm.' }),
  ).toBeVisible();
  const after = await page.request.get(`/api/my/products/${product.id}`);
  expect(after.status()).toBe(404);
});

test('Nhà vườn sửa ảnh công đoạn trên mốc nhật ký đang mở', async ({ page }) => {
  await login(page, growerEmail);
  const productsRes = await page.request.get('/api/my/products?status=visible');
  expect(productsRes.ok()).toBe(true);
  const product = (await productsRes.json()).items[0];
  expect(product).toBeTruthy();

  const batchRes = await page.request.post('/api/my/batches', {
    headers: csrf,
    data: {
      productId: product.id,
      name: 'Lô sửa ảnh mốc ' + randomUUID().slice(0, 8),
      startDate: vnDay(-2),
      story: 'Lô nháp dùng để kiểm tra thêm và xóa ảnh công đoạn ngay trong form sửa mốc.',
    },
  });
  expect(batchRes.ok()).toBe(true);
  const batch = await batchRes.json();

  try {
    const milestoneRes = await page.request.post(`/api/my/batches/${batch.id}/milestones`, {
      headers: csrf,
      multipart: {
        stage: 'Lên luống',
        doneOn: vnDay(-1),
        files: {
          name: 'm1.jpg',
          mimeType: 'image/jpeg',
          buffer: await readFile('apps/api/seed-assets/photos/f61103982.jpg'),
        },
      },
    });
    expect(milestoneRes.ok()).toBe(true);

    await page.goto(`/quan-ly/lo/${batch.id}`);
    await page.getByRole('button', { name: 'Thao tác với mốc Lên luống' }).click();
    await page.getByRole('button', { name: 'Sửa', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ảnh công đoạn' })).toBeVisible();
    await page
      .getByLabel('Ảnh công đoạn', { exact: true })
      .setInputFiles('apps/api/seed-assets/photos/f61104286.jpg');
    await page.getByRole('button', { name: 'Thêm ảnh', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Xóa ảnh 2', exact: true })).toBeVisible();
  } finally {
    await page.request.delete(`/api/my/batches/${batch.id}`, { headers: csrf });
  }
});

test('Nhà vườn giữ được liên kết trước khi đóng lô, bỏ ra thì không gắn lại được', async ({
  browser,
}) => {
  const buyer = await browser.newPage();
  const grower = await browser.newPage();
  const closedLotName = 'Lô đã đóng ' + randomUUID().slice(0, 8);
  try {
    await login(buyer, buyerEmail);
    await login(grower, hanhEmail);

    const hanh = await (await grower.request.get('/api/artisans/me')).json();
    const categories = await (await buyer.request.get('/api/categories')).json();
    const myProductsRes = await grower.request.get('/api/my/products?status=visible');
    expect(myProductsRes.ok()).toBe(true);
    const myProducts = await myProductsRes.json();
    const product = myProducts.items.find(
      (p: { category?: { slug: string } }) => p.category?.slug === 'hoa-hong',
    );
    expect(product).toBeTruthy();

    const batchRes = await grower.request.post('/api/my/batches', {
      headers: csrf,
      data: {
        productId: product.id,
        name: closedLotName,
        startDate: vnDay(-4),
        expectedQty: 150,
        expectedUnit: 'canh',
        story: 'Lô dùng cho một phần việc trước khi nhà vườn đóng sổ.',
      },
    });
    expect(batchRes.ok()).toBe(true);
    const batch = await batchRes.json();

    expect(
      (
        await grower.request.post(`/api/my/batches/${batch.id}/milestones`, {
          headers: csrf,
          multipart: {
            stage: 'Thu hoạch xong',
            doneOn: vnDay(-1),
            files: {
              name: 'th.jpg',
              mimeType: 'image/jpeg',
              buffer: await readFile('apps/api/seed-assets/photos/f61103982.jpg'),
            },
          },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (await grower.request.post(`/api/my/batches/${batch.id}/publish`, { headers: csrf })).ok(),
    ).toBe(true);
    const reqRes = await buyer.request.post('/api/quotation-requests', {
      headers: csrf,
      data: {
        categoryId: categories.find((c: { slug: string }) => c.slug === 'hoa-hong').id,
        title: 'Đơn kiểm tra gắn lô đã đóng ' + randomUUID().slice(0, 8),
        specification: 'Hồng cắt cành 150 cành kiểm tra liên kết lô đã đóng.',
        quantity: 150,
        unit: 'canh',
        neededOn: vnDay(7),
        receiveMethod: 'pickup',
        scope: 'targeted',
        targetArtisanSlug: hanh.slug,
        contactName: 'Khách kiểm tra',
        contactPhone: '0987654321',
        contactEmail: buyerEmail,
      },
    });
    expect(reqRes.ok()).toBe(true);
    const draft = await reqRes.json();
    expect(
      (
        await buyer.request.post(`/api/quotation-requests/${draft.id}/send`, { headers: csrf })
      ).ok(),
    ).toBe(true);

    const bidRes = await grower.request.put(`/api/my/invitations/${draft.id}/bid`, {
      headers: csrf,
      data: {
        unitPrice: 4000,
        quantity: 150,
        deliverableOn: vnDay(5),
        validUntil: vnDay(3),
      },
    });
    expect(bidRes.ok()).toBe(true);
    const bidData = await bidRes.json();

    const orderRes = await buyer.request.post(`/api/quotation-requests/${draft.id}/accept-bid`, {
      headers: { ...csrf, 'Idempotency-Key': randomUUID() },
      data: { bidId: bidData.myBid.id, bidVersion: bidData.myBid.version },
    });
    expect(orderRes.ok()).toBe(true);
    const order = await orderRes.json();
    await markHistoricalOrder(order.id);

    await grower.goto(`/quan-ly/phan-viec/${order.id}`);
    await grower.getByRole('button', { name: 'Bắt đầu phần việc' }).click();
    await grower.getByText('Liên kết lô hoa', { exact: true }).click();
    const choose = grower.getByRole('checkbox', { name: new RegExp(batch.code) });
    await choose.check();
    await expect(grower.getByLabel('Số lượng giữ từ lô')).toHaveValue('150');
    await expect(grower.getByText('Ghi nhận giao hàng', { exact: true })).toHaveCount(0);
    await grower.getByRole('button', { name: 'Bỏ thay đổi lô' }).click();
    await grower.getByText('Liên kết lô hoa', { exact: true }).click();
    await expect(choose).not.toBeChecked();
    await choose.check();
    const save = grower.getByRole('button', { name: 'Lưu liên kết lô' });
    await save.click();
    await expect(
      grower.getByRole('status').filter({ hasText: 'Đã lưu liên kết lô' }),
    ).toBeVisible();
    expect(
      (await grower.request.post(`/api/my/batches/${batch.id}/close`, { headers: csrf })).ok(),
    ).toBe(true);
    await grower.reload();
    await grower.getByText('Liên kết lô hoa', { exact: true }).click();
    const kept = grower
      .locator('p')
      .filter({ hasText: closedLotName })
      .filter({ hasText: 'Ngừng nhận đơn mới' });
    await expect(kept).toContainText('Đã giữ 150');
    await expect(choose).toHaveCount(0);
    await kept.getByRole('button', { name: 'Bỏ liên kết' }).click();
    await save.click();
    await expect(
      grower.getByRole('status').filter({ hasText: 'Đã lưu liên kết lô' }),
    ).toBeVisible();
    const current = await (await grower.request.get(`/api/orders/${order.id}`)).json();
    const [allocation] = current.allocations;
    expect(allocation.batches).toEqual([]);
    const retry = await grower.request.put(`/api/allocations/${allocation.id}/batches`, {
      headers: csrf,
      data: { items: [{ batchId: batch.id, allocatedQty: 150 }] },
    });
    expect(retry.status()).toBe(409);
    expect((await retry.json()).code).toBe('BATCH_NOT_FOR_SALE');
  } finally {
    await Promise.all([buyer.close(), grower.close()]);
  }
});
