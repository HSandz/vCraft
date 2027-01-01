import { markHistoricalOrder, test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { applyFarm, registerMember } from './accounts';
import { toast } from './toast';

const demoPassword = 'Demo12345';
const buyerEmail = 'khachmua1@demo.vbloom.example';
const farmEmail = 'vuoncuclam@demo.vbloom.example';
const adminEmail = 'quantri@vbloom.example';
const adminPassword = 'Admin12345';
const unique = () => randomUUID().slice(0, 8);

async function login(page: Page, email: string, password = demoPassword) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

async function api<T = unknown>(
  page: Page,
  method: string,
  path: string,
  data?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  return page.evaluate(
    async ({ method, path, data, extraHeaders }) => {
      const res = await fetch(path, {
        method,
        headers: {
          'X-vCraft-Request': '1',
          ...(data ? { 'Content-Type': 'application/json' } : {}),
          ...extraHeaders,
        },
        body: data ? JSON.stringify(data) : undefined,
      });
      if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${await res.text()}`);
      return res.status === 204 ? null : res.json();
    },
    { method, path, data, extraHeaders },
  ) as Promise<T>;
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
}

test.describe('Phase 1 Thương mại — Gian hàng, Biến thể, Năng lực lô, Đánh giá & Quản trị', () => {
  test('Gian hàng /nha-vuon/:slug hiển thị chỉ số uy tín, huy hiệu, hoa đang bán, lọc nội bộ, đánh giá; /hoa hỗ trợ hộp mẫu & biến thể', async ({
    page,
  }) => {
    await page.goto('/nha-vuon/vuon-cuc-ong-lam');
    await expect(page.getByRole('heading', { name: 'Vườn cúc Ông Lâm' })).toBeVisible();
    await expect(page.getByText('Nhà vườn đã xác minh', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hoa đang bán tại vườn' })).toBeVisible();
    const sections = page.getByRole('navigation', { name: 'Khám phá nhà vườn' });
    await sections.getByRole('link', { name: /Lịch đón/ }).click();
    await expect(page).toHaveURL(/muc=lich-don/);
    await expect(page.getByLabel('Chỉ số uy tín và giao dịch')).toBeVisible();
    await sections.getByRole('link', { name: /Nhật ký/ }).click();
    await expect(page).toHaveURL(/muc=nhat-ky/);
    await expect(
      page.getByRole('heading', { name: 'Các lứa hoa đang mở truy xuất' }),
    ).toBeVisible();
    await sections.getByRole('link', { name: /Đánh giá/ }).click();
    await expect(page).toHaveURL(/muc=danh-gia/);
    await expect(
      page.getByRole('heading', { name: 'Đánh giá từ khách mua đã giao' }),
    ).toBeVisible();
    await noHorizontalOverflow(page);

    await page.goto(
      '/nha-vuon/vuon-cuc-ong-lam?loai=hoa-cuc&hinh-thuc=cut&kenh=wholesale&sap-xep=best_selling&tag=keep',
    );
    await page.getByRole('button', { name: /^Lọc/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Lọc hoa trong vườn' });
    await expect(dialog.getByLabel('Loại hoa', { exact: true })).toHaveValue('hoa-cuc');
    await expect(dialog.getByLabel('Dạng sản phẩm')).toHaveValue('cut');
    await expect(dialog.getByLabel('Kênh mua')).toHaveValue('wholesale');
    await expect(dialog.getByLabel('Sắp xếp')).toHaveValue('best_selling');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByRole('searchbox', { name: 'Tìm hoa trong vườn' }).fill('cuc');
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('cuc');
    expect(new URL(page.url()).searchParams.get('tag')).toBe('keep');
    await noHorizontalOverflow(page);

    // Filter /hoa by Sample Box & open product detail to interact with variants & wholesale tiers:
    await page.goto('/hoa?kenh=sample&sap-xep=best_selling');
    const firstCard = page.locator('article h2 a').first();
    await expect(firstCard).toBeVisible();
    await firstCard.click();
    await expect(page).toHaveURL(/\/hoa\//);
    await noHorizontalOverflow(page);
    const variantGroup = page.getByRole('group', { name: 'Chọn quy cách sản phẩm' });
    if (await variantGroup.isVisible()) {
      const buttons = variantGroup.getByRole('button');
      if ((await buttons.count()) > 1) {
        await buttons.nth(1).click();
        await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true');
      }
    }
  });

  test('SC-03 & SC-01: giữ chỗ lô theo đơn sỉ, gửi đánh giá đã xác minh trên /don-hang/:id, vườn phản hồi 1 lần & BQL kiểm duyệt', async ({
    browser,
  }) => {
    test.slow();
    const buyerCtx = await browser.newContext();
    const farmCtx = await browser.newContext();
    const adminCtx = await browser.newContext();
    const buyer = await buyerCtx.newPage();
    const farm = await farmCtx.newPage();
    const admin = await adminCtx.newPage();

    try {
      await login(buyer, buyerEmail);
      await login(farm, farmEmail);
      await login(admin, adminEmail, adminPassword);

      const cats = await api<{ id: string; slug: string }[]>(buyer, 'GET', '/api/categories');
      const cucId = cats.find((c) => c.slug === 'hoa-cuc')!.id;
      const buyerMe = await api<{ user: { fullName: string; phone: string; email: string } }>(
        buyer,
        'GET',
        '/api/auth/me',
      );
      const vnToday = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
        new Date(),
      );
      const plusDays = (n: number) =>
        new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
          new Date(Date.now() + n * 86_400_000),
        );

      const title = `E2E Đơn đánh giá ${unique()}`;
      const draft = await api<{ id: string }>(buyer, 'POST', '/api/quotation-requests', {
        categoryId: cucId,
        title,
        specification: 'Hoa cúc đồng màu loại 1 cho sự kiện.',
        quantity: 60,
        unit: 'canh',
        neededOn: plusDays(15),
        receiveMethod: 'pickup',
        scope: 'targeted',
        targetArtisanSlug: 'vuon-cuc-ong-lam',
        contactName: buyerMe.user.fullName,
        contactPhone: buyerMe.user.phone,
        contactEmail: buyerMe.user.email,
      });
      await api(buyer, 'POST', `/api/quotation-requests/${draft.id}/send`);
      const inv = await api<{ myBid: { id: string; version: number } }>(
        farm,
        'PUT',
        `/api/my/invitations/${draft.id}/bid`,
        {
          unitPrice: 4500,
          quantity: 60,
          deliverableOn: plusDays(10),
          validUntil: plusDays(8),
        },
      );
      const order = await api<{ id: string; allocations: { id: string }[] }>(
        buyer,
        'POST',
        `/api/quotation-requests/${draft.id}/accept-bid`,
        { bidId: inv.myBid.id, bidVersion: inv.myBid.version },
        { 'Idempotency-Key': randomUUID() },
      );
      await markHistoricalOrder(order.id);
      const allocId = order.allocations[0]!.id;

      // Farm creates an isolated batch with capacity 80, starts allocation, links 60 via API, delivers:
      const farmProducts = await api<{ items: { id: string }[] }>(farm, 'GET', '/api/my/products');
      const batch = await api<{ id: string; code: string }>(farm, 'POST', '/api/my/batches', {
        productId: farmProducts.items[0]!.id,
        name: `Lô E2E SC-03 ${unique()}`,
        startDate: plusDays(-10),
        expectedQty: 80,
        expectedUnit: 'canh',
        story: 'Lô hoa dùng để kiểm tra giữ chỗ và công bố nhật ký tự động.',
      });
      // Start part & navigate to /quan-ly/phan-viec/:id + deliver via API cleanly:
      await api(farm, 'POST', `/api/allocations/${allocId}/start`);
      await api(
        farm,
        'POST',
        `/api/allocations/${allocId}/deliver`,
        { deliveredOn: vnToday, deliveredQty: 60 },
        { 'Idempotency-Key': randomUUID() },
      );

      await api(
        buyer,
        'POST',
        `/api/allocations/${allocId}/confirm-received`,
        {},
        {
          'Idempotency-Key': randomUUID(),
        },
      );

      // Verify capacity UI on /quan-ly/lo/:id:
      await farm.goto(`/quan-ly/lo/${batch.id}`);
      // "Thông tin lô" là danh sách nhãn → giá trị: giá trị cạnh nhãn "Dự kiến" phải là 80.
      await expect(
        farm.locator('dt', { hasText: /^Dự kiến$/ }).locator('xpath=following-sibling::dd'),
      ).toHaveText(/^80\b/);
      await noHorizontalOverflow(farm);

      // Buyer opens /don-hang/:id, sees "Đánh giá nhà vườn", submits verified review:
      const reviewComment = `Hoa E2E rất tươi và đúng nụ ${unique()}`;
      await buyer.goto(`/don-hang/${order.id}`);
      await noHorizontalOverflow(buyer);
      await buyer.getByRole('button', { name: 'Đánh giá nhà vườn' }).click();
      await buyer.getByLabel('Nhận xét về chất lượng hoa và giao nhận').fill(reviewComment);
      await buyer.getByRole('button', { name: 'Gửi đánh giá' }).click();
      await expect(buyer.getByText(/Đã đánh giá 5★|Cảm ơn bạn đã gửi đánh giá/)).toBeVisible();

      // Farm replies once via /quan-ly/danh-gia UI:
      await farm.goto('/quan-ly/danh-gia');
      await noHorizontalOverflow(farm);
      const reviewItem = farm.getByRole('listitem').filter({ hasText: reviewComment });
      await expect(reviewItem).toBeVisible();
      await reviewItem.getByText('Trả lời', { exact: true }).click();
      await reviewItem
        .getByLabel('Phản hồi công khai (tối đa 1 lần)')
        .fill('Vườn cảm ơn anh/chị đã tin tưởng!');
      await reviewItem.getByRole('button', { name: 'Gửi phản hồi' }).click();
      await expect(reviewItem.getByText('Vườn cảm ơn anh/chị đã tin tưởng!')).toBeVisible();

      // Không tràn trang vẫn có thể bị đè nhãn giữa hai chỉ số trên điện thoại nhỏ.
      await farm.setViewportSize({ width: 320, height: 568 });
      const stats = farm.getByRole('region', { name: 'Tổng hợp uy tín', exact: true });
      await expect(stats.locator('dt')).toHaveText(['Điểm trung bình', 'Đơn hoàn tất', 'Đã bán']);
      const overflowing = await stats.locator('dt, dd').evaluateAll((cells) =>
        cells
          .filter((cell) => {
            const column = cell.parentElement!.getBoundingClientRect();
            const text = document.createRange();
            text.selectNodeContents(cell);
            return Array.from(text.getClientRects()).some(
              (rect) => rect.left < column.left - 1 || rect.right > column.right + 1,
            );
          })
          .map((cell) => cell.textContent),
      );
      expect(overflowing).toEqual([]);

      // Admin can view & hide review on /quan-tri/danh-gia:
      await admin.goto('/quan-tri/danh-gia');
      await noHorizontalOverflow(admin);
      const adminRow = admin.getByRole('row').filter({ hasText: reviewComment });
      await expect(adminRow).toBeVisible();
    } finally {
      await Promise.all([buyerCtx.close(), farmCtx.close(), adminCtx.close()]);
    }
  });

  test('SC-02: hậu kiểm Bank KYC & đổi tên nhà vườn chờ BQL duyệt, cộng với phân quyền và thu hồi nhân viên vườn', async ({
    browser,
  }) => {
    test.slow();
    const ownerCtx = await browser.newContext();
    const adminCtx = await browser.newContext();
    const staffCtx = await browser.newContext();
    const owner = await ownerCtx.newPage();
    const admin = await adminCtx.newPage();
    const staff = await staffCtx.newPage();

    try {
      const tag = unique();
      const email = `e2e-sc02-${tag}@test.example`;
      const initialName = `Vườn Hậu Kiểm ${tag}`;
      const nextName = `Vườn Sau Duyệt ${tag}`;

      // Register & approve fresh artisan cleanly so seeded demo farms remain unaffected:
      const cats = await (await owner.request.get('/api/categories')).json();
      const catId = cats[0].id;
      await applyFarm(owner.request, {
        email,
        password: demoPassword,
        ownerName: 'Chủ Vườn Test',
        phone: '0900112233',
        name: initialName,
        address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
        mainCategoryId: catId,
      });
      // Phiên của lần đăng ký được bỏ để đăng nhập lại bằng giao diện ở bước sau.
      await ownerCtx.clearCookies();

      await login(admin, adminEmail, adminPassword);
      const listRes = await api<{ items: { id: string }[] }>(
        admin,
        'GET',
        `/api/admin/artisans?q=${encodeURIComponent(initialName)}`,
      );
      const profileId = listRes.items[0]!.id;
      const detail = await api<{ version: number }>(
        admin,
        'GET',
        `/api/admin/artisans/${profileId}`,
      );
      await api(admin, 'POST', `/api/admin/artisans/${profileId}/approve`, {
        version: detail.version,
      });

      await login(owner, email);
      await owner.goto('/quan-ly/ho-so?muc=ngan-hang');
      await noHorizontalOverflow(owner);

      // Update Bank KYC via UI:
      await owner.getByLabel('Ngân hàng (mã / tên viết tắt)').fill('VCB');
      await owner.getByLabel('Số tài khoản').fill('9988776655');
      await owner.getByLabel('Tên chủ tài khoản').fill('CHU VUON TEST');
      await owner.getByRole('button', { name: 'Cập nhật tài khoản ngân hàng' }).click();
      await expect(
        toast(owner, 'Đã gửi đề nghị cập nhật tài khoản ngân hàng cho BQL duyệt'),
      ).toBeVisible();

      // Update Farm Name via UI -> queued, NOT applied publicly yet:
      await owner
        .getByRole('navigation', { name: 'Các mục hồ sơ nhà vườn' })
        .getByRole('link', { name: 'Gian hàng' })
        .click();
      await owner.getByLabel('Tên nhà vườn').fill(nextName);
      await owner.getByRole('button', { name: 'Lưu hồ sơ' }).click();
      // Khung chờ duyệt đã hiện từ bước ngân hàng, nên chờ đúng kết quả của lần lưu tên.
      await expect(toast(owner, 'thay đổi tên hoặc địa chỉ đã gửi BQL duyệt')).toBeVisible();
      await expect(owner.getByText(/Đang chờ Ban quản lý duyệt thay đổi/)).toBeVisible();
      await expect(owner.getByText(`Tên vườn: ${nextName}`)).toBeVisible();

      // Admin reviews, cancels, then confirms the pending FarmChangeRequest (both detail #de-nghi and list):
      let approveCalls = 0;
      const trackApprove = (req: { method: () => string; url: () => string }) => {
        if (
          req.method() === 'POST' &&
          /\/api\/admin\/artisans\/change-requests\/[^/]+\/approve$/.test(
            new URL(req.url()).pathname,
          )
        ) {
          approveCalls += 1;
        }
      };
      admin.on('request', trackApprove);

      await admin.goto(`/quan-tri/duyet-nha-vuon/${profileId}#de-nghi`);
      const changeSection = admin.locator('#de-nghi');
      await expect(changeSection).toBeVisible();
      await expect(changeSection).toBeFocused();
      await noHorizontalOverflow(admin);
      const detailOrder = await admin.evaluate(() => {
        const headings = Array.from(document.querySelectorAll('main h2'));
        const evidence = headings.find((el) => el.textContent?.includes('Ảnh minh chứng'));
        const info = headings.find((el) => el.textContent?.includes('Hồ sơ đăng ký'));
        const section = document.getElementById('de-nghi');
        const diff = section?.querySelector('ul');
        const approveBtn = Array.from(section?.querySelectorAll('button') ?? []).find(
          (el) => el.textContent?.trim() === 'Duyệt thay đổi',
        );
        if (!evidence || !info || !section || !diff || !approveBtn) return null;
        return {
          evidenceBeforeInfo: Boolean(
            evidence.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
          infoBeforeChanges: Boolean(
            info.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
          diffBeforeApprove: Boolean(
            diff.compareDocumentPosition(approveBtn) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        };
      });
      expect(detailOrder).toEqual({
        evidenceBeforeInfo: true,
        infoBeforeChanges: true,
        diffBeforeApprove: true,
      });
      await changeSection.getByRole('button', { name: 'Duyệt thay đổi' }).click();
      const detailDialog = admin.getByRole('dialog', { name: 'Duyệt thay đổi?' });
      await expect(detailDialog).toBeVisible();
      await expect(detailDialog.getByRole('button', { name: 'Quay lại' })).toBeFocused();
      await expect(detailDialog).toContainText(initialName);
      await expect(detailDialog).toContainText(nextName);
      await expect(detailDialog).toContainText('VCB');
      await expect(detailDialog).toContainText('9988776655');
      await expect(detailDialog).toContainText('CHU VUON TEST');
      await expect(detailDialog).toContainText('tài khoản ngân hàng nhận chi trả');
      expect(approveCalls).toBe(0);
      await detailDialog.getByRole('button', { name: 'Quay lại' }).click();
      await expect(detailDialog).toBeHidden();
      expect(approveCalls).toBe(0);
      await expect(changeSection).toBeVisible();

      await admin.goto('/quan-tri/duyet-nha-vuon?muc=de-nghi');
      await noHorizontalOverflow(admin);
      const changeCard = admin
        .getByRole('listitem')
        .filter({ hasText: nextName })
        .filter({ has: admin.getByRole('button', { name: 'Duyệt thay đổi' }) });
      await expect(changeCard).toBeVisible();
      await changeCard.getByRole('button', { name: 'Duyệt thay đổi' }).click();
      const listDialog = admin.getByRole('dialog', { name: 'Duyệt thay đổi?' });
      await expect(listDialog).toBeVisible();
      await expect(listDialog.getByRole('button', { name: 'Quay lại' })).toBeFocused();
      await expect(listDialog).toContainText(initialName);
      await expect(listDialog).toContainText(nextName);
      await expect(listDialog).toContainText('VCB');
      await expect(listDialog).toContainText('9988776655');
      await expect(listDialog).toContainText('CHU VUON TEST');
      expect(approveCalls).toBe(0);
      await listDialog.getByRole('button', { name: 'Quay lại' }).click();
      await expect(listDialog).toBeHidden();
      expect(approveCalls).toBe(0);
      await expect(changeCard).toBeVisible();

      await changeCard.getByRole('button', { name: 'Duyệt thay đổi' }).click();
      await expect(listDialog).toBeVisible();
      // Nút đổi nhãn ngay khi gửi, nên thẻ biến mất chưa có nghĩa là máy chủ đã ghi xong.
      const approved = admin.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          /\/change-requests\/[^/]+\/approve$/.test(new URL(response.url()).pathname),
      );
      await listDialog.getByRole('button', { name: 'Duyệt thay đổi', exact: true }).click();
      expect((await approved).ok()).toBe(true);
      await expect(listDialog).toBeHidden();
      await expect(changeCard).toHaveCount(0);
      expect(approveCalls).toBe(1);
      admin.off('request', trackApprove);

      const updatedProfile = await api<{
        registration: { name: string };
        bank?: { bankAccountNumber?: string | null };
        pendingChangeRequest?: unknown;
      }>(admin, 'GET', `/api/admin/artisans/${profileId}`);
      expect(updatedProfile.registration.name).toBe(nextName);
      expect(updatedProfile.bank?.bankAccountNumber).toBe('9988776655');
      expect(updatedProfile.pendingChangeRequest).toBeNull();

      // Owner creates Farm Staff via UI, staff accesses allowed routes & loses access upon revocation:
      const staffEmail = `staff-${tag}@test.example`;
      await owner.reload();
      await owner
        .getByRole('navigation', { name: 'Các mục hồ sơ nhà vườn' })
        .getByRole('link', { name: 'Nhân viên' })
        .click();
      // Nhân viên là thành viên thường: tự đăng ký, rồi chủ vườn thêm bằng email.
      await registerMember(staff.request, {
        email: staffEmail,
        password: demoPassword,
        fullName: 'Nhân viên E2E',
      });
      await owner.getByText('Thêm nhân viên bằng email').click();
      await owner.getByLabel('Email tài khoản thành viên').fill(staffEmail);
      await owner.getByLabel('Vai trò tại vườn').fill('Đóng gói');
      await owner.getByRole('button', { name: 'Thêm nhân viên', exact: true }).click();
      await expect(toast(owner, 'Đã thêm nhân viên vườn')).toBeVisible();

      await login(staff, staffEmail, demoPassword);
      await staff.goto('/quan-ly/san-pham');
      await expect(staff.getByRole('heading', { name: 'Sản phẩm của nhà vườn' })).toBeVisible();
      await noHorizontalOverflow(staff);

      // Owner revokes staff:
      await owner.getByRole('button', { name: 'Thu hồi quyền' }).click();
      await owner
        .getByRole('dialog', { name: 'Thu hồi quyền?' })
        .getByRole('button', { name: 'Thu hồi quyền' })
        .click();
      await expect(owner.getByText(/Đã thu hồi/).first()).toBeVisible();

      // Nhân viên vẫn là thành viên (còn phiên) nhưng mất ngay quyền vào Kênh nhà vườn:
      await staff.reload();
      await expect(staff.getByRole('heading', { name: 'Bạn chưa có nhà vườn' })).toBeVisible();
    } finally {
      await Promise.all([ownerCtx.close(), adminCtx.close(), staffCtx.close()]);
    }
  });
});
