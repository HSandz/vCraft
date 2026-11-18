import { expect, test } from '@playwright/test';

test('ảnh duyệt nhận diện: toàn bộ trang công khai và xác thực ở kích thước hiện tại', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const products = await (await request.get('/api/products?artisan=vuon-cuc-ong-lam')).json();
  let product;
  for (const item of products.items) {
    const detail = await (await request.get(`/api/products/${item.slug}`)).json();
    if (detail.batches.some((b: { code: string }) => b.code.endsWith('-0001'))) {
      product = detail;
      break;
    }
  }
  expect(product, 'Cần sản phẩm có lô trọng tâm 0001 trong dữ liệu demo').toBeTruthy();
  const news = await (await request.get('/api/news')).json();
  const batch = product.batches.find((b: { code: string }) => b.code.endsWith('-0001'));
  const routes = [
    ['trang-chu', '/'],
    ['danh-muc', '/hoa?phan-loai=hoa-cuc'],
    ['san-pham', `/hoa/${product.slug}?lo=${batch.code}`],
    ['nha-vuon', '/nha-vuon'],
    ['chi-tiet-nha-vuon', `/nha-vuon/${product.artisan.slug}`],
    ['ban-do', `/ban-do?vuon=${product.artisan.slug}`],
    ['truy-xuat', `/lo/${batch.code}`],
    ['tra-cuu', '/tra-cuu'],
    ['tin-tuc', '/tin-tuc'],
    ['chi-tiet-tin', `/tin-tuc/${news.items[0].slug}`],
    ['dang-nhap', '/dang-nhap'],
    ['dang-ky-khach-mua', '/dang-ky'],
    ['dang-ky-nha-vuon', '/dang-ky/nha-vuon'],
    ['nguon-anh', '/nguon-anh'],
  ];
  const errors: string[] = [];
  const csp: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/TypeError|ReferenceError|React Router caught/.test(m.text())) errors.push(m.text());
    if (/Content Security Policy|violates.*directive/i.test(m.text())) csp.push(m.text());
  });
  const titles = new Set<string>();
  for (const [name, url] of routes) {
    await page.goto(url!);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page).toHaveTitle(/.+ · vBloom$/);
    const title = await page.title();
    expect(titles.has(title), name).toBe(false);
    titles.add(title);
    await expect(page.getByRole('status').filter({ hasText: /^Đang/ })).toHaveCount(0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      // Đi qua trang để ảnh loading=lazy thực sự tải trước khi chụp toàn trang.
      const height = document.documentElement.scrollHeight;
      for (let y = 0; y < height; y += innerHeight) {
        window.scrollTo(0, y);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      await Promise.all(
        Array.from(document.images)
          .filter(
            (img) => img.getClientRects().length && !img.src.includes('tile.openstreetmap.org'),
          )
          .map((img) => img.decode().catch(() => undefined)),
      );
      window.scrollTo(0, 0);
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${name} không tràn ngang`,
    ).toBe(true);
    expect(
      await page.evaluate(() =>
        document.fonts.check(
          '16px "Be Vietnam Pro"',
          'Thược dược Tây Tựu, lứa Tết Đinh Mùi, Nguyễn, ưỡ ặ ệ ỗ',
        ),
      ),
    ).toBe(true);
    expect(
      await page.evaluate(() =>
        document.fonts.check('36px "Fraunces"', 'Thược dược Tây Tựu, Nguyễn, ưỡ ặ ệ ỗ'),
      ),
    ).toBe(true);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Chưa tải được nội dung', exact: true }),
    ).toHaveCount(0);
    if (name === 'ban-do') await expect(page.locator('.leaflet-marker-icon')).not.toHaveCount(0);
    const path = testInfo.outputPath(`${name}-${page.viewportSize()!.width}.png`);
    await page.screenshot({ path, fullPage: true, animations: 'disabled' });
    await testInfo.attach(`${name}-${page.viewportSize()!.width}`, {
      path,
      contentType: 'image/png',
    });
  }
  expect(errors).toEqual([]);
  expect(csp).toEqual([]);
});
