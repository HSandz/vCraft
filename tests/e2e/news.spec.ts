import { test } from './fixtures';
import { expect } from '@playwright/test';
import { toast } from './toast';

type News = {
  id: string;
  slug: string;
  title: string;
  category: string;
  pinned: boolean;
  expired: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  images: unknown[];
};

async function allNews(request: import('@playwright/test').APIRequestContext) {
  const data = await (await request.get('/api/news?pageSize=50')).json();
  return data.items as News[];
}

test('danh sách tin: dải cần biết, tin chính, lưới, bộ lọc và phân trang giữ trong URL', async ({
  page,
  request,
}) => {
  const large: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/media\/[^/]+\/large/.test(r.url())) large.push(r.url());
  });
  const items = await allNews(request);
  await page.goto('/tin-tuc');
  await expect(page.getByRole('heading', { level: 1, name: 'Tin làng' })).toBeVisible();

  // TK-32: dải "Lịch cần biết" là danh sách đường kẻ (không pill, không ô icon), hiệu lực là một dòng chữ.
  const strip = page.getByRole('region', { name: 'Lịch cần biết' });
  await expect(strip).toBeVisible();
  const cards = strip.locator('article');
  expect(await cards.count()).toBeGreaterThanOrEqual(1);
  expect(await cards.count()).toBeLessThanOrEqual(3);
  await expect(strip).toContainText(/Áp dụng|Từ/);
  await expect(strip).not.toContainText('Đã kết thúc');
  // Lịch chỉ dùng một biểu tượng ở tiêu đề. Từng dòng dùng ngày địa phương và chữ.
  await expect(strip.getByRole('heading', { name: 'Lịch cần biết' }).locator('svg')).toHaveCount(1);
  await expect(cards.locator('svg')).toHaveCount(0);
  await expect(cards.first().locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);

  // Tin chính là bài kể chuyện mới nhất; lưới còn lại chia ba/hai/một cột theo khổ.
  const lead = items.find((n) => !n.effectiveTo && n.category === 'thong-bao-chung')!;
  await expect(page.getByRole('heading', { level: 2, name: lead.title })).toBeVisible();
  const grid = page.locator('main article');
  expect(await grid.count()).toBeGreaterThan(4);

  // Thông báo đã kết thúc có nhãn rõ và bị làm mờ.
  await page.goto('/tin-tuc?chuyen-muc=gia-vat-tu&trang=1');
  await expect(page.locator('main').getByText('Đã kết thúc').first()).toBeVisible();

  // Bộ lọc: URL, aria-pressed, không tải lại tài liệu, không tải ảnh large ở danh sách.
  await page.goto('/tin-tuc');
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('button', { name: 'Lịch cúp điện, nước', exact: true }).click();
  await expect(page).toHaveURL(/chuyen-muc=lich-cup-dien-nuoc/);
  await expect(
    page.getByRole('button', { name: 'Lịch cúp điện, nước', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.locator('main [data-category]:not([class*="stripCard"])').first(),
  ).toBeVisible();
  const categories = await page
    .locator('main article span[data-category]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-category')));
  expect(new Set(categories)).toEqual(new Set(['lich-cup-dien-nuoc']));
  await page.getByRole('button', { name: 'Tất cả chuyên mục', exact: true }).click();
  await expect(page).not.toHaveURL(/chuyen-muc/);

  // Phân trang: liên kết thật, trang hiện tại có aria-current, nút trước ở trang 1 không phải liên kết.
  const pager = page.getByRole('navigation', { name: 'Phân trang tin' });
  await expect(pager.getByText('Trang trước')).toBeVisible();
  await expect(pager.getByRole('link', { name: 'Trang trước' })).toHaveCount(0);
  await expect(pager.getByRole('link', { name: 'Trang 1' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await pager.getByRole('link', { name: 'Trang 2' }).click();
  await expect(page).toHaveURL(/trang=2/);
  await expect(pager.getByRole('link', { name: 'Trang 2' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(
    page.locator('main').getByRole('heading', { level: 2, name: lead.title }),
  ).toHaveCount(0);
  await page.goBack();
  await expect(page).not.toHaveURL(/trang=/);
  await expect(pager.getByRole('link', { name: 'Trang 1' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.goForward();
  await pager.getByRole('link', { name: 'Trang sau' }).click();
  await expect(page).toHaveURL(/trang=3/);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
  expect(large).toEqual([]);
});

test('bài chi tiết: tiêu đề phụ, hộp thông báo, sao chép liên kết, tin cùng chuyên mục và quay lại giữ bộ lọc', async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const items = await allNews(request);
  const story = items.find((n) => !n.effectiveTo && n.category === 'thong-bao-chung')!;
  const detail = await (await request.get(`/api/news/${story.slug}`)).json();

  // Đi từ danh sách đã lọc vào bài rồi quay lại: bộ lọc còn nguyên.
  await page.goto('/tin-tuc?chuyen-muc=thong-bao-chung&trang=2');
  const link = page.locator('main article h3 a').first();
  const title = await link.innerText();
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.getByRole('link', { name: 'Về danh sách tin' }).click();
  await expect(page).toHaveURL(/chuyen-muc=thong-bao-chung&trang=2/);

  await page.goto(`/tin-tuc/${story.slug}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(story.title);
  const article = page.locator('article').first();
  await expect(article).toContainText('Ban quản lý làng hoa Tây Tựu');
  await expect(article).toContainText(/\d+ phút đọc/);
  await expect(article.locator('time').first()).toHaveAttribute('datetime', /.+/);
  // Tiêu đề phụ, danh sách và trích dẫn được dựng từ thân bài văn bản thuần.
  await expect(article.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(article.getByRole('listitem').first()).toBeVisible();
  await expect(article.locator('blockquote')).toHaveCount(
    (detail.body.match(/^> /gm) ?? []).length ? 1 : 0,
  );
  await expect(article).not.toContainText('## ');

  await page.getByRole('button', { name: 'Sao chép liên kết' }).click();
  await expect(toast(page, /Đã chép liên kết/)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());

  // Ba tin cùng chuyên mục, không gồm bài đang đọc.
  const related = page.getByRole('region', { name: 'Tin cùng chuyên mục' });
  await expect(related.locator('article')).toHaveCount(3);
  await expect(related.getByRole('link', { name: story.title, exact: true })).toHaveCount(0);
  await expect(related.locator('span[data-category]').first()).toHaveAttribute(
    'data-category',
    story.category,
  );

  // Thông báo: hộp thời gian áp dụng một dòng gọn (TK-32, bỏ pill và viền trái 4 px).
  const upcoming = items.find(
    (n) => n.effectiveFrom && !n.expired && Date.parse(n.effectiveFrom) > Date.now(),
  )!;
  await page.goto(`/tin-tuc/${upcoming.slug}`);
  const box = page.getByRole('heading', { level: 2, name: 'Thời gian áp dụng' }).locator('..');
  await expect(box).toContainText(/Từ /);
  const ended = items.find((n) => n.expired)!;
  await page.goto(`/tin-tuc/${ended.slug}`);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Thời gian áp dụng' }).locator('..'),
  ).toContainText('Đã kết thúc');
  await expect(page.getByText('Thông báo này đã kết thúc')).toBeVisible();
});

test('bộ ảnh cuối bài mở bản lớn, Escape đóng và trả focus về ảnh đã bấm', async ({
  page,
  request,
}) => {
  const items = await allNews(request);
  const post = await (await request.get(`/api/news/${items[0]!.slug}`)).json();
  const [first] = post.images;
  const extra = [1, 2, 3].map((n) => ({
    ...first,
    id: `${first.id.slice(0, -1)}${n}`,
    alt: `Ảnh phụ ${n}`,
  }));
  await page.route(`**/api/news/${post.slug}`, async (route) => {
    await route.fulfill({ json: { ...post, images: [first, ...extra] } });
  });
  await page.goto(`/tin-tuc/${post.slug}`);
  const gallery = page.getByRole('region', { name: 'Ảnh trong bài' });
  await expect(gallery.getByRole('button')).toHaveCount(3);
  const opener = gallery.getByRole('button', { name: /Ảnh phụ 2/ });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Ảnh phụ 2' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Ảnh phụ 2' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test('trạng thái rỗng theo chuyên mục và lỗi có nút thử lại', async ({ page }) => {
  await page.route('**/api/news?category=chinh-sach-ho-tro*', (route) =>
    route.fulfill({ json: { total: 0, items: [] } }),
  );
  await page.goto('/tin-tuc?chuyen-muc=chinh-sach-ho-tro');
  await expect(
    page.getByRole('heading', { name: 'Chưa có tin trong chuyên mục này' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Xem tất cả tin' }).click();
  await expect(page).toHaveURL(/\/tin-tuc$/);
  await expect(page.locator('main article').first()).toBeVisible();

  let fail = true;
  await page.route('**/api/news?*page=2*', async (route) => {
    if (fail) await route.abort();
    else await route.continue();
  });
  await page.goto('/tin-tuc?trang=2');
  await expect(page.getByRole('heading', { name: 'Chưa tải được nội dung' })).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.locator('main article').first()).toBeVisible();
});
