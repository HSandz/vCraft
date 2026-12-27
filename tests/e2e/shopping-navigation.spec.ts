import { expect, test, type APIRequestContext, type Page, type Route } from '@playwright/test';
import { toast } from './toast';

interface ProductVariantInfo {
  id: string;
  label: string;
  unit: string;
  isActive: boolean;
  isSample?: boolean;
  retailPrice: number | null;
  stockQty: number;
  farmCanTransact?: boolean;
}

interface ProductDetailInfo {
  slug: string;
  name: string;
  retailEnabled?: boolean;
  retailAvailable?: boolean;
  canTransact?: boolean;
  isSampleBox?: boolean;
  retailPrice?: number | null;
  retailOffer?: { id: string } | null;
  variants?: ProductVariantInfo[];
  batches: { code: string }[];
}

const unitLabel: Record<string, string> = {
  canh: 'cành',
  cay: 'cây',
  hop: 'hộp',
  bo: 'bó',
  chau: 'chậu',
  lang: 'lẵng',
};

function eligibleRetailVariants(product: ProductDetailInfo): ProductVariantInfo[] {
  if (product.retailAvailable === false || product.canTransact === false) return [];
  return (product.variants ?? []).filter((variant) => {
    if (!variant.isActive || variant.farmCanTransact === false || variant.stockQty < 3) {
      return false;
    }
    if (!product.retailEnabled && !(product.isSampleBox && variant.isSample)) return false;
    const price = variant.retailPrice ?? product.retailPrice ?? 0;
    return price > 0;
  });
}

async function pickRetailProduct(
  api: APIRequestContext,
): Promise<{ product: ProductDetailInfo; variants: ProductVariantInfo[] }> {
  const res = await api.get('/api/products?channel=retail&pageSize=24');
  expect(res.ok()).toBe(true);
  const list = (await res.json()) as { items: { slug: string }[] };
  let fallback: { product: ProductDetailInfo; variants: ProductVariantInfo[] } | null = null;
  for (const item of list.items) {
    const detailRes = await api.get(`/api/products/${encodeURIComponent(item.slug)}`);
    if (!detailRes.ok()) continue;
    const product = (await detailRes.json()) as ProductDetailInfo;
    const variants = eligibleRetailVariants(product);
    if (!variants.length) continue;
    if (variants.length >= 2 && product.batches.length > 0) {
      return { product, variants };
    }
    if (!fallback || (product.batches.length > 0 && !fallback.product.batches.length)) {
      fallback = { product, variants };
    }
  }
  expect(fallback, 'Cần ít nhất một sản phẩm bán lẻ đủ tồn kho trong dữ liệu E2E').not.toBeNull();
  return fallback!;
}

async function pickFilteredCatalog(api: APIRequestContext) {
  const candidates = [
    {
      url: '/hoa?kenh=retail&sap-xep=price_asc',
      apiUrl: '/api/products?channel=retail&sort=price_asc&pageSize=24',
      params: [
        ['kenh', 'retail'],
        ['sap-xep', 'price_asc'],
      ] as const,
    },
    {
      url: '/hoa?sap-xep=price_asc',
      apiUrl: '/api/products?sort=price_asc&pageSize=24',
      params: [['sap-xep', 'price_asc']] as const,
    },
  ];
  for (const candidate of candidates) {
    const res = await api.get(candidate.apiUrl);
    if (!res.ok()) continue;
    const data = (await res.json()) as { items: unknown[] };
    if (data.items.length >= 15) return candidate;
  }
  throw new Error('Cần ít nhất 15 sản phẩm trong danh mục lọc để kiểm tra thẻ 15.');
}

async function focusedCardIndex(page: Page): Promise<number> {
  return page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('main article'));
    return cards.findIndex((card) => card.contains(document.activeElement));
  });
}

/** Khổ điện thoại tương ứng 3 project (mobile/tablet/chromium) vì `.stickyBuyBar` hiển thị ở `max-width: 767px`. */
function stickyViewportForProject(projectName: string) {
  if (projectName === 'mobile') return { width: 320, height: 780 };
  if (projectName === 'tablet') return { width: 390, height: 844 };
  return { width: 412, height: 915 };
}

test('chi tiết hoa: nút mua dính gửi đúng quy cách, số lượng một lần và tôn trọng giảm chuyển động', async ({
  browser,
  request,
}, info) => {
  const { product, variants } = await pickRetailProduct(request);
  const chosen =
    variants.find((variant) => variant.id !== product.retailOffer?.id) ??
    variants[1] ??
    variants[0]!;
  const chosenUnit = unitLabel[chosen.unit] ?? chosen.unit;
  const stickyViewport = stickyViewportForProject(info.project.name);

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport: stickyViewport,
      reducedMotion,
    });
    const page = await context.newPage();
    try {
      await page.goto(`/hoa/${product.slug}`);
      const buyForm = page.getByRole('form', { name: 'Mua hoa' });
      await expect(buyForm).toBeVisible();

      if (variants.length >= 2) {
        const variantGroup = page.getByRole('group', { name: 'Chọn quy cách sản phẩm' });
        const variantBtn = variantGroup
          .getByRole('button')
          .filter({ has: page.locator('strong').getByText(chosen.label, { exact: true }) })
          .first();
        await variantBtn.click();
        await expect(variantBtn).toHaveAttribute('aria-pressed', 'true');
        await expect(page).toHaveURL(
          new RegExp(`quy-cach=${chosen.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
        );
      }

      const qtyInput = buyForm.getByRole('spinbutton');
      const stickyBar = page.getByRole('region', { name: 'Mua nhanh' });
      const cartWrites: { variantId?: string; quantity?: number; add?: boolean }[] = [];
      page.on('request', (req) => {
        if (req.method() === 'PUT' && new URL(req.url()).pathname === '/api/cart/items') {
          cartWrites.push(
            req.postDataJSON() as { variantId?: string; quantity?: number; add?: boolean },
          );
        }
      });

      const scrollPastBuyBox = async () => {
        await page.evaluate(() => {
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
        });
      };

      // Chế độ giảm chuyển động: khi số lượng vượt tồn kho, nút đáy phải ghi "Chỉnh số lượng",
      // không gửi PUT, không cuộn mượt và đưa tiêu điểm thẳng vào ô số lượng (không về BODY hay nút trừ bị khóa).
      if (reducedMotion === 'reduce') {
        await qtyInput.fill(String(chosen.stockQty + 5));
        await scrollPastBuyBox();
        await expect(stickyBar).toBeVisible();
        const fixQtyBtn = stickyBar.getByRole('button', { name: 'Chỉnh số lượng', exact: true });
        await expect(fixQtyBtn).toBeVisible();
        await expect(
          stickyBar.getByRole('button', { name: 'Mua nhanh: Thêm vào giỏ' }),
        ).toHaveCount(0);
        await fixQtyBtn.click();
        const yRightAfterFix = await page.evaluate(() => window.scrollY);
        await expect(qtyInput).toBeFocused();
        await expect(qtyInput).toBeInViewport();
        const yAfterFrames = await page.evaluate(
          () =>
            new Promise<number>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.scrollY))),
            ),
        );
        expect(Math.abs(yAfterFrames - yRightAfterFix)).toBeLessThan(5);
        expect(cartWrites).toHaveLength(0);
      }

      await qtyInput.fill('1');
      await buyForm.getByRole('button', { name: `Thêm ${chosen.label}` }).click();
      await expect(qtyInput).toHaveValue('2');

      await scrollPastBuyBox();
      await expect(stickyBar).toBeVisible();
      await expect(stickyBar).toContainText(`2 ${chosenUnit} · ${chosen.label}`);
      const stickyAdd = stickyBar.getByRole('button', { name: 'Mua nhanh: Thêm vào giỏ' });
      await expect(stickyAdd).toBeVisible();

      const scrollBefore = await page.evaluate(() => window.scrollY);
      expect(scrollBefore).toBeGreaterThan(120);

      const writeDone = page.waitForResponse(
        (res) =>
          res.request().method() === 'PUT' &&
          new URL(res.url()).pathname === '/api/cart/items' &&
          res.ok(),
      );
      await stickyAdd.click();
      await writeDone;

      await expect(toast(page, /Đã thêm .* vào giỏ/)).toBeVisible();
      await expect(toast(page, /\+2 .*trong giỏ: 2/)).toBeVisible();
      await expect(page.locator('header a[href="/gio-hang"]')).toHaveAttribute(
        'aria-label',
        'Giỏ hàng, 1 sản phẩm',
      );
      expect(cartWrites).toHaveLength(1);
      expect(cartWrites[0]).toMatchObject({ variantId: chosen.id, quantity: 2, add: true });

      const scrollAfter = await page.evaluate(() => window.scrollY);
      expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThan(80);
      const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
      expect(activeTag).not.toBe('BODY');

      await page.goto('/gio-hang');
      await expect(page.getByRole('heading', { name: 'Giỏ hàng', exact: true })).toBeVisible();
      await expect(page.locator('main')).toContainText(chosen.label);
      await expect(page.getByRole('spinbutton').first()).toHaveValue('2');
    } finally {
      await context.close();
    }
  }
});

test('danh mục lọc: mở thẻ 15 qua ảnh và tên rồi quay lại giữ bộ lọc, vị trí và tiêu điểm', async ({
  browser,
  request,
}, info) => {
  const catalog = await pickFilteredCatalog(request);

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport: info.project.use.viewport,
      reducedMotion,
    });
    const page = await context.newPage();
    try {
      await page.goto(catalog.url);
      const cards = page.locator('main article');
      const card15 = cards.nth(14);
      await expect(card15).toBeVisible();

      for (const mode of ['image', 'title'] as const) {
        // Chờ chuyển cảnh (nếu còn từ lượt quay lại trước) kết thúc để click không bị Playwright cuộn lại khi thử lại.
        await page.evaluate(async () => {
          const active = (
            document as Document & { activeViewTransition?: { finished: Promise<void> } }
          ).activeViewTransition;
          if (active) await active.finished.catch(() => {});
        });
        await card15.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const beforeY = await page.evaluate(() => window.scrollY);
        expect(beforeY, `${reducedMotion}/${mode} phải cuộn xuống tới thẻ 15`).toBeGreaterThan(150);

        const trigger = mode === 'image' ? card15.locator('a').first() : card15.locator('h2 a');
        await trigger.click();
        await expect(page).toHaveURL(/\/hoa\/[^/?]+/);
        await expect(page.locator('main h1')).toBeVisible();

        await page.goBack();
        await expect(page).toHaveURL(/\/hoa\?/);
        const returnedUrl = new URL(page.url());
        for (const [key, value] of catalog.params) {
          expect(returnedUrl.searchParams.get(key)).toBe(value);
        }
        await expect(card15).toBeVisible();
        await expect(trigger).toBeFocused();
        await expect
          .poll(() => page.evaluate(() => window.scrollY), {
            message: `${reducedMotion}/${mode} phải khôi phục vị trí cuộn sau khi quay lại`,
          })
          .toBeGreaterThan(150);

        const afterY = await page.evaluate(() => window.scrollY);
        expect(Math.abs(afterY - beforeY)).toBeLessThan(220);

        const box = await card15.boundingBox();
        const vh = page.viewportSize()!.height;
        expect(box).not.toBeNull();
        expect(box!.y + box!.height).toBeGreaterThan(0);
        expect(box!.y).toBeLessThan(vh);
      }
    } finally {
      await context.close();
    }
  }
});

test('danh mục: Xem nhanh lần đầu, lần sau và đóng khi đang tải bằng Enter, Escape, Tab về đúng thẻ', async ({
  browser,
}, info) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport: info.project.use.viewport,
      reducedMotion,
    });
    const page = await context.newPage();
    try {
      await page.goto('/hoa');
      const cards = page.locator('main article');
      const card15 = cards.nth(14);
      await expect(cards.nth(15)).toBeVisible();
      const quickBtn15 = card15.locator('button[aria-haspopup="dialog"]');

      // Lần đầu (chưa có cache) và lần thứ hai (đã có cache): Esc trả focus về đúng nút mở, Tab sang thẻ 16.
      for (const attempt of [1, 2] as const) {
        await card15.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const beforeY = await page.evaluate(() => window.scrollY);
        await quickBtn15.focus();
        await page.keyboard.press('Enter');

        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('link', { name: 'Xem chi tiết sản phẩm' })).toBeVisible();

        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(quickBtn15).toBeFocused();
        const afterY = await page.evaluate(() => window.scrollY);
        expect(Math.abs(afterY - beforeY), `${reducedMotion}/lần ${attempt}`).toBeLessThan(80);

        await page.keyboard.press('Tab');
        expect(
          await focusedCardIndex(page),
          `${reducedMotion}/lần ${attempt} Tab sang thẻ 16`,
        ).toBe(15);
      }

      // Đóng khi dữ liệu còn đang tải trên thẻ 14 (chưa cache): vẫn trả focus đúng nút và Tab sang thẻ 15.
      const card14 = cards.nth(13);
      const quickBtn14 = card14.locator('button[aria-haspopup="dialog"]');
      const href14 = await card14.locator('h2 a').getAttribute('href');
      expect(href14).toBeTruthy();
      const slug14 = href14!.split('?')[0]!.split('/').pop()!;

      let releaseFetch!: () => void;
      const holdFetch = new Promise<void>((resolve) => {
        releaseFetch = resolve;
      });
      const routePattern = `**/api/products/${slug14}`;
      let interceptedLoading = false;
      const pendingRoutes: Promise<void>[] = [];
      const holdHandler = (route: Route) => {
        interceptedLoading = true;
        const done = (async () => {
          await holdFetch;
          await route.abort('aborted').catch(() => {});
        })();
        pendingRoutes.push(done);
        return done;
      };
      await page.route(routePattern, holdHandler);

      try {
        await card14.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const beforeY = await page.evaluate(() => window.scrollY);
        await quickBtn14.focus();
        await page.keyboard.press('Enter');

        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText('Đang mở thông tin sản phẩm…')).toBeVisible();
        expect(interceptedLoading).toBe(true);

        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(quickBtn14).toBeFocused();
        const afterY = await page.evaluate(() => window.scrollY);
        expect(
          Math.abs(afterY - beforeY),
          `${reducedMotion}/đang tải không cuộn trang`,
        ).toBeLessThan(80);

        await page.keyboard.press('Tab');
        expect(await focusedCardIndex(page), `${reducedMotion}/đang tải Tab sang thẻ 15`).toBe(14);
      } finally {
        releaseFetch();
        await Promise.allSettled(pendingRoutes);
        await page.unroute(routePattern, holdHandler);
      }

      // Đóng khi tải lỗi trên thẻ 13 (400 < 500 không retry và hiện ErrorState kèm nút Thử lại): Esc vẫn trả focus đúng nút và Tab sang thẻ 14.
      const card13 = cards.nth(12);
      const quickBtn13 = card13.locator('button[aria-haspopup="dialog"]');
      const href13 = await card13.locator('h2 a').getAttribute('href');
      expect(href13).toBeTruthy();
      const slug13 = href13!.split('?')[0]!.split('/').pop()!;
      const errorRoute = `**/api/products/${slug13}`;
      const errorHandler = (route: Route) =>
        route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'QUICK_VIEW_TEST_ERROR',
            message: 'Không thể tải sản phẩm thử nghiệm.',
          }),
        });
      await page.route(errorRoute, errorHandler);

      try {
        await card13.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const beforeY = await page.evaluate(() => window.scrollY);
        await quickBtn13.focus();
        await page.keyboard.press('Enter');

        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('alert')).toBeVisible();
        await expect(dialog.getByRole('button', { name: 'Thử lại' })).toBeVisible();

        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(quickBtn13).toBeFocused();
        const afterY = await page.evaluate(() => window.scrollY);
        expect(Math.abs(afterY - beforeY), `${reducedMotion}/lỗi không cuộn trang`).toBeLessThan(
          80,
        );

        await page.keyboard.press('Tab');
        expect(await focusedCardIndex(page), `${reducedMotion}/lỗi Tab sang thẻ 14`).toBe(13);
      } finally {
        await page.unroute(errorRoute, errorHandler);
      }
    } finally {
      await context.close();
    }
  }
});
