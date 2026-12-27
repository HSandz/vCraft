import { expect, test, type Page } from '@playwright/test';

interface VtEntry {
  oldNames: string[];
  newNames: string[];
  finished: boolean;
  rootAnimCount: number;
  heroDurations: number[];
}

async function installVtProbe(page: Page) {
  await page.addInitScript(() => {
    const win = window as unknown as { __vtLog?: VtEntry[] };
    win.__vtLog = [];
    const orig = document.startViewTransition;
    if (typeof orig !== 'function') return;
    document.startViewTransition = function patched(cb) {
      const collect = () =>
        Array.from(document.querySelectorAll('*'))
          .filter((el) => getComputedStyle(el).viewTransitionName !== 'none')
          .map((el) => `${getComputedStyle(el).viewTransitionName}:${el.tagName}`);
      const rec: VtEntry = {
        oldNames: collect(),
        newNames: [],
        finished: false,
        rootAnimCount: 0,
        heroDurations: [],
      };
      win.__vtLog!.push(rec);
      const t = orig.call(this, async () => {
        if (typeof cb === 'function') await cb();
        rec.newNames = collect();
      });
      t.ready.then(
        () => {
          for (const anim of document.getAnimations()) {
            const fx = anim.effect as KeyframeEffect | null;
            const pseudo = fx?.pseudoElement ?? '';
            const dur = Number(fx?.getTiming().duration ?? 0);
            if (pseudo.includes('(root)')) rec.rootAnimCount += 1;
            if (pseudo.includes('hero') && dur > 0) rec.heroDurations.push(dur);
          }
        },
        () => undefined,
      );
      t.finished.then(
        () => {
          rec.finished = true;
        },
        () => undefined,
      );
      return t;
    };
  });
}

const vtLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __vtLog?: VtEntry[] }).__vtLog ?? []);
const clearVt = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __vtLog?: VtEntry[] }).__vtLog = [];
  });
const waitReady = async (page: Page) => {
  await page.waitForSelector('main h1, main h2', { state: 'visible' });
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
};
const createGate = () => {
  let release!: () => void;
  return {
    hold: new Promise<void>((r) => {
      release = r;
    }),
    release,
  };
};

/** Rê chuột lên thẻ ảnh và đợi đủ cả JSON chi tiết lẫn ảnh cỡ vừa đích (không tải `/large` khi hover). */
async function warmAndWaitHeroReady(page: Page, locator: ReturnType<Page['locator']>) {
  const href = (await locator.getAttribute('href'))!;
  const slug = href.replace(/^\/hoa\//, '').split('?')[0]!;
  const loadedSrc = await locator
    .locator('img')
    .first()
    .evaluate((el: HTMLImageElement) => el.currentSrc);
  const largeReqs: string[] = [];
  const onReq = (req: { url: () => string }) => {
    if (/\/api\/media\/[^/]+\/large$/.test(req.url())) largeReqs.push(req.url());
  };
  page.on('request', onReq);
  try {
    const jsonResPromise = page.waitForResponse(
      (r) => r.url().includes(`/api/products/${slug}`) && r.ok(),
    );
    const mediumLoadedPromise = page
      .waitForResponse((r) => /\/api\/media\/[^/]+\/medium$/.test(r.url()) && r.ok(), {
        timeout: 4000,
      })
      .catch(() => null);
    await locator.hover();
    const jsonRes = await jsonResPromise;
    const detail = (await jsonRes.json()) as {
      images?: { medium?: string }[];
      cover?: { medium?: string } | null;
    };
    const heroMedium = detail.images?.[0]?.medium ?? detail.cover?.medium;
    if (heroMedium && !loadedSrc.endsWith(heroMedium)) {
      const medRes = await mediumLoadedPromise;
      if (!medRes || !medRes.url().endsWith(heroMedium)) {
        await page.waitForResponse((r) => r.url().endsWith(heroMedium) && r.ok());
      }
    }
    // Chờ sự kiện load/decode ảnh vừa gắn xong vào bộ đệm trạng thái trong trình duyệt.
    await page.evaluate(
      (url) =>
        new Promise<void>((resolve) => {
          if (!url) return resolve();
          const img = new Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = url;
          if (img.complete) resolve();
        }),
      heroMedium ?? '',
    );
  } finally {
    page.off('request', onReq);
  }
  expect(largeReqs).toEqual([]);
  return href;
}

test('chuyển ảnh thẻ ↔ chi tiết và spotlight: không crossfade root, chỉ morph IMG 200-250ms, Back khớp', async ({
  page,
}) => {
  await installVtProbe(page);
  await page.goto('/hoa');
  await waitReady(page);
  await page.evaluate(() => window.scrollTo({ top: 450, behavior: 'instant' }));

  const cardPhoto = page.locator('main article a[data-hero-transition="product-hero"]').nth(3);
  await cardPhoto.scrollIntoViewIfNeeded();
  const beforeY = await page.evaluate(() => Math.round(window.scrollY));
  const href = await warmAndWaitHeroReady(page, cardPhoto);
  await clearVt(page);

  await cardPhoto.click();
  await page.waitForURL(/\/hoa\/.+/);
  await expect.poll(async () => (await vtLog(page))[0]?.finished).toBe(true);
  const [fwd] = await vtLog(page);
  expect(fwd!.rootAnimCount).toBe(0);
  expect(fwd!.oldNames).toContain('product-hero:IMG');
  expect(fwd!.newNames).toContain('product-hero:IMG');
  expect(fwd!.oldNames.some((n) => n.startsWith('product-hero:A'))).toBe(false);
  expect(fwd!.newNames.some((n) => n.startsWith('product-hero:DIV'))).toBe(false);
  expect(fwd!.heroDurations.length).toBeGreaterThan(0);
  expect(fwd!.heroDurations.every((d) => d >= 200 && d <= 250)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');

  await clearVt(page);
  await page.goBack();
  await page.waitForURL((u) => u.pathname === '/hoa');
  await expect.poll(async () => (await vtLog(page))[0]?.finished).toBe(true);
  const [back] = await vtLog(page);
  expect(back!.rootAnimCount).toBe(0);
  expect(back!.oldNames).toContain('product-hero:IMG');
  expect(back!.newNames).toContain('product-hero:IMG');
  expect(back!.heroDurations.length).toBeGreaterThan(0);
  const backState = await page.evaluate(() => ({
    y: Math.round(window.scrollY),
    href: document.activeElement?.getAttribute('href'),
  }));
  expect(Math.abs(backState.y - beforeY)).toBeLessThanOrEqual(5);
  expect(backState.href).toBe(href);

  // Spotlight trang chủ chỉ morph IMG, không kéo chữ/giá.
  await page.goto('/');
  await waitReady(page);
  const spotlight = page.locator('section a[data-hero-transition="product-hero"]').first();
  await warmAndWaitHeroReady(page, spotlight);
  await clearVt(page);
  await spotlight.click();
  await page.waitForURL(/\/hoa\/.+/);
  await expect.poll(async () => (await vtLog(page))[0]?.finished).toBe(true);
  const [spot] = await vtLog(page);
  expect(spot!.rootAnimCount).toBe(0);
  expect(spot!.oldNames).toContain('product-hero:IMG');
  expect(spot!.oldNames).not.toContain('product-hero:A');
  expect(spot!.newNames).toContain('product-hero:IMG');
  expect(spot!.heroDurations.length).toBeGreaterThan(0);
});

test('API nhanh nhưng ảnh chưa sẵn sàng/lỗi vẫn đi ngay không VT rồi thử lại được; mạng chậm giữ khung ảnh; Back giữ header đặc', async ({
  page,
}) => {
  await installVtProbe(page);
  await page.goto('/hoa');
  await waitReady(page);

  // 1) API nhanh nhưng ảnh cỡ vừa lỗi 503: không chặn điều hướng, không chạy ViewTransition mồ côi;
  // khi quay lại và ảnh hoạt động lại, lần hover sau tự thử lại và chuyển cảnh thành công.
  const targetPhoto = page.locator('main article a[data-hero-transition="product-hero"]').nth(4);
  await targetPhoto.scrollIntoViewIfNeeded();
  const targetSlug = (await targetPhoto.getAttribute('href'))!
    .replace(/^\/hoa\//, '')
    .split('?')[0]!;
  let failMedium = true;
  await page.route(/\/api\/media\/[^/]+\/medium$/, async (route) => {
    if (failMedium) return route.fulfill({ status: 503, body: '' });
    return route.continue();
  });

  const fastApi = page.waitForResponse(
    (r) => r.url().includes(`/api/products/${targetSlug}`) && r.ok(),
  );
  const failedImg = page.waitForResponse(
    (r) => /\/api\/media\/[^/]+\/medium$/.test(r.url()) && r.status() === 503,
  );
  await targetPhoto.hover();
  await fastApi;
  await failedImg;
  await clearVt(page);

  await targetPhoto.click();
  await page.waitForURL(/\/hoa\/.+/);
  await waitReady(page);
  expect((await vtLog(page)).length).toBe(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');

  // Quay lại, bỏ lỗi 503: ảnh lỗi không bị kẹt trong cache nên lần focus/hover sau tải lại và bật VT.
  failMedium = false;
  const retryImg = page.waitForResponse(
    (r) => /\/api\/media\/[^/]+\/medium$/.test(r.url()) && r.ok(),
  );
  await page.goBack();
  await page.waitForURL((u) => u.pathname === '/hoa');
  await targetPhoto.hover();
  await retryImg;
  await clearVt(page);
  await targetPhoto.click();
  await page.waitForURL(/\/hoa\/.+/);
  await expect.poll(async () => (await vtLog(page))[0]?.finished).toBe(true);
  const [retried] = await vtLog(page);
  expect(retried!.heroDurations.length).toBeGreaterThan(0);
  expect(retried!.oldNames).toContain('product-hero:IMG');
  expect(retried!.newNames).toContain('product-hero:IMG');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // 2) Mạng chậm giữ chỗ khung ảnh, không vòng xoay, không lộ chân trang.
  await page.goto('/hoa');
  await waitReady(page);
  const gate = createGate();
  await page.route(/\/api\/products\/[^/?]+$/, async (route) => {
    await gate.hold;
    await route.continue();
  });
  const titleLink = page.locator('main article h2 a, main article h3 a').first();
  const box = (await titleLink.boundingBox())!;
  await clearVt(page);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForURL(/\/hoa\/.+/);
  await expect(page.locator('.vbloom-product-placeholder')).toBeVisible();
  const pending = await page.evaluate(() => {
    const ftr = document.querySelector('#root > footer')?.getBoundingClientRect();
    const hasLoader = Array.from(
      document.querySelectorAll('[role="status"] span[class*="loader"]'),
    ).some((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0;
    });
    return {
      hasPhoto: Boolean(document.querySelector('.vbloom-product-placeholder img')),
      ftrVis: Boolean(ftr && ftr.top < window.innerHeight && ftr.height > 0),
      hasLoader,
    };
  });
  expect(pending).toEqual({ hasPhoto: true, ftrVis: false, hasLoader: false });
  expect((await vtLog(page)).length).toBe(0);
  gate.release();
  await waitReady(page);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // 3) Back về `/` đã cuộn: header không lóe trong suốt.
  await page.goto('/');
  await waitReady(page);
  await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.header))
    .toBe('compact');
  await page.locator('#hoa-theo-mua article h3 a').first().click();
  await page.waitForURL(/\/hoa\/.+/);
  await waitReady(page);
  const flashed = page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        let bad = false;
        let n = 0;
        const tick = () => {
          const hdr = document.querySelector('#root > header');
          if (
            location.pathname === '/' &&
            hdr &&
            getComputedStyle(hdr).backgroundColor === 'rgba(0, 0, 0, 0)'
          ) {
            bad = true;
          }
          if (++n < 12) requestAnimationFrame(tick);
          else resolve(bad);
        };
        requestAnimationFrame(tick);
      }),
  );
  await page.goBack();
  await page.waitForURL((u) => u.pathname === '/');
  expect(await flashed).toBe(false);
});

test('gian hàng dính: mở đầu mục khi cuộn sâu, giữ yên ở đầu trang, không lộ footer và Back phục hồi', async ({
  page,
}) => {
  const reviewGate = createGate();
  await page.route(/\/api\/artisans\/[^/]+\/reviews/, async (route) => {
    await reviewGate.hold;
    await route.continue();
  });

  await page.goto('/nha-vuon/vuon-cuc-ong-lam');
  await waitReady(page);
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(0);

  const nav = page.getByRole('navigation', { name: 'Khám phá nhà vườn' });
  const preTop = await page.evaluate(() => {
    const r = document
      .querySelector('nav[aria-label="Khám phá nhà vườn"]')!
      .getBoundingClientRect();
    if (r.bottom > window.innerHeight - 20) {
      window.scrollTo({
        top: Math.max(0, Math.round(r.bottom - window.innerHeight + 60)),
        behavior: 'instant',
      });
    }
    return Math.round(window.scrollY);
  });
  const ldBox = (await nav.getByRole('link', { name: /Lịch đón/ }).boundingBox())!;
  await page.mouse.click(ldBox.x + ldBox.width / 2, ldBox.y + ldBox.height / 2);
  await page.waitForURL(/muc=lich-don/);
  expect(
    Math.abs((await page.evaluate(() => Math.round(window.scrollY))) - preTop),
  ).toBeLessThanOrEqual(2);

  await nav.getByRole('link', { name: /Hoa/ }).click();
  await page.waitForURL(/muc=hoa/);
  await expect(page.locator('#hoa-vuon')).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 1600, behavior: 'instant' }));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.header))
    .toBe('compact');
  const deepY = await page.evaluate(() => Math.round(window.scrollY));

  const nkBox = (await nav.getByRole('link', { name: /Nhật ký/ }).boundingBox())!;
  await page.mouse.click(nkBox.x + nkBox.width / 2, nkBox.y + nkBox.height / 2);
  await page.waitForURL(/muc=nhat-ky/);
  await expect(page.locator('#batches-heading')).toBeVisible();
  const nk = await page.evaluate(() => {
    const navEl = document.querySelector('nav[aria-label="Khám phá nhà vườn"]')!;
    const navR = navEl.getBoundingClientRect();
    const h2R = document.getElementById('batches-heading')!.getBoundingClientRect();
    const ftrR = document.querySelector('#root > footer')!.getBoundingClientRect();
    return {
      okPos: h2R.top >= navR.bottom - 2 && h2R.top < navR.bottom + 60,
      ftrVis: ftrR.top < window.innerHeight,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      indicator: navEl.getAttribute('data-indicator'),
    };
  });
  expect(nk).toEqual({ okPos: true, ftrVis: false, overflow: false, indicator: 'sliding' });

  const dgLink = nav.getByRole('link', { name: /Đánh giá/ });
  await dgLink.scrollIntoViewIfNeeded();
  const dgBox = (await dgLink.boundingBox())!;
  await page.mouse.click(dgBox.x + dgBox.width / 2, dgBox.y + dgBox.height / 2);
  await page.waitForURL(/muc=danh-gia/);
  await expect(page.locator('#reviews-heading')).toBeVisible();
  const dgPending = await page.evaluate(() => {
    const navR = document
      .querySelector('nav[aria-label="Khám phá nhà vườn"]')!
      .getBoundingClientRect();
    const h2R = document.getElementById('reviews-heading')!.getBoundingClientRect();
    const ftrR = document.querySelector('#root > footer')!.getBoundingClientRect();
    return {
      okPos: h2R.top >= navR.bottom - 2 && h2R.top < navR.bottom + 80,
      ftrVis: ftrR.top < window.innerHeight,
    };
  });
  expect(dgPending).toEqual({ okPos: true, ftrVis: false });
  reviewGate.release();

  await page.goBack();
  await page.waitForURL(/muc=nhat-ky/);
  await expect(page.locator('#batches-heading')).toBeVisible();
  await page.goBack();
  await page.waitForURL(/muc=hoa/);
  await expect(page.locator('#hoa-vuon')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Math.round(window.scrollY)))
    .toBeGreaterThan(deepY - 25);
});

test('bàn phím tức thì, reduced-motion tắt chuyển động và forced-colors giữ gạch chân rõ', async ({
  page,
}) => {
  await installVtProbe(page);
  await page.goto('/hoa');
  await waitReady(page);
  const firstPhoto = page.locator('main article a[data-hero-transition="product-hero"]').first();
  await firstPhoto.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await clearVt(page);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/hoa\/.+/);
  await waitReady(page);
  expect((await vtLog(page)).length).toBe(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/hoa');
  await waitReady(page);
  const photo = page.locator('main article a[data-hero-transition="product-hero"]').first();
  await photo.hover();
  await clearVt(page);
  await photo.click();
  await page.waitForURL(/\/hoa\/.+/);
  await waitReady(page);
  expect((await vtLog(page)).length).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
  await page.goto('/nha-vuon/vuon-cuc-ong-lam');
  await waitReady(page);
  const ind = await page.evaluate(() => {
    const el = document.querySelector(
      'nav[aria-label="Khám phá nhà vườn"] > span[aria-hidden="true"]',
    );
    if (!el) return null;
    const css = getComputedStyle(el);
    return {
      opacity: css.opacity,
      borderBottomWidth: css.borderBottomWidth,
      transitionDuration: css.transitionDuration,
    };
  });
  expect(ind).toEqual({ opacity: '1', borderBottomWidth: '2px', transitionDuration: '0s' });
});

test('cột loại hoa /nha-vuon trượt clip-path, giữ lưới khi lọc và khay lọc /tin-tuc + /ban-do ổn định', async ({
  page,
}) => {
  await page.goto('/nha-vuon');
  await waitReady(page);
  const group = page.locator('[role="group"][aria-label="Loại hoa"]');
  const track = group.locator('[data-sliding="true"]');
  await expect(track).toBeVisible();
  const overlay = track.locator(':scope > [aria-hidden="true"]');
  await overlay.evaluate((el: HTMLElement) => {
    const w = window as unknown as { __nvLog?: { prop: string; dur: number }[] };
    w.__nvLog = [];
    el.addEventListener('transitionrun', (event) => {
      const a = el
        .getAnimations()
        .find((x) => (x as CSSTransition).transitionProperty === event.propertyName);
      w.__nvLog!.push({
        prop: event.propertyName,
        dur: Number(a?.effect?.getTiming().duration ?? 0),
      });
    });
  });

  const gate = createGate();
  await page.route(/\/api\/artisans\?/, async (route) => {
    await gate.hold;
    await route.continue();
  });
  await group.getByRole('button', { name: 'Hoa cúc', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __nvLog?: { prop: string; dur: number }[] }).__nvLog ?? [],
      ),
    )
    .toEqual(expect.arrayContaining([{ prop: 'clip-path', dur: 180 }]));
  await expect(page.locator('main [data-updating="true"]')).toHaveCount(1);
  expect(
    await page.evaluate(() =>
      Boolean(document.querySelector<HTMLElement>('main [data-updating="true"]')?.inert),
    ),
  ).toBe(true);
  await expect(page.locator('main [role="status"]')).toContainText('Đang cập nhật nhà vườn');
  gate.release();
  await expect(page.locator('main [data-updating="true"]')).toHaveCount(0);
  await page.unroute(/\/api\/artisans\?/);

  // Bàn phím chuyển tức thì, không thêm transitionrun.
  const runsBeforeKb = await page.evaluate(
    () => ((window as unknown as { __nvLog?: unknown[] }).__nvLog ?? []).length,
  );
  const allBtn = group.getByRole('button', { name: 'Tất cả loại hoa', exact: true });
  await allBtn.focus();
  await page.keyboard.press('Enter');
  await expect(allBtn).toHaveAttribute('aria-pressed', 'true');
  expect(
    await page.evaluate(
      () => ((window as unknown as { __nvLog?: unknown[] }).__nvLog ?? []).length,
    ),
  ).toBe(runsBeforeKb);

  // /tin-tuc giữ danh sách khi đổi chuyên mục và /ban-do mở/đóng khay lọc có thuộc tính inert.
  await page.goto('/tin-tuc');
  await waitReady(page);
  const newsGate = createGate();
  await page.route(/\/api\/news\?/, async (route) => {
    await newsGate.hold;
    await route.continue();
  });
  await page.locator('[role="group"][aria-label="Chuyên mục"] button').nth(1).click();
  await expect(page.locator('[data-updating="true"]')).toHaveCount(1);
  newsGate.release();
  await expect(page.locator('[data-updating="true"]')).toHaveCount(0);
  await page.unroute(/\/api\/news\?/);

  await page.goto('/ban-do');
  const filterBtn = page.getByRole('button', { name: /Bộ lọc/ }).first();
  await expect(filterBtn).toBeVisible();
  await filterBtn.click();
  await expect(page.locator('[data-open="true"]')).toBeVisible();
  await filterBtn.click();
  await expect(page.locator('[data-open="true"]')).toHaveCount(0);
});
