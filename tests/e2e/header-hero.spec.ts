import { test } from './fixtures';
import { expect, type Page } from '@playwright/test';

// TK-23 (hero toàn màn hình) và TK-29 (header theo trang). Chạy một lần ở dự án chromium và tự đặt khổ.
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'chromium', 'Tự đặt khổ màn hình trong từng ca.');
});

const HEADER = 'body > div#root > header';
const header = (page: Page) => page.locator(HEADER).first();
const box = async (page: Page, selector: string) => {
  const rect = await page.locator(selector).first().boundingBox();
  expect(rect, selector).not.toBeNull();
  return rect!;
};
const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
  await page.waitForTimeout(350); // chờ chuyển 180 ms của header
};

async function lotWithJournal(request: import('@playwright/test').APIRequestContext) {
  const home = await (await request.get('/api/home')).json();
  for (const batch of home.batches) {
    const trace = await (await request.get(`/api/trace/${batch.code}`)).json();
    if (trace.milestones.length >= 4) return batch.code as string;
  }
  throw new Error('Cần một lô công khai có ít nhất bốn mốc.');
}

for (const [width, height, expanded, compact] of [
  [1440, 900, 96, 64],
  [390, 844, 80, 60],
] as const) {
  test(`header dính ở ${width} px: còn thấy sau khi cuộn 2.000 px, thu gọn ${expanded} → ${compact} px`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height });
    const lot = await lotWithJournal(request);
    for (const path of ['/', '/hoa', `/lo/${lot}`, '/tin-tuc']) {
      await page.goto(path);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
        .toBeGreaterThan(height + 200);
      await scrollTo(page, 0);
      expect((await box(page, HEADER)).height, `${path} đầu trang`).toBeGreaterThanOrEqual(
        expanded,
      );
      expect((await box(page, HEADER)).height).toBeLessThanOrEqual(expanded + 1);
      await scrollTo(page, 2000);
      await expect
        .poll(async () => (await box(page, HEADER)).height)
        .toBeLessThanOrEqual(compact + 1);
      const stuck = await box(page, HEADER);
      expect(stuck.y, `${path} sau cuộn`).toBe(0);
      expect(stuck.height).toBeGreaterThanOrEqual(compact);
      expect(stuck.height).toBeLessThanOrEqual(compact + 1);
      await expect(header(page)).toBeInViewport({ ratio: 1 });
      // Luôn có nền đặc sau khi cuộn: chữ tối trên nền trắng.
      const style = await header(page).evaluate((element) => {
        const css = getComputedStyle(element);
        return { background: css.backgroundColor, color: css.color };
      });
      expect(style.background).toBe('rgb(255, 255, 255)');
      expect(style.color).toBe('rgb(37, 30, 49)');
    }
  });

  test(`trang chủ ${width} px: header trong suốt trên ảnh, đặc sau 24 px, không ẩn khi cuộn lên xuống`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const background = () => header(page).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await background()).toBe('rgba(0, 0, 0, 0)');
    expect(await header(page).evaluate((el) => getComputedStyle(el).color)).toBe(
      'rgb(255, 255, 255)',
    );
    await scrollTo(page, 10);
    expect(await background(), 'dưới 24 px vẫn trong suốt').toBe('rgba(0, 0, 0, 0)');
    await scrollTo(page, 60);
    expect(await background()).toBe('rgb(255, 255, 255)');
    await scrollTo(page, 1500);
    await scrollTo(page, 1400); // cuộn lên không làm header biến mất hay đổi trạng thái
    expect((await box(page, HEADER)).y).toBe(0);
    await scrollTo(page, 0);
    expect(await background()).toBe('rgba(0, 0, 0, 0)');
  });
}

test('thước ngày trang lô 1.440 px nằm sát đáy header; bấm một ngày để tiêu đề chương không bị che', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const lot = await lotWithJournal(request);
  await page.goto(`/lo/${lot}`);
  const ruler = page.getByRole('navigation', { name: 'Thước ngày của lứa hoa' });
  await expect(page.getByRole('heading', { name: 'Nhật ký từ ngày đầu tiên' })).toBeVisible();
  const rulerTop = await ruler.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await scrollTo(page, rulerTop + 300);
  const head = await box(page, 'body > div#root > header');
  const rulerBox = await ruler.boundingBox();
  expect(rulerBox).not.toBeNull();
  expect(Math.round(rulerBox!.y), 'đỉnh thước = đáy header').toBe(Math.round(head.y + head.height));

  const links = ruler.locator('a[href^="#moc-"]');
  const count = await links.count();
  expect(count).toBeGreaterThanOrEqual(4);
  for (const index of [1, 3, count - 1]) {
    const link = links.nth(index);
    const id = (await link.getAttribute('href'))!.slice(1);
    await link.click();
    await page.waitForTimeout(900);
    const chapter = page.locator(`#${id}`);
    const heading = chapter.getByRole('heading').first();
    const top = (await heading.boundingBox())!.y;
    const barBottom =
      (await box(page, '[class*="ruler"]')).y + (await box(page, '[class*="ruler"]')).height;
    expect(top, `chương ${index} nằm dưới header và thước ngày`).toBeGreaterThanOrEqual(
      Math.round(barBottom) - 1,
    );
    await expect(heading).toBeInViewport({ ratio: 1 });
  }
});

test('focus bàn phím và liên kết bỏ qua không bị header che; in ẩn header; giảm chuyển động tắt chuyển tiếp', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/tin-tuc');
  await expect(page.locator('main article').first()).toBeVisible();
  await scrollTo(page, 300);
  // Tab từ đầu: mọi phần tử nhận focus phải nằm dưới đáy header.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const bottom = (await box(page, 'body > div#root > header')).height;
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el.closest('header') || el.getAttribute('href') === '#main-content') return null;
      return el.getBoundingClientRect().top;
    });
    if (focused !== null) expect(focused, `Tab lần ${i + 1}`).toBeGreaterThanOrEqual(bottom - 1);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await header(page).evaluate((el) => getComputedStyle(el).transitionDuration),
    'giảm chuyển động',
  ).toMatch(/^0s(, 0s)*$/);
  await page.emulateMedia({ media: 'print' });
  await expect(header(page)).toBeHidden();
});

test('menu di động 390 px mở đủ chiều cao trên trang đã cuộn, giữ focus trong menu và đóng bằng Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hoa');
  await expect(page.locator('main h1')).toBeVisible();
  await scrollTo(page, 1200);
  const button = page.getByRole('button', { name: /Menu/ });
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Menu điều hướng' });
  await expect(dialog).toBeVisible();
  const rect = (await dialog.boundingBox())!;
  expect(rect.y).toBe(0);
  expect(Math.round(rect.height)).toBe(844);
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('dialog')))).toBe(
      true,
    );
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});

for (const [width, height] of [
  [1280, 720],
  [1440, 900],
  [1536, 864],
  [1920, 1080],
  [390, 844],
  [360, 740],
  [768, 1024],
] as const) {
  test(`hero trang chủ ${width}×${height}: đáy hero là đáy khung nhìn, mục sau bắt đầu ngay dưới màn hình đầu`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // TK-30: thay "Tuần này ở Tây Tựu" bằng "Tháng N ở Tây Tựu".
    await expect(page.getByRole('heading', { name: /^Tháng \d+ ở Tây Tựu$/ })).toBeVisible();
    await scrollTo(page, 0);
    const hero = await box(page, 'main > section');
    expect(Math.round(hero.y)).toBe(0);
    expect(Math.round(hero.height), 'hero cao đúng bằng khung nhìn').toBe(height);
    const next = await box(page, 'main > section + div + section, main > section ~ section');
    expect(Math.round(next.y), 'mục sau bắt đầu ngay đáy hero').toBe(height);
    // Gợi ý cuộn xuống nằm trong hero và còn bấm được.
    await expect(page.getByRole('link', { name: 'Cuộn xuống' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

test('gợi ý cuộn xuống đưa tới mục kế tiếp dưới header, tĩnh khi giảm chuyển động', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const cue = page.getByRole('link', { name: 'Cuộn xuống' });
  expect(await cue.locator('svg').evaluate((el) => getComputedStyle(el).animationName)).toBe(
    'none',
  );
  await cue.click();
  await page.waitForTimeout(500);
  // Neo mở bộ sưu tập theo mùa ngay dưới cảnh làng hoa.
  const nextTitle = page.locator('#hoa-theo-mua h2');
  await expect(nextTitle).toBeInViewport({ ratio: 1 });
  const title = (await nextTitle.boundingBox())!;
  const head = await box(page, 'body > div#root > header');
  expect(title.y).toBeGreaterThanOrEqual(head.height);
});

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [768, 1024],
] as const) {
  test(`S-5: tem lô ở ${width}×${height} nằm hoàn toàn dưới header và không chạm vòng trong ở 390 px`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height });
    const lot = await lotWithJournal(request);
    await page.goto(`/lo/${lot}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await scrollTo(page, 0);
    const head = await box(page, HEADER);
    const stamp = await box(page, 'main header span:has(> strong)');
    expect(stamp.y, `${width} px: tem dưới header`).toBeGreaterThanOrEqual(
      head.y + head.height - 1,
    );

    if (width <= 390) {
      // P-4: mọi dòng trong tem hero nhỏ phải nằm trong vòng và địa danh không xuống dòng.
      const dimensions = await page.locator('main header span:has(> strong)').evaluate((el) => {
        const stamp = el.getBoundingClientRect();
        const x = stamp.left + stamp.width / 2;
        const y = stamp.top + stamp.height / 2;
        const radius = stamp.width / 2 + parseFloat(getComputedStyle(el).outlineOffset);
        const clearance = [...el.children].map((part) => {
          const rect = part.getBoundingClientRect();
          const dx = Math.max(Math.abs(rect.left - x), Math.abs(rect.right - x));
          const dy = Math.max(Math.abs(rect.top - y), Math.abs(rect.bottom - y));
          return radius - Math.hypot(dx, dy);
        });
        return { clearance, placeHeight: el.firstElementChild!.getBoundingClientRect().height };
      });
      expect(dimensions.placeHeight).toBeLessThan(25);
      expect(Math.min(...dimensions.clearance)).toBeGreaterThan(0);
    }

    if (width === 390) {
      await page.goto('/');
      // Kiểm tra tem nhỏ `.sm` (108 px ở 390 px, S-14) trong dải "Theo một lứa hoa".
      const smallStamp = page.locator('main a[href^="/lo/"] span:has(> strong)').first();
      await smallStamp.scrollIntoViewIfNeeded();
      await expect(smallStamp).toBeVisible();
      const metrics = await smallStamp.evaluate((el) => {
        const strong = el.querySelector('strong')!;
        const s = el.getBoundingClientRect();
        const t = strong.getBoundingClientRect();
        const offset = Math.abs(parseFloat(getComputedStyle(el).outlineOffset) || 5);
        const radius = s.width / 2 - offset - 1;
        const dx = Math.max(
          Math.abs(t.left - (s.left + s.width / 2)),
          Math.abs(t.right - (s.left + s.width / 2)),
        );
        const dy = Math.max(
          Math.abs(t.top - (s.top + s.height / 2)),
          Math.abs(t.bottom - (s.top + s.height / 2)),
        );
        return { outer: s.width, clearance: radius - Math.hypot(dx, dy) };
      });
      expect(metrics.outer).toBeGreaterThanOrEqual(104);
      expect(metrics.clearance, 'chữ mã lô nằm gọn trong vòng nét đứt').toBeGreaterThan(2);
    }
  });
}

test('S-8: hộp chọn loại hoa bấm được bằng bàn phím và không tràn ở 320–1.440 px', async ({
  page,
  request,
}) => {
  const categories = await (await request.get('/api/categories')).json();
  for (const width of [320, 390, 1280, 1440]) {
    await page.setViewportSize({ width, height: width < 390 ? 680 : 900 });
    await page.goto('/hoa');
    const trigger = page.getByRole('button', { name: 'Loại hoa', exact: true });
    await trigger.press('Enter');
    const modal = page.getByRole('dialog', { name: 'Chọn loại hoa' });
    const chips = modal.getByRole('group', { name: 'Loại hoa' });
    await expect(chips.getByRole('button')).toHaveCount(categories.length + 1);
    await expect(chips.getByRole('button', { pressed: true })).toHaveText('Tất cả loại hoa');
    const end = chips.getByRole('button', { name: 'Hoa khác', exact: true });
    await end.focus();
    await expect(end).toBeInViewport({ ratio: 1 });
    expect(await chips.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});
test('S-8: các loại hoa xuống dòng ở 1.280/1.440 px và cuộn ngang có mép mờ ở 390 px trên /nha-vuon', async ({
  page,
}) => {
  {
    const path = '/nha-vuon';
    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const chips = page.getByRole('group', { name: 'Loại hoa' });
      await expect(chips.getByRole('button', { name: 'Hoa khác', exact: true })).toBeVisible();
      const state = await chips.evaluate((el) => {
        const style = getComputedStyle(el);
        const last = el.querySelector('button:last-of-type')!.getBoundingClientRect();
        const wrap = el.getBoundingClientRect();
        return {
          flexWrap: style.flexWrap,
          overflow: el.scrollWidth - el.clientWidth,
          lastVisibleRight: last.right <= wrap.right + 1,
        };
      });
      expect(state.flexWrap, `${path} ${width}`).toBe('wrap');
      expect(state.overflow, `${path} ${width}`).toBeLessThanOrEqual(1);
      expect(state.lastVisibleRight, `${path} ${width}`).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const chips = page.getByRole('group', { name: 'Loại hoa' });
    await expect(chips.getByRole('button', { name: 'Tất cả loại hoa', exact: true })).toBeVisible();
    const mobile = await chips.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        scrollDiff: el.scrollWidth - el.clientWidth,
        mask: style.maskImage || style.webkitMaskImage,
      };
    });
    expect(mobile.scrollDiff, `${path} 390 scroll`).toBeGreaterThan(40);
    expect(mobile.mask, `${path} 390 fade`).toContain('linear-gradient');
  }
});

test('S-12: trang xác thực ẩn menu chính, chỉ giữ thương hiệu, Về trang chủ và hành động xác thực', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ['/dang-nhap', '/dang-ky', '/dang-ky/nha-vuon']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator(`${HEADER} nav`)).toHaveCount(0);
    await expect(page.locator(HEADER).getByRole('link', { name: 'Về trang chủ' })).toBeVisible();
  }
});

test('trang có ảnh mở đầu mà không tải được mã trang: header đặc, lỗi nằm dưới header', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/hoa');
  await expect(page.locator('main h1')).toBeVisible();
  await page.route(/\/assets\/village-page-[^/]+\.js$/, (route) => route.abort());
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Làng Tây Tựu' })
    .click();
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();
  await expect
    .poll(() => header(page).evaluate((el) => getComputedStyle(el).backgroundColor))
    .toBe('rgb(255, 255, 255)');
  const head = await box(page, HEADER);
  expect((await alert.boundingBox())!.y).toBeGreaterThanOrEqual(head.height - 1);
});

test('thanh đầu trang không bị lệch ngang hay đổi chiều cao khi chuyển giữa trang có và không có thanh cuộn', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/hoa');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const measure = async () => {
    const head = await box(page, HEADER);
    const brand = await page.locator(`${HEADER} a`).first().boundingBox();
    expect(brand).not.toBeNull();
    return {
      headerWidth: Math.round(head.width),
      headerHeight: Math.round(head.height),
      brandX: Math.round(brand!.x),
      brandY: Math.round(brand!.y),
    };
  };
  const baseline = await measure();
  for (const path of ['/ban-do', '/tra-cuu', '/dang-nhap', '/gio-hang']) {
    await page.goto(path);
    await expect(page.locator(HEADER)).toBeVisible();
    const current = await measure();
    expect(current, `lệch topbar tại ${path}`).toEqual(baseline);
  }
});
