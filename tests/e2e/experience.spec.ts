import { expect, type Locator } from '@playwright/test';
import { test } from './fixtures';

async function expectCenteredIcon(button: Locator) {
  await expect(button.locator('svg')).toBeVisible();
  const offset = await button.evaluate((el) => {
    const frame = el.getBoundingClientRect();
    const icon = el.querySelector('svg')!.getBoundingClientRect();
    return Math.max(
      Math.abs(icon.x + icon.width / 2 - (frame.x + frame.width / 2)),
      Math.abs(icon.y + icon.height / 2 - (frame.y + frame.height / 2)),
    );
  });
  expect(offset).toBeLessThan(1);
}

test('Mỗi kênh sắp xếp đúng giá trên thẻ hoa qua các trang', async ({ request }) => {
  for (const channel of ['retail', 'sample', 'wholesale', '']) {
    for (const sort of ['price_asc', 'price_desc']) {
      const prices: number[] = [];
      const ids = new Set<string>();
      for (let page = 1; ; page++) {
        const response = await request.get(
          `/api/products?${channel ? 'channel=' + channel + '&' : ''}sort=${sort}&page=${page}&pageSize=24`,
        );
        expect(response.ok()).toBe(true);
        const { total, items } = await response.json();
        expect(items.length).toBeGreaterThan(0);
        for (const item of items) {
          if (channel === 'sample' || channel === 'retail')
            expect(item.retailOffer.price).toBeGreaterThan(0);
          expect(ids.has(item.id)).toBe(false);
          ids.add(item.id);
          prices.push(
            channel === 'wholesale'
              ? item.referencePrice
              : (item.retailOffer?.price ?? item.referencePrice),
          );
        }
        if (prices.length >= total) {
          expect(prices.length).toBe(total);
          break;
        }
      }
      expect(prices).toEqual([...prices].sort((a, b) => (sort === 'price_asc' ? a - b : b - a)));
    }
  }
});
test('Đổi trang đưa tiêu điểm tới kết quả và xem nhanh giữ quy cách khi chuyển tới sản phẩm', async ({
  page,
}) => {
  await page.goto('/hoa');
  await page.getByRole('button', { name: 'Trang sau' }).click();
  const results = page.getByRole('status').filter({ hasText: /sản phẩm hoa · Trang 2/ });
  await expect(results).toBeFocused();
  await expect(results).toBeInViewport();
  await page.goto('/hoa?kenh=retail');
  const { items } = await (
    await page.request.get('/api/products?channel=retail&pageSize=24')
  ).json();
  const product = items.find(
    (item: { variantCount: number; wholesaleEnabled: boolean }) =>
      item.variantCount >= 2 && item.wholesaleEnabled,
  );
  expect(product).toBeTruthy();
  const card = page
    .locator('article')
    .filter({ has: page.locator(`a[href="/hoa/${product.slug}"]`) });
  const price = await card.locator('strong').first().innerText();
  await card.getByRole('button', { name: 'Xem nhanh' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(price.split('/')[0]!.trim());
  await expect(dialog.getByRole('button', { name: 'Thêm vào giỏ' })).toBeEnabled();
  const next = dialog
    .getByRole('group', { name: 'Chọn quy cách sản phẩm' })
    .locator('button[aria-pressed="false"]')
    .first();
  const label = await next.locator('strong').innerText();
  await next.click();
  await dialog.getByRole('link', { name: /Xem chi tiết sản phẩm/ }).click();
  await expect(page).toHaveURL(/quy-cach=/);
  await expect(
    page.getByRole('group', { name: 'Chọn quy cách sản phẩm' }).locator('[aria-pressed="true"]'),
  ).toContainText(label);
  await page.getByRole('link', { name: 'Yêu cầu báo giá', exact: true }).click();
  await expect(page.getByText('Đăng nhập để tiếp tục soạn yêu cầu báo giá sỉ.')).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByLabel('Mô tả quy cách')).toHaveValue(
    new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
  );
});
test('Tìm tên vườn không dấu giữ bộ lọc giữa bản đồ và danh sách', async ({ page, request }) => {
  const { items } = await (await request.get('/api/map/artisans')).json();
  await page.goto('/ban-do');
  const search = page.getByRole('searchbox', { name: 'Tìm theo tên vườn' });
  const name = items[0].name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();
  await search.fill(name);
  await expect(page.locator('.leaflet-marker-icon:not(.landmark-marker)')).toHaveCount(1);
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('radio', { name: 'Danh sách', exact: true }).check();
  await expect(search).toHaveValue(name);
  await expect(page.getByRole('button', { name: /Xem ghim$/ })).toHaveCount(1);
  const garden = page.getByRole('button', { name: /Xem ghim$/ });
  await garden.click();
  await page.getByRole('link', { name: 'Xem hồ sơ', exact: true }).click();
  await expect(page).toHaveURL(/\/nha-vuon\//);
  await page.goBack();
  await page.getByRole('button', { name: 'Đóng chi tiết nhà vườn' }).click();
  await expect(search).toHaveValue(name);
  await expect(garden).toBeFocused();
  await expect(garden).toBeInViewport();
  if (page.viewportSize()!.width < 1024)
    await page.getByRole('radio', { name: 'Bản đồ', exact: true }).check();
  for (const control of ['in', 'out']) {
    const size = await page.locator('.leaflet-control-zoom-' + control).boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(44);
    expect(size?.height).toBeGreaterThanOrEqual(44);
  }
});

test('Lịch tuần giữ đúng khung giờ qua đăng nhập và cảnh báo nếu khung không còn mở', async ({
  page,
}) => {
  await page.goto('/trai-nghiem');
  await page.getByRole('radio', { name: 'Lịch tuần' }).check();
  const link = page
    .getByRole('region', { name: 'Lịch trải nghiệm theo tuần' })
    .getByRole('link')
    .last();
  const path = await link.getAttribute('href');
  const slot = new URL(path!, page.url()).searchParams.get('khung');
  expect(slot).toBeTruthy();
  await link.click();
  await expect(page.locator('input[name=slotId]:checked')).toHaveValue(slot!);
  const login = page.getByRole('link', { name: 'Đăng nhập để đặt lịch' });
  await login.click();
  await expect(page).toHaveURL(/dang-nhap\?tiep-tuc=/);
  expect(new URL(page.url()).searchParams.get('tiep-tuc')).toBe(path);
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('input[name=slotId]:checked')).toHaveValue(slot!);
  await page.goto(path!.replace(slot!, 'khung-khong-ton-tai'));
  await expect(page.getByText(/Khung giờ đã chọn không còn chỗ/)).toBeVisible();
  await expect(page.locator('input[name=slotId]:checked')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Đặt giữ chỗ & thanh toán' })).toHaveCount(0);
});

test('Đổi sang ngày kín chỗ rồi tải lại không giữ thanh toán của ngày trước', async ({ page }) => {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);

  const { items } = await (await page.request.get('/api/tour-experiences')).json();
  const api = '/api/tour-experiences/' + items[0].slug;
  const tour = await (await page.request.get(api)).json();
  // Dùng hai buổi của cùng một tuần để luôn thử được cả hai trạng thái,
  // kể cả khi toàn bộ lịch mẫu còn trống. Chỉ thay phản hồi đọc trong trang thử.
  const [available, second] = tour.slots;
  const first = {
    ...available,
    visitDate: '2030-01-07',
    bookedGuests: 0,
    spotsLeft: available.maxGuests,
  };
  const full = { ...second, visitDate: '2030-01-08', bookedGuests: second.maxGuests, spotsLeft: 0 };
  await page.route('**' + api, (route) =>
    route.fulfill({ json: { ...tour, slots: [first, full] } }),
  );
  await page.goto('/trai-nghiem/' + items[0].slug + '?khung=' + first.id);
  const checkout = page.getByRole('button', { name: 'Đặt giữ chỗ & thanh toán' });
  const days = page.getByRole('group', { name: 'Chọn ngày trong tuần' });
  const chosen = page.locator('input[name=slotId]:checked');
  await expect(checkout).toBeVisible();
  await expect(chosen).toHaveValue(first.id);
  await days.getByRole('button', { name: /Hết chỗ/ }).click();
  const checkFullDay = async () => {
    await expect(page.getByText('Ngày này đã hết chỗ')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('khung')).toBe(full.id);
    await expect(page.locator('input[name=slotId]')).toBeDisabled();
    await expect(chosen).toHaveCount(0);
    await expect(checkout).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Đặt khung này' })).toHaveCount(0);
  };
  await checkFullDay();
  await page.reload();
  await checkFullDay();
  await days.getByRole('button', { name: /1 khung/ }).click();
  await expect(chosen).toHaveValue(first.id);
  await expect(checkout).toBeVisible();
});

test('Màn hình 320 px giữ menu và các kênh trong khung nhìn', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await expectCenteredIcon(page.getByRole('button', { name: /^Xem nhanh / }).first());
  await page.goto('/hoa');
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeInViewport({
    ratio: 1,
  });
  await page.getByRole('button', { name: 'Mua lẻ', exact: true }).click();
  await expect(page).toHaveURL(/kenh=retail/);
  await expect(page.locator('article').first()).toBeVisible();
  for (const card of [page.locator('article').first(), page.locator('article').nth(1)]) {
    const farm = card.locator('a[href^="/nha-vuon/"]').first();
    const flower = card.locator('h2 a, h3 a').first();
    await expect(farm).toBeVisible();
    await expect(flower).toBeVisible();
    const a = (await farm.boundingBox())!;
    const b = (await flower.boundingBox())!;
    expect(Math.min(a.height, b.height)).toBeGreaterThanOrEqual(44);
    expect(a.y + a.height).toBeLessThanOrEqual(b.y + 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('Máy tính chuyển cảnh bằng bàn phím và lọc ngay trên danh mục', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const reel = page.getByRole('group', { name: 'Xem cảnh làng hoa theo giờ' });
  await reel.getByRole('button', { name: /Chợ hoa đêm Tây Tựu/ }).press('Enter');
  await expect(page.getByRole('img', { name: 'Chợ hoa đêm Tây Tựu', exact: true })).toBeVisible();
  const dawn = reel.getByRole('button', { name: /Cắt hoa sương sớm/ });
  await dawn.press('Enter');
  await expect(dawn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: /Cắt hoa sương sớm ở Tây Tựu/ })).toBeVisible();
  await expect(reel.getByRole('button', { pressed: true })).toHaveCount(1);
  await page.goto('/hoa?kenh=wholesale');
  const sort = page.getByRole('combobox', { name: 'Thứ tự hiển thị' });
  await sort.selectOption('price_asc');
  await expect(page).toHaveURL(/sap-xep=price_asc/);
  await expect(page.locator('main article').first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 1800));
  const trigger = page.getByRole('button', { name: 'Loại hoa', exact: true });
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await trigger.click();
  const roses = page
    .getByRole('group', { name: 'Loại hoa' })
    .getByRole('button', { name: 'Hoa hồng', exact: true });
  await expect(roses).toBeInViewport();
  await roses.click();
  await expect(page.getByRole('dialog', { name: 'Chọn loại hoa' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Hoa hồng', exact: true })).toBeFocused();
  await expect(sort).toBeInViewport();
  await expect(sort).toHaveValue('price_asc');
  await expect(page).toHaveURL(/phan-loai=hoa-hong/);
  await expect(page).toHaveURL(/kenh=wholesale/);
});

test('Thanh bên giữ lựa chọn, hộp thư lọc tên không dấu và cài đặt có lối tắt', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill('khachmua1@demo.vbloom.example');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo12345');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/khach-hang$/);
  const rail = page.getByRole('navigation', { name: 'Không gian làm việc' });
  const collapse = rail.getByRole('button', { name: 'Thu gọn thanh bên' });
  await expectCenteredIcon(collapse);
  await collapse.click();
  await page.goto('/hop-thu');
  const expand = rail.getByRole('button', { name: 'Mở rộng thanh bên' });
  await expectCenteredIcon(expand);
  await expand.click();
  const search = page.getByRole('searchbox', { name: 'Tìm hội thoại' });
  const filters = page.getByRole('group', { name: 'Lọc hội thoại' });
  await filters.getByRole('button', { name: 'Chưa đọc' }).click();
  await expect(page).toHaveURL(/loc=chua-doc/);
  await filters.getByRole('button', { name: 'Đang tranh chấp' }).click();
  await expect(page).toHaveURL(/loc=tranh-chap/);
  await filters.getByRole('button', { name: 'Tất cả' }).click();
  await search.fill('khong co ket qua 999');
  await expect(page.getByText(/Không tìm thấy hội thoại/)).toBeVisible();
  await search.fill('vuon cuc');
  const threads = page.getByRole('complementary', { name: 'Danh sách hội thoại' });
  await expect(threads.getByRole('link', { name: /Vườn cúc/ }).first()).toBeVisible();
  await rail.getByRole('link', { name: 'Tài khoản', exact: true }).click();
  const settings = page.getByRole('tablist', { name: 'Cài đặt tài khoản' });
  await settings.getByRole('tab', { name: 'Quyền riêng tư' }).click();
  await expect(page.locator('#rieng-tu')).toBeInViewport();
  await expect(settings).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await rail.getByRole('button', { name: 'Thêm mục điều hướng' }).click();
  const close = rail.getByRole('button', { name: 'Đóng', exact: true });
  await expectCenteredIcon(close);
  await close.click();
  await expect(close).toBeHidden();
});
