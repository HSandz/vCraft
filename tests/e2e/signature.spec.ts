import { test } from './fixtures';
import { expect, type APIRequestContext } from '@playwright/test';

// Mỗi họ phông chia hai tệp (Latin và dấu tiếng Việt); mọi trang đều cần đủ bốn tệp.
const criticalFontFiles = [
  'MomoTrustSans-Latin',
  'MomoTrustSans-Vietnamese',
  'Phudu-Latin',
  'Phudu-Vietnamese',
];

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
  await expect(criticalFonts).toHaveCount(4);
  for (const file of criticalFontFiles)
    await expect(criticalFonts.and(page.locator(`[href*="${file}"]`))).toHaveCount(1);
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
  await expect(criticalFonts).toHaveCount(4);
  for (const file of criticalFontFiles)
    await expect(criticalFonts.and(page.locator(`[href*="${file}"]`))).toHaveCount(1);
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

test('TK-58: hàng loại hoa chỉ gồm loại đang mùa, mở danh mục đã lọc và vuốt ngang được ở 390 px', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const home = await (await request.get('/api/home')).json();
  const month = home.seasonal.month;
  const active = home.seasonCalendar.filter(
    (e: { slug: string; months: number[] }) => e.slug !== 'hoa-khac' && e.months.includes(month),
  );
  await page.goto('/');
  const types = page.getByRole('navigation', { name: `Loại hoa có trong tháng ${month}` });
  await expect(types.getByRole('link')).toHaveText(active.map((e: { name: string }) => e.name));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.locator('main')).not.toContainText('Đã công bố');
  const last = active.at(-1);
  await types.getByRole('link', { name: last.name, exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/hoa?phan-loai=${last.slug}&thang=${month}`);
  const trigger = page.getByRole('button', { name: last.name, exact: true });
  await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Chọn loại hoa' });
  await expect(dialog.getByRole('button', { pressed: true })).toHaveText(last.name);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('Lịch hoa đủ các loài của tháng, giữ tháng khi quay lại và xem được nhật ký theo lô', async ({
  page,
  request,
}) => {
  const home = await (await request.get('/api/home')).json();
  await page.goto('/lang-hoa?thang=12');
  const december = page.getByRole('radio', { name: 'Tháng 12', exact: true });
  await expect(december).toBeChecked();
  const flowers = home.seasonCalendar.filter((row: { months: number[] }) =>
    row.months.includes(12),
  );
  const links = page.getByRole('list', { name: 'Hoa tháng 12' }).getByRole('link');
  await expect(links).toHaveCount(flowers.length);
  for (const [idx, flower] of flowers.entries())
    await expect(links.nth(idx)).toHaveAttribute('href', `/hoa?phan-loai=${flower.slug}&thang=12`);
  await december.press('ArrowRight');
  const january = page.getByRole('radio', { name: 'Tháng 1', exact: true });
  await expect(january).toBeChecked();
  await expect(january).toBeFocused();
  await expect(page).toHaveURL(/lang-hoa\?thang=1$/);
  await page.getByRole('link', { name: 'Xem các vườn có hoa tháng 1' }).click();
  await expect(page.getByRole('button', { name: 'Bỏ lọc tháng' })).toBeVisible();
  await page.goBack();
  await expect(january).toBeChecked();
  const journal = page.getByRole('link', { name: /Xem nhật ký lô TT-/ });
  await expect(journal).toHaveCount(Math.min(home.moments.length, 4));
  await expect(journal.first().locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
  const href = await journal.first().getAttribute('href');
  await journal.first().click();
  await expect(page).toHaveURL(href!);
});

test('TK-59: lứa nổi bật còn đang chăm và kể mốc nhật ký có ảnh theo thứ tự ngày', async ({
  page,
  request,
}) => {
  const home = await (await request.get('/api/home')).json();
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );
  type Lot = { code: string; status: string; closedAt: string | null; expectedHarvestOn: string };
  const lead =
    home.batches.find(
      (b: Lot) => b.status === 'published' && !b.closedAt && b.expectedHarvestOn >= today,
    ) ?? home.batches[0];
  await page.goto('/');
  const journal = page.locator('#theo-mot-lua-hoa');
  await expect(journal.getByRole('link', { name: 'Đọc nhật ký lứa này' })).toHaveAttribute(
    'href',
    `/lo/${lead.code}`,
  );
  const days = await journal
    .locator('ol time')
    .evaluateAll((items) => items.map((el) => el.getAttribute('datetime')!));
  expect(days.length).toBeGreaterThan(1);
  expect(days.length).toBeLessThanOrEqual(4);
  expect(days).toEqual([...days].sort());
});

test('trang chủ giữ ảnh mở đầu khi API lỗi và tải lại được dữ liệu thật', async ({ page }) => {
  let blocked = true;
  await page.route('**/api/home', (route) => (blocked ? route.abort() : route.continue()));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Đêm thắp đèn.Ngày nở hoa.');
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toBeVisible();
  blocked = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.locator('#hoa-theo-mua h2')).toBeVisible();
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
