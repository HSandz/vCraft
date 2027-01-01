import { test } from './fixtures';
import { expect } from '@playwright/test';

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
    ['lang-hoa', '/lang-hoa'],
    ['trai-nghiem', '/trai-nghiem'],
    ['truy-xuat', `/lo/${batch.code}`],
    ['tra-cuu', '/tra-cuu'],
    ['tin-tuc', '/tin-tuc'],
    ['chi-tiet-tin', `/tin-tuc/${news.items[0].slug}`],
    ['dang-nhap', '/dang-nhap'],
    ['dang-ky-khach-mua', '/dang-ky'],
    ['nguon-anh', '/nguon-anh'],
    ['lo-khong-ton-tai', '/lo/TT-0000-9999'],
    ['khong-tim-thay', '/khong-ton-tai'],
  ];
  const errors: string[] = [];
  const csp: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/TypeError|ReferenceError|React Router caught/.test(m.text())) errors.push(m.text());
    if (/Content Security Policy|violates.*directive/i.test(m.text())) csp.push(m.text());
  });
  const titles = new Set<string>();
  const blurry: { page: string; source: string; scale: number }[] = [];
  const largeDownloads: string[] = [];
  const listNames = new Set([
    'trang-chu',
    'danh-muc',
    'nha-vuon',
    'tin-tuc',
    'ban-do',
    'lang-hoa',
    'trai-nghiem',
  ]);
  let screen = '';
  page.on('request', (request) => {
    if (
      (listNames.has(screen) || (screen === 'truy-xuat' && page.viewportSize()!.width < 768)) &&
      /\/api\/media\/[^/]+\/large$/.test(request.url())
    )
      largeDownloads.push(request.url());
  });
  for (const [name, url] of routes) {
    screen = name!;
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
          .map((img) => {
            // Ảnh tải lười nằm ngoài mép băng ngang không bao giờ tự tải: ép tải để vẫn kiểm.
            img.loading = 'eager';
            return img.decode().catch(() => undefined);
          }),
      );
      window.scrollTo(0, 0);
    });
    if (testInfo.project.name.startsWith('review-')) {
      const images = await page.evaluate(async () => {
        const rendered = Array.from(document.images).filter(
          (img) => img.getClientRects().length && !img.closest('.leaflet-container'),
        );
        const decoded = new Map<string, Promise<HTMLImageElement>>();
        return Promise.all(
          rendered.map(async (img) => {
            // naturalWidth trên ảnh srcset đã hiệu chỉnh theo mật độ. Đọc tệp đã chọn
            // bằng img độc lập để so sánh số pixel thật.
            const source = img.currentSrc;
            if (!source) return { source: img.src, scale: Infinity };
            let file = decoded.get(source);
            if (!file) {
              const original = new Image();
              original.src = source;
              file = original.decode().then(() => original);
              decoded.set(source, file);
            }
            const original = await file;
            const bounds = img.getBoundingClientRect();
            const scale = Math.max(
              (bounds.width * devicePixelRatio) / original.naturalWidth,
              (bounds.height * devicePixelRatio) / original.naturalHeight,
            );
            return {
              source,
              scale: scale > (getComputedStyle(img).objectFit === 'cover' ? 1.15 : 1) ? scale : 0,
            };
          }),
        );
      });
      blurry.push(...images.filter((img) => img.scale > 0).map((img) => ({ ...img, page: name! })));
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${name} không tràn ngang`,
    ).toBe(true);
    expect(
      await page.evaluate(() =>
        document.fonts.check(
          '16px "Momo Trust Sans"',
          'Thược dược Tây Tựu, lứa Tết Đinh Mùi, Nguyễn, ưỡ ặ ệ ỗ',
        ),
      ),
    ).toBe(true);
    expect(
      await page.evaluate(() =>
        document.fonts.check('600 36px "Phudu"', 'Thược dược Tây Tựu, Nguyễn, ưỡ ặ ệ ỗ'),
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
  expect(largeDownloads).toEqual([]);
  expect(blurry).toEqual([]);
  expect(errors).toEqual([]);
  expect(csp).toEqual([]);
});

test('thẻ hoa đầu chọn ảnh thứ hai đủ nét và đổi góc bằng bàn phím khi giảm chuyển động', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/hoa?tim=Cúc+pha+lê+vàng+cắt+cành&nha-vuon=vuon-cuc-ong-lam');
  const photo = page.getByRole('link', { name: 'Xem Cúc pha lê vàng cắt cành', exact: true });
  const front = photo.locator(':scope > img');
  const alternate = photo.locator('span[aria-hidden="true"]');
  await expect(front).toHaveAttribute('fetchpriority', 'high');
  if (page.viewportSize()!.width < 768) {
    const card = page.locator('main article').first();
    expect((await photo.boundingBox())!.width).toBeCloseTo((await card.boundingBox())!.width, 0);
  }
  const back = alternate.locator('img');
  await expect(back).toHaveAttribute('sizes', (await front.getAttribute('sizes'))!);
  await photo.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(photo).toBeFocused();
  await expect(alternate).toHaveCSS('opacity', '1');
  expect(await alternate.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  const source = await back.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return { width: img.clientWidth * devicePixelRatio, url: img.currentSrc };
  });
  if (source.width > 480) expect(source.url).toMatch(/\/medium$/);
  await page.keyboard.press('Tab');
  await expect(alternate).toHaveCSS('opacity', '0');
  if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) {
    await photo.hover();
    await expect(alternate).toHaveCSS('opacity', '1');
  }
});

test('danh mục cân thẻ và chỉ đặt một dải ảnh giữa các sản phẩm', async ({ page }) => {
  await page.goto('/hoa');
  const cards = page.locator('main article');
  await expect(cards).toHaveCount(24);
  const strip = page.locator('main a').filter({ has: page.getByAltText(/^Tĩnh vật /) });
  await expect(strip).toHaveCount(1);
  await expect(strip.locator('xpath=following-sibling::article')).toHaveCount(12);
  await expect(page.locator('body')).not.toContainText('Ảnh minh họa');
  await expect(page.locator('footer a[href="/nguon-anh"]')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const rows = await cards.evaluateAll((items) =>
    items.map((el) => {
      const box = el.getBoundingClientRect();
      const action = el.querySelector('button:not([data-secondary])')!.getBoundingClientRect();
      const title = el.querySelector('h2')!.getBoundingClientRect();
      const price = el.querySelector('p strong')!.getBoundingClientRect();
      return {
        top: box.top,
        bottom: box.bottom,
        title: title.top,
        price: price.top,
        action: action.top,
        actionBottom: action.bottom,
        fits:
          Math.max(action.right, title.right, price.right) <= box.right + 2 &&
          Math.min(action.left, title.left, price.left) >= box.left - 2 &&
          action.bottom <= box.bottom + 1,
      };
    }),
  );
  for (const row of rows) {
    expect(row.fits).toBe(true);
    const first = rows.find((item) => Math.abs(item.top - row.top) < 1)!;
    for (const key of ['bottom', 'title', 'price', 'action'] as const)
      expect(Math.abs(row[key] - first[key]), 'Căn cùng hàng ' + key).toBeLessThan(1);
  }
  const { width, height } = page.viewportSize()!;
  if (width === 1440 && height >= 900) {
    expect(rows.slice(0, 3).every((item) => item.actionBottom <= height)).toBe(true);
    // Giữ chỗ cho tên ba dòng kể cả khi dữ liệu demo thay đổi giữa các lần chạy.
    await page.setViewportSize({ width, height: 900 });
    const title = cards.nth(2).locator('h2');
    await title.evaluate((heading) => (heading.style.minBlockSize = '3lh'));
    const firstRowEnd = await cards.evaluateAll((items) =>
      Math.max(...items.slice(0, 3).map((item) => item.getBoundingClientRect().bottom)),
    );
    expect(firstRowEnd, 'Hàng đầu hiện trọn tên ba dòng, giá và thao tác').toBeLessThanOrEqual(900);
    await title.evaluate((heading) => heading.style.removeProperty('min-block-size'));
    await page.setViewportSize({ width, height });
  } else if (width === 390 && height >= 844) {
    expect(rows[0].actionBottom).toBeLessThanOrEqual(height);
    expect(rows[1].bottom - rows[1].top).toBeLessThan(rows[0].bottom - rows[0].top);
  }
  if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) {
    await strip.hover();
    await expect(strip).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(strip).toHaveCSS('text-decoration-line', 'none');
  }
  await strip.click();
  await expect(page).toHaveURL(/phan-loai=/);
  await expect(cards.first()).toBeVisible();
  await expect(strip).toHaveCount(0);
});

test('trang chủ hiện đủ ba trải nghiệm ở mọi khổ, nút đặt nằm sát đáy thẻ và không tràn', async ({
  page,
}) => {
  await page.goto('/');
  const section = page.locator('section').filter({ has: page.locator('h2#trai-nghiem') });
  const cards = section.locator('article:visible');
  await expect(cards).toHaveCount(3);
  await cards.first().scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const facts = await cards.evaluateAll((items) =>
    items.map((card) => {
      const box = card.getBoundingClientRect();
      const action = card.querySelector('div > a:last-child')!.getBoundingClientRect();
      return {
        rows: card.querySelectorAll('dt').length,
        bottomGap: box.bottom - action.bottom,
        inside: action.left >= box.left - 1 && action.right <= box.right + 1,
      };
    }),
  );
  for (const card of facts) {
    expect(card.rows).toBe(3);
    expect(card.bottomGap).toBeCloseTo(0, 0);
    expect(card.inside).toBe(true);
  }
});

test('ảnh các thẻ hoa cùng hàng trên trang chủ thẳng nhau dù tên dài ngắn khác nhau', async ({
  page,
}) => {
  await page.goto('/');
  const photos = page.locator('#hoa-theo-mua article > a');
  await expect(photos).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready);
  const tops = await photos.evaluateAll((items) =>
    items.slice(1).map((el) => el.getBoundingClientRect().top),
  );
  expect(Math.abs(tops[0]! - tops[1]!)).toBeLessThan(1);
  expect(Math.abs(tops[2]! - tops[3]!)).toBeLessThan(1);
});
