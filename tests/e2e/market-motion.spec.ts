import { expect, test } from '@playwright/test';

const CHANNEL_GROUP = 'Chọn nhanh kênh mua';
const PRICE_RE = /\d[\d.]*\s*đ/;

test('thanh chọn kênh lướt một nền tím hai chiều, không lệch nhãn, tức thì ở URL/bàn phím/reduce và hỗ trợ forced-colors', async ({
  page,
}) => {
  await page.goto('/hoa?kenh=wholesale');
  await expect(page.locator('main article').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const group = page.getByRole('group', { name: CHANNEL_GROUP });
  await expect(group.getByRole('button')).toHaveCount(4);
  await expect(group.getByRole('button', { name: 'Mua sỉ', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  const init = await group.evaluate((el) => {
    const btns = [...el.querySelectorAll('button')];
    const overlay = el.querySelector<HTMLElement>('[aria-hidden="true"]')!;
    const spans = [...overlay.querySelectorAll('span')];
    const log = {
      runs: [] as { prop: string; dur: number }[],
      ends: [] as string[],
      cancels: 0,
    };
    (window as unknown as { __clipLog: typeof log }).__clipLog = log;
    overlay.addEventListener('transitionrun', (ev) => {
      const a = overlay
        .getAnimations()
        .find((x) => (x as CSSTransition).transitionProperty === ev.propertyName);
      log.runs.push({ prop: ev.propertyName, dur: Number(a?.effect?.getTiming().duration ?? 0) });
    });
    overlay.addEventListener('transitionend', (ev) => log.ends.push(ev.propertyName));
    overlay.addEventListener('transitioncancel', () => (log.cancels += 1));
    const maxAlign = Math.max(
      ...btns.map((b, i) => {
        const br = b.getBoundingClientRect();
        const sr = spans[i]!.getBoundingClientRect();
        return Math.max(
          Math.abs(br.left - sr.left),
          Math.abs(br.top - sr.top),
          Math.abs(br.width - sr.width),
          Math.abs(br.height - sr.height),
        );
      }),
    );
    return {
      interactive: overlay.querySelectorAll('button,a,input,[tabindex]').length,
      maxAlign,
      anims: overlay.getAnimations().length,
      boxes: btns.map((b) => ({
        l: b.getBoundingClientRect().left,
        w: b.getBoundingClientRect().width,
      })),
    };
  });
  expect(init.interactive).toBe(0);
  expect(init.maxAlign).toBeLessThanOrEqual(0.5);
  expect(init.anims).toBe(0);

  // Lần chọn đơn (Mua sỉ -> Tất cả): chạy đủ 180ms và kết thúc bằng transitionend.
  await group.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const l = (
          window as unknown as {
            __clipLog: { runs: { prop: string; dur: number }[]; ends: string[]; cancels: number };
          }
        ).__clipLog;
        return { runs: l.runs.length, ends: l.ends.length };
      }),
    )
    .toEqual({ runs: 1, ends: 1 });

  // Đảo hướng khi bấm nhanh (Tất cả -> Hộp mẫu -> Mua lẻ): giữ transition ở giữa nhịp bằng
  // getAnimations()/pause() để đảm bảo transitioncancel luôn xảy ra cả khi máy chậm, rồi chờ
  // lượt click thứ ba chạy xong transitionend trước khi bước sang kiểm tra bàn phím.
  await group.getByRole('button', { name: 'Hộp mẫu', exact: true }).click();
  await expect
    .poll(() =>
      group.evaluate((el) => {
        const overlay = el.querySelector<HTMLElement>('[aria-hidden="true"]')!;
        const anim = overlay
          .getAnimations()
          .find((a) => (a as CSSTransition).transitionProperty === 'clip-path');
        if (!anim) return false;
        anim.pause();
        anim.currentTime = 60;
        return true;
      }),
    )
    .toBe(true);
  await group.getByRole('button', { name: 'Mua lẻ', exact: true }).click();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const l = (
          window as unknown as {
            __clipLog: { runs: { prop: string; dur: number }[]; ends: string[]; cancels: number };
          }
        ).__clipLog;
        return { runs: l.runs.length, ends: l.ends.length, cancels: l.cancels };
      }),
    )
    .toEqual({ runs: 3, ends: 2, cancels: 1 });

  const log = await page.evaluate(
    () =>
      (
        window as unknown as {
          __clipLog: { runs: { prop: string; dur: number }[]; ends: string[]; cancels: number };
        }
      ).__clipLog,
  );
  expect(log.runs.length).toBe(3);
  expect(log.runs.every((r) => r.prop === 'clip-path' && r.dur === 180)).toBe(true);
  expect(log.ends).toEqual(['clip-path', 'clip-path']);
  expect(log.cancels).toBeGreaterThanOrEqual(1);

  const afterBoxes = await group.evaluate((el) =>
    [...el.querySelectorAll('button')].map((b) => ({
      l: b.getBoundingClientRect().left,
      w: b.getBoundingClientRect().width,
    })),
  );
  afterBoxes.forEach((box, i) => {
    expect(Math.abs(box.l - init.boxes[i]!.l)).toBeLessThan(0.5);
    expect(Math.abs(box.w - init.boxes[i]!.w)).toBeLessThan(0.5);
  });

  // Bàn phím & reduced motion: không thêm transitionrun; tiêu điểm rõ; forced-colors ẩn lớp clip.
  const runsBeforeKb = log.runs.length;
  const allBtn = group.getByRole('button', { name: 'Tất cả', exact: true });
  await allBtn.focus();
  await page.keyboard.press('Enter');
  await expect(allBtn).toHaveAttribute('aria-pressed', 'true');
  const kb = await page.evaluate(() => {
    const a = document.activeElement as HTMLElement;
    return {
      runs: (window as unknown as { __clipLog: { runs: unknown[] } }).__clipLog.runs.length,
      outline: getComputedStyle(a).outlineStyle,
      width: parseFloat(getComputedStyle(a).outlineWidth),
    };
  });
  expect(kb.runs).toBe(runsBeforeKb);
  expect(kb.outline).not.toBe('none');
  expect(kb.width).toBeGreaterThanOrEqual(2);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await group.getByRole('button', { name: 'Hộp mẫu', exact: true }).click();
  expect(
    await page.evaluate(
      () => (window as unknown as { __clipLog: { runs: unknown[] } }).__clipLog.runs.length,
    ),
  ).toBe(runsBeforeKb);

  await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'active' });
  const forced = await group.evaluate((el) => ({
    overlay: getComputedStyle(el.querySelector('[aria-hidden="true"]')!).display,
    outline: getComputedStyle(el.querySelector('button[aria-pressed="true"]')!).outlineStyle,
  }));
  expect(forced.overlay).toBe('none');
  expect(forced.outline).not.toBe('none');
});

test('lọc Chợ hoa giữ khung và ảnh khi chờ mạng, ẩn giá cũ, đúng kênh cuối, ổn định lưới mua sỉ, paging, Back, rỗng và lỗi', async ({
  page,
}) => {
  let held: { match: (u: URL) => boolean; promise: Promise<void> } | null = null;
  let failSample = false;
  const holdNext = (match: (u: URL) => boolean) => {
    let release!: () => void;
    held = { match, promise: new Promise<void>((r) => (release = r)) };
    return release;
  };

  await page.route('**/api/products*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('channel') === 'sample' && failSample) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{"message":"Lỗi"}',
      });
      return;
    }
    if (held?.match(url)) {
      const wait = held.promise;
      held = null;
      await wait;
    }
    await route.continue();
  });

  await page.goto('/hoa');
  await expect(page.locator('main article')).toHaveCount(24);
  await page.evaluate(() => document.fonts.ready);

  const initialRow = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('main article')];
    const w = window as unknown as { __img?: Element | null; __slug?: string };
    w.__img = cards[0]?.querySelector('img');
    w.__slug =
      cards[0]?.querySelector<HTMLAnchorElement>('a[href^="/hoa/"]')?.getAttribute('href') ?? '';
    return cards.slice(0, 3).map((c) => {
      const r = c.getBoundingClientRect();
      return { left: Math.round(r.left), width: Math.round(r.width) };
    });
  });
  const initialImgTops = await page.evaluate(() =>
    [...document.querySelectorAll('main article')].slice(0, 6).map((c) => {
      const r = c.querySelector('img')?.getBoundingClientRect();
      return r ? r.top : null;
    }),
  );

  const group = page.getByRole('group', { name: CHANNEL_GROUP });
  const releaseRetail = holdNext((u) => u.searchParams.get('channel') === 'retail');
  await group.getByRole('button', { name: 'Mua lẻ', exact: true }).click();
  const updating = page.locator('main [data-updating="true"]');
  await expect(updating).toBeVisible();
  expect(
    await updating.evaluate((col) => ({
      inert: (col as HTMLElement).inert,
      busy: col.getAttribute('aria-busy'),
      price: /\d[\d.]*\s*đ/.test(col.textContent ?? ''),
      buttons: col.querySelectorAll('button').length,
      footerVis:
        (document.querySelector('footer')?.getBoundingClientRect().top ?? 9999) < innerHeight,
    })),
  ).toEqual({ inert: true, busy: 'true', price: false, buttons: 0, footerVis: false });
  const staleImgTops = await page.evaluate(() =>
    [...document.querySelectorAll('main article')].slice(0, 6).map((c) => {
      const r = c.querySelector('img')?.getBoundingClientRect();
      return r ? r.top : null;
    }),
  );
  staleImgTops.forEach((top, i) => {
    expect(top).not.toBeNull();
    expect(Math.abs(top! - initialImgTops[i]!)).toBeLessThanOrEqual(0.5);
  });
  await expect(page.locator('main p[role="status"]')).toContainText('Đang cập nhật');
  releaseRetail();
  await expect(updating).toHaveCount(0);

  const kept = await page.evaluate(() => {
    const card = document.querySelector('main article');
    const w = window as unknown as { __img?: Element | null; __slug?: string };
    const href =
      card?.querySelector<HTMLAnchorElement>('a[href^="/hoa/"]')?.getAttribute('href') ?? '';
    return {
      sameSlug: href.split('?')[0] === (w.__slug ?? '').split('?')[0],
      sameImg: card?.querySelector('img') === w.__img,
      hasPrice: /\d[\d.]*\s*đ/.test(card?.textContent ?? ''),
    };
  });
  expect(kept.hasPrice).toBe(true);
  if (kept.sameSlug) expect(kept.sameImg).toBe(true);

  // Quay về "Tất cả" để kiểm tra phân trang ổn định cả trên CSDL E2E gốc (kênh Mua lẻ có thể <= 24 mục).
  await group.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await expect(page).not.toHaveURL(/kenh=/);
  await expect(updating).toHaveCount(0);

  const releasePage2 = holdNext((u) => u.searchParams.get('page') === '2');
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
  await expect(updating).toBeVisible();
  expect(
    await page.evaluate(() =>
      Boolean(document.querySelector('main nav[aria-label="Phân trang"]')?.closest('[inert]')),
    ),
  ).toBe(true);
  releasePage2();
  const status = page.locator('main p[role="status"]');
  await expect(status).toContainText('Trang 2');
  await expect(status).toBeFocused();

  const releaseSlowWholesale = holdNext((u) => u.searchParams.get('channel') === 'wholesale');
  await group.getByRole('button', { name: 'Mua sỉ', exact: true }).click();
  await expect(updating).toBeVisible();
  await group.getByRole('button', { name: 'Hộp mẫu', exact: true }).click();
  await expect(page.locator('main [data-channel="sample"]')).toBeVisible();
  releaseSlowWholesale();
  await expect(page).toHaveURL(/kenh=sample/);
  expect(PRICE_RE.test((await page.locator('main article').first().textContent()) ?? '')).toBe(
    true,
  );

  await group.getByRole('button', { name: 'Mua sỉ', exact: true }).click();
  await expect(page.locator('main [data-channel="wholesale"]')).toBeVisible();
  await expect(updating).toHaveCount(0);
  const ws = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('main article')];
    return {
      w: innerWidth,
      row: cards.slice(0, 3).map((c) => {
        const r = c.getBoundingClientRect();
        return { left: Math.round(r.left), width: Math.round(r.width) };
      }),
      note: cards[0]?.textContent?.includes('Giá sỉ tham khảo') ?? false,
      add: cards.some((c) => c.querySelector('button[aria-label="Thêm vào giỏ"]')),
    };
  });
  expect(ws.note).toBe(true);
  expect(ws.add).toBe(false);
  if (ws.w >= 1080 && ws.w <= 1679) expect(ws.row).toEqual(initialRow);

  await page.goBack();
  await expect(page).toHaveURL(/kenh=sample/);
  const search = page.getByRole('searchbox', { name: 'Tìm hoa' });
  await search.fill('khong-co-hoa-nao-99999');
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: 'Chưa tìm thấy hoa phù hợp' })).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(page.locator('main article').first()).toBeVisible();

  failSample = true;
  await group.getByRole('button', { name: 'Hộp mẫu', exact: true }).click();
  await page.getByRole('combobox', { name: 'Thứ tự hiển thị' }).selectOption('price_asc');
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toBeVisible({
    timeout: 10_000,
  });
  failSample = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.locator('main article').first()).toBeVisible();
});

test('trang chủ dừng img.animate 420ms khi bàn phím nhưng giữ crossfade cho con trỏ', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls: number[] = [];
    (window as unknown as { __imgAnimCalls: number[] }).__imgAnimCalls = calls;
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.tagName === 'IMG') {
        const t = args[1];
        calls.push(typeof t === 'number' ? t : Number(t?.duration));
      }
      return orig.apply(this, args);
    };
  });

  await page.goto('/');
  const reel = page.getByRole('group', { name: 'Xem cảnh làng hoa theo giờ' });
  const compact = page.viewportSize()!.width <= 980;
  const night = reel.getByRole('button', {
    name: compact ? '03:00 Chợ đêm' : '03:00 Chợ hoa đêm Tây Tựu',
    exact: true,
  });
  await night.focus();
  await page.keyboard.press('Enter');
  const nightImg = page.getByRole('img', { name: 'Chợ hoa đêm Tây Tựu', exact: true });
  await expect
    .poll(() => nightImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);
  expect(
    await page.evaluate(() => (window as unknown as { __imgAnimCalls: number[] }).__imgAnimCalls),
  ).toEqual([]);

  await reel
    .getByRole('button', {
      name: compact ? '05:30 Cắt hoa' : '05:30 Cắt hoa sương sớm',
      exact: true,
    })
    .click();
  const dawnImg = page.getByRole('img', { name: /Cắt hoa sương sớm ở Tây Tựu/ });
  await expect
    .poll(() => dawnImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __imgAnimCalls: number[] }).__imgAnimCalls),
    )
    .toEqual([420]);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await reel
    .getByRole('button', {
      name: compact ? '08:00 Đóng bó' : '08:00 Đóng bó giấy kraft',
      exact: true,
    })
    .click();
  const packImg = page.getByRole('img', { name: /Đóng bó giấy kraft ở Tây Tựu/ });
  await expect
    .poll(() => packImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);
  expect(
    await page.evaluate(() => (window as unknown as { __imgAnimCalls: number[] }).__imgAnimCalls),
  ).toEqual([420]);
});
