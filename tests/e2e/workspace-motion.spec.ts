import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = 'Demo12345';

test.beforeEach(() => {
  test.skip(
    ['tablet', 'mobile'].includes(test.info().project.name),
    'Tự đặt khổ màn hình và cảm ứng trong từng ca.',
  );
});

async function apiLogin(page: Page, email: string) {
  const [a, b, c] = randomBytes(3);
  const res = await page.request.post('/api/auth/login', {
    headers: {
      'X-vCraft-Request': '1',
      'Idempotency-Key': randomUUID(),
      'X-Forwarded-For': `10.${a}.${b}.${c}`,
    },
    data: { email, password: DEMO_PASSWORD },
  });
  expect(res.ok(), `Đăng nhập ${email} thất bại (${res.status()})`).toBe(true);
}

async function waitFonts(page: Page) {
  await page.evaluate(() => document.fonts.ready);
}

async function readStrip(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const strip = document.querySelector<HTMLElement>(sel);
    if (!strip) return null;
    const box = strip.getBoundingClientRect();
    const cs = getComputedStyle(strip);
    const active = strip.querySelector<HTMLElement>(
      '[aria-current="page"], [aria-selected="true"]',
    );
    const activeBox = active?.getBoundingClientRect() ?? null;
    const indicator = strip.querySelector<HTMLElement>('span[aria-hidden="true"]');
    const indStyle = indicator ? getComputedStyle(indicator) : null;
    const indBox = indicator?.getBoundingClientRect() ?? null;
    const items = Array.from(strip.querySelectorAll<HTMLElement>('[role="tab"], a')).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        text: (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '),
        left: r.left,
        right: r.right,
        top: r.top,
        height: r.height,
        width: r.width,
        active: el === active,
      };
    });
    return {
      datasetIndicator: strip.dataset.indicator ?? null,
      scrollLeft: strip.scrollLeft,
      padRight: parseFloat(cs.paddingRight) || 0,
      box: { left: box.left, right: box.right, width: box.width },
      activeText: active ? (active.innerText || active.textContent || '').trim() : null,
      activeBox: activeBox
        ? { left: activeBox.left, right: activeBox.right, width: activeBox.width }
        : null,
      ind:
        indicator && indStyle && indBox
          ? {
              opacity: indStyle.opacity,
              transitionDuration: indStyle.transitionDuration,
              left: indBox.left,
              width: indBox.width,
            }
          : null,
      items,
      scrollY: window.scrollY,
    };
  }, selector);
}

test.describe('cảm ứng 390 px: tự cuộn vừa đủ & ổn định tiêu đề cùng mục', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('Tài khoản: deeplink và chạm tọa độ thật chỉ cuộn khi tab bị cắt mép', async ({ page }) => {
    await apiLogin(page, 'khachmua1@demo.vbloom.example');
    const stripSel = '[role="tablist"][aria-label="Cài đặt tài khoản"]';

    await page.goto('/tai-khoan?muc=rieng-tu');
    await expect(page.getByRole('tab', { name: 'Quyền riêng tư', selected: true })).toBeVisible();
    await waitFonts(page);

    const deep = await readStrip(page, stripSel);
    expect(deep?.datasetIndicator).toBe('sliding');
    expect(deep!.activeBox!.left).toBeGreaterThanOrEqual(deep!.box.left - 1);
    expect(deep!.activeBox!.right).toBeLessThanOrEqual(deep!.box.right - deep!.padRight + 2);
    expect(deep!.scrollY).toBe(0);

    await page.goto('/tai-khoan');
    await expect(page.getByRole('tab', { name: 'Hồ sơ', selected: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await waitFonts(page);

    const initial = await readStrip(page, stripSel);
    const diaChi = initial!.items.find((item) => item.text === 'Địa chỉ')!;
    await page.touchscreen.tap((diaChi.left + diaChi.right) / 2, diaChi.top + diaChi.height / 2);
    await expect(page.getByRole('tab', { name: 'Địa chỉ', selected: true })).toBeVisible();
    const afterVisibleTap = await readStrip(page, stripSel);
    expect(afterVisibleTap!.scrollLeft).toBe(0);

    const clipped = afterVisibleTap!.items.find(
      (item) =>
        item.left < afterVisibleTap!.box.right - 16 &&
        item.right > afterVisibleTap!.box.right - afterVisibleTap!.padRight + 2,
    )!;
    expect(clipped).toBeDefined();
    const tapX = Math.min(clipped.right - 4, afterVisibleTap!.box.right - 12);
    await page.touchscreen.tap(tapX, clipped.top + clipped.height / 2);
    await expect(page.getByRole('tab', { name: clipped.text, selected: true })).toBeVisible();
    await expect
      .poll(async () => {
        const s = await readStrip(page, stripSel);
        return s!.activeBox!.right <= s!.box.right - s!.padRight + 2;
      })
      .toBe(true);
    const afterClippedTap = await readStrip(page, stripSel);
    expect(afterClippedTap!.scrollLeft).toBeGreaterThan(0);
    expect(afterClippedTap!.scrollY).toBe(0);
  });

  test('Tham quan & Hồ sơ vườn: chạm tọa độ thật đưa tab vào trọn khung, không nhảy giữa dải', async ({
    page,
  }) => {
    await apiLogin(page, 'vuoncuclam@demo.vbloom.example');

    const tourSel = '[role="tablist"][aria-label="Khu vực quản lý tham quan"]';
    await page.goto('/quan-ly/tham-quan');
    await expect(page.getByRole('tab', { name: /Đón khách & Soát vé/ })).toBeVisible();
    await expect(
      page
        .getByRole('heading', { name: 'Danh sách khách cần đón' })
        .or(page.getByText('Chưa có khách đặt vé.')),
    ).toBeVisible();
    await waitFonts(page);

    await page.evaluate(() => window.scrollTo(0, 80));
    const tourBefore = await readStrip(page, tourSel);
    expect(tourBefore!.scrollY).toBeGreaterThanOrEqual(78);
    const tab2 = tourBefore!.items[1]!;
    await page.touchscreen.tap(
      Math.min(tab2.right - 10, tourBefore!.box.right - 20),
      tab2.top + tab2.height / 2,
    );
    await expect(page.getByRole('tab', { name: /Chương trình & Lịch đón/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect
      .poll(async () => {
        const s = await readStrip(page, tourSel);
        return s!.activeBox!.right <= s!.box.right + 1;
      })
      .toBe(true);
    const tourAfter = await readStrip(page, tourSel);
    expect(Math.abs(tourAfter!.scrollY - tourBefore!.scrollY)).toBeLessThanOrEqual(2);

    // Deeplink thẳng ?muc=lich cũng nhìn trọn cả sau khi huy hiệu số tải xong.
    await page.goto('/quan-ly/tham-quan?muc=lich');
    await expect(page.getByRole('tab', { name: /Chương trình & Lịch đón/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitFonts(page);
    await expect
      .poll(async () => {
        const s = await readStrip(page, tourSel);
        return s!.activeBox!.right <= s!.box.right + 1;
      })
      .toBe(true);

    // Hồ sơ nhà vườn: chạm "Ngân hàng" chỉ cuộn tối thiểu thay vì nhảy căn giữa ~157 px.
    const profileSel = 'nav[aria-label="Các mục hồ sơ nhà vườn"]';
    await page.goto('/quan-ly/ho-so');
    await expect(page.locator(profileSel)).toBeVisible();
    await waitFonts(page);
    const profBefore = await readStrip(page, profileSel);
    const clippedProfile = profBefore!.items.find(
      (item) =>
        item.left < profBefore!.box.right - 16 &&
        item.right > profBefore!.box.right - profBefore!.padRight + 2,
    )!;
    expect(clippedProfile).toBeDefined();
    await page.touchscreen.tap(
      Math.min(clippedProfile.right - 6, profBefore!.box.right - 12),
      clippedProfile.top + clippedProfile.height / 2,
    );
    await expect(page.locator(`${profileSel} a[aria-current="page"]`)).toHaveText(
      clippedProfile.text,
    );
    await expect
      .poll(async () => {
        const s = await readStrip(page, profileSel);
        return s!.activeBox!.right <= s!.box.right + 1;
      })
      .toBe(true);
    const profAfter = await readStrip(page, profileSel);
    expect(profAfter!.scrollLeft).toBeGreaterThan(0);
    expect(profAfter!.scrollLeft).toBeLessThan(100);
  });

  test('SectionTabs BQL: chạm tab cuối lộ trọn nhãn và không làm nháy tiêu đề h1 cùng mục', async ({
    page,
  }) => {
    await apiLogin(page, 'super-admin@demo.vbloom.example');
    const navSel = 'nav[aria-label^="Các trang trong mục"]';
    await page.goto('/quan-tri/phan-anh');
    await expect(page.locator(navSel)).toBeVisible();
    await waitFonts(page);

    const before = await readStrip(page, navSel);
    const lastTab = before!.items[before!.items.length - 1]!;
    await page.touchscreen.tap(
      Math.min(lastTab.right - 8, before!.box.right - 14),
      lastTab.top + lastTab.height / 2,
    );
    await expect(page).toHaveURL(/\/quan-tri\/phan-anh-khach/);
    await expect(page.locator('h1')).toHaveAttribute('data-steady-heading', '');
    await expect
      .poll(async () => {
        const s = await readStrip(page, navSel);
        return Boolean(s && s.activeBox && s.activeBox.right <= s.box.right + 1);
      })
      .toBe(true);
  });
});

test('thu màn hình không làm lóe bảng Thêm khi người dùng chưa mở', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apiLogin(page, 'super-admin@demo.vbloom.example');
  await page.goto('/quan-tri/thong-ke');
  await expect(page.getByRole('button', { name: 'Thu gọn thanh bên' })).toBeVisible();

  const search = page.getByRole('button', { name: 'Tìm nhanh mục làm việc', exact: true });
  await expect(search).toHaveAttribute('aria-keyshortcuts', /^(Control|Meta)\+K$/);
  await expect(search).toHaveAccessibleDescription(/^Phím tắt (Ctrl\+K|⌘K)$/);

  // Đo ngay từ khung hình đầu tiên. Chờ cho bảng ẩn hẳn rồi mới đo sẽ không bắt được lỗi.
  const frames = await page.evaluateHandle(() => {
    const shown: boolean[] = [];
    function record() {
      const panel = document.querySelector('[popover][id$="-sheet"]');
      if (panel) shown.push(panel.getClientRects().length > 0);
      if (shown.length < 12) requestAnimationFrame(record);
    }
    requestAnimationFrame(record);
    return shown;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const more = page.getByRole('button', { name: 'Thêm mục điều hướng' });
  await expect(more).toBeVisible();
  await expect.poll(() => frames.evaluate((samples) => samples.length)).toBe(12);
  expect(await frames.jsonValue()).not.toContain(true);
  await frames.dispose();

  await more.click();
  const panel = page.locator('[popover][id$="-sheet"]');
  await expect(panel.getByText('Tất cả mục · vBloom')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('1.440 px: không nhảy độ rộng chữ, bấm nhanh đổi hướng, bàn phím và giảm chuyển động tức thì', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apiLogin(page, 'khachmua1@demo.vbloom.example');
  const stripSel = '[role="tablist"][aria-label="Cài đặt tài khoản"]';

  await page.goto('/tai-khoan');
  await expect(page.getByRole('tab', { name: 'Hồ sơ', selected: true })).toBeVisible();
  await waitFonts(page);

  const before = await readStrip(page, stripSel);
  await page.getByRole('tab', { name: 'Bảo mật', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Bảo mật', selected: true })).toBeVisible();
  const after = await readStrip(page, stripSel);

  const maxDx = Math.max(
    ...before!.items.map((item, i) => Math.abs(after!.items[i]!.left - item.left)),
  );
  const maxDw = Math.max(
    ...before!.items.map((item, i) => Math.abs(after!.items[i]!.width - item.width)),
  );
  expect(maxDx).toBeLessThanOrEqual(0.5);
  expect(maxDw).toBeLessThanOrEqual(0.5);

  // Đổi ý ngay khi vạch đang ở giữa hai tab, kể cả trên máy chạy kiểm thử chậm.
  const indicator = page.locator(`${stripSel} > span[aria-hidden="true"]`);
  await indicator.evaluate((el: HTMLElement) => {
    const pause = (event: TransitionEvent) => {
      if (event.propertyName !== 'transform') return;
      const move = el
        .getAnimations()
        .find(
          (animation) =>
            animation instanceof CSSTransition && animation.transitionProperty === 'transform',
        );
      if (!move) return;
      move.pause();
      move.currentTime = Number(move.effect!.getTiming().duration) / 2;
      el.removeEventListener('transitionrun', pause);
    };
    el.addEventListener('transitionrun', pause);
  });
  await page.getByRole('tab', { name: 'Quyền riêng tư', exact: true }).click();
  await expect
    .poll(() =>
      indicator.evaluate((el) => el.getAnimations().some((a) => a.playState === 'paused')),
    )
    .toBe(true);
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await expect
    .poll(async () => {
      const s = await readStrip(page, stripSel);
      return Math.abs(s!.ind!.left - s!.activeBox!.left);
    })
    .toBeLessThanOrEqual(1);

  // Bàn phím: ArrowRight chỉ chuyển tiêu điểm, Enter mới kích hoạt và chạy tức thì (0s).
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Địa chỉ', exact: true })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Hồ sơ', selected: true })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Địa chỉ', selected: true })).toBeVisible();
  const kb = await readStrip(page, stripSel);
  expect(kb!.ind!.transitionDuration).toBe('0s');

  // Chế độ giảm chuyển động cũng tắt transition tức thì.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('tab', { name: 'Bảo mật', exact: true }).click();
  const rm = await readStrip(page, stripSel);
  expect(rm!.ind!.transitionDuration).toBe('0s');

  // Chiều rộng dải có thể thay đổi dù từng nhãn giữ nguyên kích thước.
  await page.getByRole('tab', { name: 'Quyền riêng tư', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 740 });
  await expect
    .poll(async () => {
      const strip = await readStrip(page, stripSel);
      return strip!.activeBox!.right - (strip!.box.right - strip!.padRight);
    })
    .toBeLessThanOrEqual(1);
  const compact = await readStrip(page, stripSel);
  expect(compact!.activeBox!.left).toBeGreaterThanOrEqual(compact!.box.left);
  expect(Math.abs(compact!.ind!.left - compact!.activeBox!.left)).toBeLessThanOrEqual(1);
});

test('Tài chính: một hàng trượt ở 1.440 px, tự đổi tại chỗ khi chia nhiều hàng ở 390 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apiLogin(page, 'finance-admin@demo.vbloom.example');
  await page.goto('/quan-tri/tai-chinh');
  await expect(page.getByRole('tab', { name: /^Biên lai chờ đối soát/ })).toBeVisible();
  await waitFonts(page);

  // Chuông cũng có một tablist, chỉ đo đúng hàng chờ đang hiển thị.
  const financeStrip = '[role="tablist"][aria-label="Hàng chờ tài chính"]';
  const before = await readStrip(page, financeStrip);
  expect(before?.datasetIndicator).toBe('sliding');
  await page.getByRole('tab', { name: /^Hoàn tiền/ }).click();
  await expect(page.getByRole('tab', { name: /^Hoàn tiền/, selected: true })).toBeVisible();
  const after = await readStrip(page, financeStrip);
  const maxDx = Math.max(
    ...before!.items.map((item, i) => Math.abs(after!.items[i]!.left - item.left)),
  );
  expect(maxDx).toBeLessThanOrEqual(0.5);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await readStrip(page, financeStrip))?.datasetIndicator).toBeNull();
  const narrow = await readStrip(page, financeStrip);
  expect(narrow?.ind?.opacity).toBe('0');

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect
    .poll(async () => (await readStrip(page, financeStrip))?.datasetIndicator)
    .toBe('sliding');
});

test('Segmented: trượt mượt một hàng, giữ radio gốc, không nhân đôi chữ và an toàn ở 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apiLogin(page, 'vuoncuclam@demo.vbloom.example');
  await page.goto('/quan-ly');
  await expect(page.getByText('7 ngày', { exact: true })).toHaveCount(1);
  await waitFonts(page);

  const measureWidths = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('fieldset [data-sliding] > label > span')).map(
        (el) => el.getBoundingClientRect().width,
      ),
    );
  const wBefore = await measureWidths();
  expect(wBefore.length).toBeGreaterThanOrEqual(3);
  const highlight = page
    .locator('fieldset')
    .filter({ has: page.getByText('7 ngày', { exact: true }) })
    .locator('[data-sliding] > [aria-hidden="true"]');
  await highlight.evaluate((el: HTMLElement) => {
    el.addEventListener('transitionend', (event) => {
      if (event.propertyName === 'clip-path') el.dataset.completed = String(event.elapsedTime);
    });
  });
  await page.getByText('7 ngày', { exact: true }).click();
  await expect(page.getByRole('radio', { name: '7 ngày' })).toBeChecked();
  // ResizeObserver không được hủy chuyển động ngay sau transitionrun.
  await expect(highlight).toHaveAttribute('data-completed', '0.18');
  const wAfter = await measureWidths();
  const maxDw = Math.max(...wBefore.map((w, i) => Math.abs(wAfter[i]! - w)));
  expect(maxDw).toBeLessThanOrEqual(0.5);

  // 320 px trên trang lô hoa: không tràn ngang và radio phím mũi tên đổi tức thì.
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/quan-ly/lo');
  await expect(page.getByRole('radio', { name: 'Danh sách' })).toBeChecked();
  await waitFonts(page);
  const overflowX = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflowX).toBeLessThanOrEqual(1);

  await page.getByRole('radio', { name: 'Danh sách' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Bảng giai đoạn' })).toBeChecked();
  const layerDur = await page.evaluate(() => {
    const layer = document.querySelector<HTMLElement>('fieldset [aria-hidden="true"]');
    return layer ? getComputedStyle(layer).transitionDuration : null;
  });
  expect(layerDur).toBe('0s');
});

test('Hoàn tiền, hàng chờ duyệt nhà vườn trượt clip-path và nhóm thanh bên đóng/mở mượt', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apiLogin(page, 'finance-admin@demo.vbloom.example');

  await page.goto('/quan-tri/tai-chinh?muc=hoan-tien');
  await waitFonts(page);
  const refundSwitch = page.locator('[role="group"][aria-label="Lọc theo trạng thái hoàn"]');
  await expect(refundSwitch).toHaveAttribute('data-sliding', 'true');
  await refundSwitch.getByRole('button', { name: 'Đã hoàn', exact: true }).click();
  await expect(refundSwitch.getByRole('button', { name: 'Đã hoàn', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await apiLogin(page, 'super-admin@demo.vbloom.example');
  await page.goto('/quan-tri/duyet-nha-vuon');
  await waitFonts(page);
  const queueBar = page.locator('[role="group"][aria-label="Hàng chờ kiểm duyệt"]');
  await expect(queueBar).toHaveAttribute('data-sliding', 'true');
  const edits = queueBar.getByRole('button', { name: /Đề nghị sửa hồ sơ/ });
  await edits.click();
  await expect(edits).toHaveAttribute('aria-pressed', 'true');
  await expect(queueBar).toHaveAttribute('data-sliding', 'true');
  await queueBar.getByRole('button', { name: /Hồ sơ nhà vườn/ }).click();
  await expect(queueBar.getByRole('button', { name: /Hồ sơ nhà vườn/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await apiLogin(page, 'vuoncuclam@demo.vbloom.example');
  await page.goto('/quan-ly');
  const groupBtn = page.locator('nav[aria-label="Không gian làm việc"] button', {
    hasText: 'Vườn',
  });
  await expect(groupBtn).toHaveAttribute('aria-expanded', 'true');
  await groupBtn.click();
  await expect(groupBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-collapsed="true"]')).toHaveCount(1);
  expect(
    await page.evaluate(() =>
      Boolean(document.querySelector<HTMLElement>('[data-collapsed="true"]')?.inert),
    ),
  ).toBe(true);
  await groupBtn.click();
  await expect(groupBtn).toHaveAttribute('aria-expanded', 'true');
});
