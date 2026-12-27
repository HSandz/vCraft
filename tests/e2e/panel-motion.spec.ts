import { randomBytes } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';

async function signIn(page: Page, account: string) {
  const response = await page.request.post('/api/auth/login', {
    headers: {
      'X-vCraft-Request': '1',
      'X-Forwarded-For': '10.' + [...randomBytes(3)].join('.'),
    },
    data: { email: account + '@demo.vbloom.example', password: 'Demo12345' },
  });
  expect(response.ok()).toBeTruthy();
}

/** Dừng tại một phần ba pha đóng để đo được cả trên máy CI bận, không đoán bằng mili giây. */
async function pauseExit(panel: Locator) {
  return panel.evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations().map((a) => a.finished));
    const height = el.offsetHeight;
    const x = el.getBoundingClientRect().x;
    if (el instanceof HTMLDialogElement) el.close();
    else el.hidePopover();
    const animations = el.getAnimations();
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = Number(animation.effect?.getTiming().duration) / 3;
    }
    return { height, x };
  });
}

test('chuông giữ chiều cao khi đóng, có thể mở lại ngay, Escape gỡ danh sách', async ({ page }) => {
  await signIn(page, 'khachmua1');
  await page.goto('/tai-khoan');
  const bell = page.getByRole('button', { name: /^Thông báo/ }).first();
  const panel = page.locator('#notification-panel');
  const items = panel.locator('li');
  await bell.click();
  await expect(items.first()).toBeVisible();
  const count = await items.count();
  const { height } = await pauseExit(panel);
  await expect(bell).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toHaveJSProperty('inert', true);
  await expect(items).toHaveCount(count);
  expect(await panel.evaluate((el) => el.offsetHeight)).toBe(height);
  await bell.click();
  await expect(bell).toHaveAttribute('aria-expanded', 'true');
  await expect(items.first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(bell).toBeFocused();
});

test('ngăn tạo trải nghiệm trượt đúng cạnh, trả focus và bỏ bản nháp khi mở lại', async ({
  page,
}) => {
  await signIn(page, 'vuoncuclam');
  await page.goto('/quan-ly/tham-quan?muc=lich');
  const trigger = page.getByRole('button', { name: 'Tạo trải nghiệm tham quan mới' }).first();
  const drawer = page.locator('dialog').filter({ hasText: 'Tạo trải nghiệm tham quan mới' });
  const title = drawer.getByLabel('Tên trải nghiệm');
  await trigger.click();
  await title.fill('Bản nháp');
  // Trở lại chế độ con trỏ sau khi nhập liệu.
  await drawer.getByRole('heading').click();
  const { x } = await pauseExit(drawer);
  await expect(trigger).toBeFocused();
  await expect(drawer).toHaveJSProperty('inert', true);
  expect(await drawer.evaluate((el) => el.getBoundingClientRect().x)).toBeGreaterThan(x);
  await trigger.click();
  await expect(title).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.click();
  await expect(drawer).toHaveCSS('transform', 'none');
  await drawer.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(drawer).toHaveCount(0);
});
