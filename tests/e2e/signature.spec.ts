import { test } from './fixtures';
import { expect, type APIRequestContext } from '@playwright/test';

async function signatureBatch(request: APIRequestContext) {
  const catalogue = await (await request.get('/api/products?artisan=vuon-cuc-ong-lam')).json();
  for (const { slug } of catalogue.items) {
    const product = await (await request.get('/api/products/' + slug)).json();
    const batch = product.batches.find(({ code }: { code: string }) => code.endsWith('-0001'));
    if (batch) return batch as { code: string };
  }
  throw new Error('Cần lô demo có tem 0001 và nhật ký đầy đủ để kiểm TK-27/TK-34.');
}

test('hai trang chữ ký: lịch mùa, bàn phím thước ngày, QR và reduced motion', async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const home = await (await request.get('/api/home')).json();
  await page.goto('/');
  const hero = page.locator('main > section').first();
  await expect(hero.locator(':scope > picture img')).toHaveAttribute('fetchpriority', 'high');
  await expect(hero.locator('img[fetchpriority=high]')).toHaveCount(1);
  const reel = hero.getByRole('group', { name: 'Xem cảnh làng hoa theo giờ' });
  await expect(reel.getByRole('button')).toHaveCount(4);
  await expect(reel.getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(reel.locator('img')).toHaveCount(0);
  const scenes = [
    ['03:00', 'Chợ đêm', 'Chợ hoa đêm Tây Tựu', 'Chợ hoa đêm Tây Tựu'],
    ['05:30', 'Cắt hoa', 'Cắt hoa sương sớm', 'Cắt hoa sương sớm ở Tây Tựu'],
    ['08:00', 'Đóng bó', 'Đóng bó giấy kraft', 'Đóng bó giấy kraft ở Tây Tựu'],
    ['18:30', 'Lên đèn', 'Lên đèn trên ruộng cúc', 'Lên đèn trên ruộng cúc ở Tây Tựu'],
  ] as const;
  for (const [time, compact, full, alt] of scenes) {
    const label = time + ' ' + (page.viewportSize()!.width <= 980 ? compact : full);
    const button = reel.getByRole('button', { name: label, exact: true });
    await expect(button).toHaveAttribute('title', full);
    await button.press('Enter');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(reel.getByRole('button', { pressed: true })).toHaveCount(1);
    const photo = hero.getByRole('img', { name: alt, exact: true });
    await expect(photo).toHaveAttribute('fetchpriority', 'high');
    await expect
      .poll(() => photo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
      .toBe(true);
  }
  const heroPreloads = page.locator('head link[rel="preload"][as="image"]');
  await expect(heroPreloads).toHaveCount(2);
  await expect(heroPreloads.first()).toHaveAttribute('imagesizes', '100vw');
  const criticalFonts = page.locator('head link[rel="preload"][as="font"][crossorigin]');
  await expect(criticalFonts).toHaveCount(2);
  await expect(criticalFonts.and(page.locator('[href*="Fraunces-Soft"]'))).toHaveCount(1);
  await expect(criticalFonts.and(page.locator('[href*="BeVietnamPro-Regular"]'))).toHaveCount(1);
  // TK-39: vùng mùa hoa có dải chọn tháng bằng bàn phím, giữ câu số liệu và nhóm theo mùa.
  const seasonRegion = page.getByRole('region', {
    name: `Mùa hoa tháng ${home.seasonal.month}`,
    exact: true,
  });
  await expect(
    page.getByRole('heading', { name: `Tháng ${home.seasonal.month} ở Tây Tựu`, exact: true }),
  ).toBeVisible();
  await expect(seasonRegion).toBeVisible();
  await expect(seasonRegion.getByRole('table')).toHaveCount(0);
  await expect(seasonRegion).not.toContainText('Hoa khác');
  expect(
    await hero.evaluate(
      (el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
    ),
  ).toBe(0);
  const batch = await signatureBatch(request);
  const trace = await (await request.get(`/api/trace/${batch.code}`)).json();
  await page.goto(`/lo/${batch.code}`);
  await expect(heroPreloads).toHaveCount(0);
  // TK-27: h1 là loài và giống; lứa nằm trên làm dòng phụ, quy cách nằm trong danh sách thông tin.
  const title = trace.name
    .replace(/\s+lứa tháng \d{1,2}\/\d{4}$/, '')
    .replace(/\s+(cắt cành|bó tại vườn|bó|chậu|cây giống)(\s.*)?$/, '');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(
    page.locator('header').filter({ has: page.getByRole('heading', { level: 1 }) }),
  ).toContainText(/Lứa tháng\s+\d{1,2}\/\d{4}/);
  await expect(page.getByText('Quy cách', { exact: true })).toBeVisible();
  await expect(criticalFonts).toHaveCount(2);
  await expect(criticalFonts.and(page.locator('[href*="Fraunces-Soft"]'))).toHaveCount(1);
  await expect(criticalFonts.and(page.locator('[href*="BeVietnamPro-Regular"]'))).toHaveCount(1);
  await expect(page.locator('ol > li')).toHaveCount(trace.milestones.length);
  const ruler = page.getByRole('navigation', { name: 'Thước ngày của lứa hoa' });
  const last = ruler.getByRole('link').last();
  await last.focus();
  await page.keyboard.press('Enter');
  const chapter = page.locator(`#moc-${trace.milestones.at(-1).id}`);
  await expect(chapter).toBeFocused();
  await expect(chapter).toBeInViewport();
  await expect(page.getByRole('button', { name: 'In tem lô' })).toBeEnabled();
  const qr = page.getByRole('img', { name: `Mã QR mở nhật ký lô ${batch.code}` });
  expect(
    await qr.evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      const bytes = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      return [...bytes].some((value, i) => i % 4 === 0 && value === 0);
    }),
  ).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(qr).toBeVisible();
  await expect(page.getByRole('heading', { name: trace.name, exact: true })).not.toBeVisible();
  await expect(page.locator('body > #root > header')).not.toBeVisible();
});

test('TK-39: trang chủ 390 px có lịch 12 tháng và ảnh loài, liên kết câu số liệu và không hiển thị trạng thái nội bộ', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const home = await (await request.get('/api/home')).json();
  await page.goto('/');
  const month = home.seasonal.month;
  const region = page.getByRole('region', { name: `Mùa hoa tháng ${month}`, exact: true });
  await expect(region).toBeVisible();
  const nextMonth = (month % 12) + 1;
  const previousMonth = ((month + 10) % 12) + 1;
  const eligible = home.seasonCalendar.filter(
    (entry: { slug: string; months: number[] }) =>
      entry.slug !== 'hoa-khac' && entry.months.length > 0,
  );
  const active = eligible.filter((entry: { months: number[] }) => entry.months.includes(month));
  const expectedGroups = [
    ['Đang rộ', (months: number[]) => months.includes(previousMonth) && months.includes(nextMonth)],
    [
      'Bắt đầu vào mùa',
      (months: number[]) => !months.includes(previousMonth) && months.includes(nextMonth),
    ],
    ['Cuối mùa', (months: number[]) => !months.includes(nextMonth)],
  ] as const;
  for (const [name, matches] of expectedGroups) {
    await expect(region.getByRole('heading', { name, exact: true })).toHaveCount(
      active.some(({ months }: { months: number[] }) => matches(months)) ? 1 : 0,
    );
  }
  await expect(region.locator('ul a')).toHaveCount(active.length);
  await expect(region.locator('ul picture img')).toHaveCount(active.length);
  await expect(page.getByRole('radio')).toHaveCount(12);
  const selected = page.getByRole('radio', { name: `Tháng ${month}`, exact: true });
  await expect(selected).toBeChecked();
  await selected.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: `Tháng ${nextMonth}`, exact: true })).toBeChecked();
  await expect(
    page.getByRole('region', { name: `Mùa hoa tháng ${nextMonth}`, exact: true }),
  ).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(region).not.toContainText('Hoa khác');
  const firstRow = region.locator('ul a').first();
  const [regionBox, rowBox] = await Promise.all([region.boundingBox(), firstRow.boundingBox()]);
  expect(regionBox && rowBox).toBeTruthy();
  expect(rowBox!.x).toBeGreaterThanOrEqual(regionBox!.x);
  expect(rowBox!.x + rowBox!.width).toBeLessThanOrEqual(regionBox!.x + regionBox!.width + 1);
  const harvest = page.getByRole('link', { name: /lứa sắp cắt trong hai tuần tới/ });
  await expect(harvest).toContainText(String(home.fieldStatus.harvestSoon));
  await harvest.focus();
  await expect(harvest).toBeFocused();
  await expect(page.locator('main')).not.toContainText('Đã công bố');
  const firstHref = await firstRow.getAttribute('href');
  const links = new URL(firstHref!, 'http://localhost').searchParams;
  const firstSlug = links.get('phan-loai')!;
  const expectedName = eligible.find((e: { slug: string }) => e.slug === firstSlug)!.name;
  await firstRow.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/hoa?phan-loai=${firstSlug}&thang=${links.get('thang')}`);
  const trigger = page.getByRole('button', { name: expectedName, exact: true });
  await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  await trigger.press('Enter');
  const types = page.getByRole('dialog', { name: 'Chọn loại hoa' });
  await expect(types.getByRole('button', { pressed: true })).toHaveText(expectedName);
  await page.keyboard.press('Escape');
  await expect(types).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('trang chủ giữ ảnh mở đầu khi API lỗi và tải lại được dữ liệu thật', async ({ page }) => {
  let blocked = true;
  await page.route('**/api/home', (route) => (blocked ? route.abort() : route.continue()));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Đêm thắp đèn.Ngày nở hoa.');
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toBeVisible();
  blocked = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  // TK-30: khối mở đầu sau hero là "Tháng N ở Tây Tựu".
  await expect(page.getByRole('heading', { name: /^Tháng \d+ ở Tây Tựu$/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toHaveCount(0);
});

test('trang lô 1.440 px: thước ngày gọn, hết dính sau nhật ký, aria-current cập nhật khi cuộn và có điểm Hôm nay ở lứa đang lớn', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const home = await (await request.get('/api/home')).json();
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );
  let growingTrace = null;
  for (const batch of home.batches) {
    const trace = await (await request.get(`/api/trace/${batch.code}`)).json();
    if (
      trace.status === 'published' &&
      trace.expectedHarvestOn >= today &&
      trace.milestones.length >= 4
    ) {
      growingTrace = trace;
      break;
    }
  }
  if (!growingTrace) {
    const products = await (await request.get('/api/products?pageSize=24')).json();
    for (const item of products.items) {
      const detail = await (await request.get(`/api/products/${item.slug}`)).json();
      for (const batch of detail.batches) {
        const trace = await (await request.get(`/api/trace/${batch.code}`)).json();
        if (
          trace.status === 'published' &&
          trace.expectedHarvestOn &&
          trace.expectedHarvestOn >= today &&
          trace.milestones.length >= 4
        ) {
          growingTrace = trace;
          break;
        }
      }
      if (growingTrace) break;
    }
  }
  expect(growingTrace, 'Cần ít nhất một lứa đang lớn trong dữ liệu demo').toBeTruthy();

  await page.goto(`/lo/${growingTrace.code}`);
  await expect(page.locator('main')).not.toContainText('Đã công bố');

  const ruler = page.getByRole('navigation', { name: 'Thước ngày của lứa hoa' });
  await expect(ruler).toBeVisible();
  await expect(ruler).toContainText('Hôm nay');
  await expect(ruler).toContainText('Dự kiến thu');

  // TK-34: nhãn tên công đoạn trên thước ngày xuống dòng đầy đủ không cắt "…", chiều cao gọn.
  const rulerBoxInitial = await ruler.boundingBox();
  expect(rulerBoxInitial).toBeTruthy();
  expect(rulerBoxInitial!.height).toBeLessThanOrEqual(140);
  const truncatedLabels = await ruler
    .locator('small')
    .evaluateAll(
      (nodes) =>
        nodes.filter(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === 'ellipsis',
        ).length,
    );
  expect(truncatedLabels).toBe(0);

  // Cuộn qua chương đầu và một chương sau để kiểm tra aria-current="step" cập nhật theo IntersectionObserver.
  const links = ruler.getByRole('link');
  await expect(links.first()).toHaveAttribute('aria-current', 'step');

  const targetIndex = Math.min(3, growingTrace.milestones.length - 1);
  const targetChapter = page.locator(`#moc-${growingTrace.milestones[targetIndex].id}`);
  await targetChapter.evaluate((el) => {
    const top = el.getBoundingClientRect().top + window.scrollY - 120;
    window.scrollTo({ top, behavior: 'auto' });
  });
  await expect(links.nth(targetIndex)).toHaveAttribute('aria-current', 'step');
  await expect(links.first()).not.toHaveAttribute('aria-current', 'step');

  // Khi đang ở trong nhật ký, thước ngày dính ở đầu khung nhìn.
  await page.waitForTimeout(350); // chờ header thu gọn xong (chuyển 180 ms)
  const stickyBox = await ruler.boundingBox();
  expect(stickyBox).toBeTruthy();
  // TK-29: thước ngày dính ngay dưới header đã thu gọn (64 px), không còn ở mép trên khung nhìn.
  const headerBox = await page.locator('body > div#root > header').boundingBox();
  expect(Math.round(stickyBox!.y)).toBe(Math.round(headerBox!.y + headerBox!.height));

  // TK-33: "Giữ lại câu chuyện lứa hoa" → "Tem lô và mã QR".
  const endHeading = page.getByRole('heading', { name: 'Tem lô và mã QR' });
  await endHeading.scrollIntoViewIfNeeded();
  const afterJournalBox = await ruler.boundingBox();
  expect(afterJournalBox).toBeTruthy();
  expect(afterJournalBox!.y).toBeLessThan(headerBox!.height);
});

test('trang lô 390 px: thước ngày nằm giữa tiêu đề nhật ký và chương đầu, không dính', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const batch = await signatureBatch(request);
  await page.goto(`/lo/${batch.code}`);

  const ruler = page.getByRole('navigation', { name: 'Thước ngày của lứa hoa' });
  await expect(ruler).toBeVisible();
  expect(await ruler.evaluate((el) => getComputedStyle(el).position)).not.toBe('sticky');

  const heading = page.getByRole('heading', { name: 'Nhật ký từ ngày đầu tiên' });
  const firstChapter = page.locator('[data-milestone-id]').first();
  const headingBox = await heading.boundingBox();
  const rulerBox = await ruler.boundingBox();
  const chapterBox = await firstChapter.boundingBox();
  expect(headingBox).toBeTruthy();
  expect(rulerBox).toBeTruthy();
  expect(chapterBox).toBeTruthy();
  expect(headingBox!.y + headingBox!.height).toBeLessThanOrEqual(rulerBox!.y);
  expect(rulerBox!.y + rulerBox!.height).toBeLessThanOrEqual(chapterBox!.y);
  expect(await ruler.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

  // TK-33: "Giữ lại câu chuyện lứa hoa" → "Tem lô và mã QR".
  await page.getByRole('heading', { name: 'Tem lô và mã QR' }).scrollIntoViewIfNeeded();
  const box = await ruler.boundingBox();
  expect(box).toBeTruthy();
  expect(box!.y).toBeLessThan(0);
});
