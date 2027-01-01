import { markHistoricalOrder, test } from './fixtures';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chooseSuggestion } from './combobox';
import { confirmAction } from './confirm';
import { expect, type Page } from '@playwright/test';
import { verifyBuyer } from './verification';
import pg from 'pg';
import { e2eDatabaseUrl } from '../../scripts/e2e-database.mjs';
import { totpCode } from './totp';

const demoPassword = 'Demo12345';
const adminEmail = 'quantri@vbloom.example';
const adminPassword = 'Admin12345';
const buyerEmail = 'khachmua1@demo.vbloom.example';
const growerEmail = 'vuoncuclam@demo.vbloom.example';

async function login(page: Page, email: string, password = demoPassword) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}

const vnDay = (offset = 0) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

test('KB-03: ba vườn chào giá, BQL gửi phương án, khách chấp nhận và ba phần được giao', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const buyer = await browser.newPage();
  const admin = await browser.newPage();
  const growers = await Promise.all([browser.newPage(), browser.newPage(), browser.newPage()]);
  const emails = [growerEmail, 'cuc-minh@demo.vbloom.example', 'cuchoamixanh@demo.vbloom.example'];
  const quantities = [2000, 2500, 1500];
  const title = 'Đặt 5.000 cành cúc ' + randomUUID().slice(0, 8);
  try {
    await login(buyer, buyerEmail);
    await buyer.goto('/yeu-cau-bao-gia/tao');
    await chooseSuggestion(buyer, 'Phân loại hoa', 'hoa cuc', 'Hoa cúc');
    await buyer.getByLabel('Tiêu đề', { exact: true }).fill(title);
    await buyer
      .getByLabel('Mô tả quy cách')
      .fill('Cúc vàng cắt cành, chọn hoa đều và chia từng bó tại vườn.');
    await buyer.getByLabel('Số lượng', { exact: true }).fill('5000');
    await buyer.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await buyer.getByLabel('Ngày cần giao').fill(vnDay(10));
    await expect(buyer.getByRole('status').filter({ hasText: /nhà vườn phù hợp/ })).toBeVisible();
    await buyer.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await buyer.getByRole('button', { name: 'Gửi yêu cầu báo giá' }).click();
    await confirmAction(buyer, 'Gửi yêu cầu');
    await expect(buyer.getByText('Đã gửi yêu cầu báo giá.')).toBeVisible();
    const id = new URL(buyer.url()).pathname.split('/').at(-1);
    for (const [index, grower] of growers.entries()) {
      await login(grower, emails[index]!);
      await grower.goto(`/quan-ly/yeu-cau-nhan-duoc/${id}`);
      await expect(grower.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await grower.getByLabel(/^Đơn giá \(đồng/).fill(String(2100 + index * 100));
      await grower.getByLabel('Số lượng cung ứng').fill(String(quantities[index]));
      await grower.getByLabel('Ngày giao được').fill(vnDay(5));
      await grower.getByLabel('Ngày hết hiệu lực').fill(vnDay(4));
      await grower.getByRole('button', { name: 'Gửi chào giá' }).click();
      await expect(grower.getByRole('status').filter({ hasText: 'Đã lưu chào giá' })).toBeVisible();
    }

    await buyer.reload();
    await buyer.getByRole('button', { name: 'Nhờ BQL điều phối' }).click();
    await confirmAction(buyer, 'Nhờ BQL điều phối');
    await expect(buyer.getByText('BQL lập phương án cung ứng từ các chào giá.')).toBeVisible();
    await login(admin, adminEmail, adminPassword);
    await admin.goto('/quan-tri/dieu-phoi');
    await admin.getByLabel('Tìm kiếm', { exact: true }).fill(title);
    await expect(admin).toHaveURL(/tim=/);
    await admin.getByRole('link', { name: title }).click();
    // Nút Lưu phương án luôn bấm được; tổng không hợp lệ thì báo lỗi tại chỗ, chưa gọi API.
    await expect(admin.getByRole('button', { name: 'Lưu phương án' })).toBeEnabled();
    await admin.getByRole('button', { name: 'Lưu phương án' }).click();
    await expect(
      admin.getByRole('alert').filter({ hasText: 'Nhập số lượng cho ít nhất một nhà vườn.' }),
    ).toBeVisible();
    await admin.getByRole('button', { name: 'Điền gợi ý phân bổ' }).click();
    await expect(admin.getByRole('status').filter({ hasText: /5\.000 \/ 5\.000/ })).toBeVisible();
    await admin.getByRole('button', { name: 'Lưu phương án' }).click();
    // Mở sửa bản nháp: ẩn lệnh gửi trong lúc chỉnh để không gửi nhầm bản cũ, hủy sửa rồi mới gửi bản đã lưu.
    await admin.getByRole('button', { name: 'Sửa phương án' }).click();
    await expect(admin.getByRole('button', { name: 'Gửi phương án cho khách' })).toHaveCount(0);
    await expect(
      admin.getByText('Lưu phương án để cập nhật thay đổi rồi mới gửi cho khách.'),
    ).toBeVisible();
    const firstAllocation = admin.locator('#phuong-an input[type="number"]').first();
    const originalQty = Number(await firstAllocation.inputValue());
    await firstAllocation.fill(String(originalQty - 100));
    await expect(admin.getByRole('status').filter({ hasText: /4\.900 \/ 5\.000/ })).toBeVisible();
    await admin.getByRole('button', { name: 'Hủy sửa' }).click();
    await expect(admin.getByRole('button', { name: 'Hủy sửa' })).toHaveCount(0);
    await expect(admin.locator('#phuong-an')).toContainText('Nháp, 5.000 cành');
    await admin.getByRole('button', { name: 'Gửi phương án cho khách' }).click();
    await confirmAction(admin, 'Gửi phương án cho khách');
    await expect(admin.getByText(/Chờ khách duyệt/)).toBeVisible();

    await buyer.reload();
    await buyer.getByRole('button', { name: 'Chấp nhận phương án' }).click();
    await confirmAction(buyer, 'Chấp nhận phương án');
    await expect(buyer).toHaveURL(/\/don-hang\//);
    const orderId = new URL(buyer.url()).pathname.split('/').at(-1);
    await markHistoricalOrder(orderId!);
    for (const grower of growers) {
      const ownOrder = await (await grower.request.get(`/api/orders/${orderId}`)).json();
      const quantity = ownOrder.allocations[0].quantity as number;
      const products = await (await grower.request.get('/api/my/products')).json();
      const product = products.items.find(
        (p: { category?: { slug: string } }) => p.category?.slug === 'hoa-cuc',
      );
      expect(product).toBeTruthy();
      const headers = { 'X-vCraft-Request': '1' };
      const created = await grower.request.post('/api/my/batches', {
        headers,
        data: {
          productId: product.id,
          name: `Lô dùng cho KB-03 ${randomUUID().slice(0, 8)}`,
          startDate: vnDay(),
          expectedQty: quantity,
          expectedUnit: 'canh',
          story: 'Lô hoa tại Tây Tựu dùng để kiểm tra việc giữ chỗ và giao theo phương án.',
        },
      });
      expect(created.status()).toBe(201);
      const lot = await created.json();
      const progress = await grower.request.post(`/api/my/batches/${lot.id}/milestones`, {
        headers,
        multipart: {
          stage: 'Đóng gói',
          doneOn: vnDay(),
          requestKey: randomUUID(),
          files: {
            name: 'hoa.jpg',
            mimeType: 'image/jpeg',
            buffer: await readFile('apps/api/seed-assets/photos/f61103982.jpg'),
          },
        },
      });
      expect(progress.status()).toBe(201);
      const published = await grower.request.post(`/api/my/batches/${lot.id}/publish`, { headers });
      expect(published.ok(), await published.text()).toBe(true);
      await grower.goto(`/quan-ly/phan-viec/${orderId}`);
      await grower.getByRole('button', { name: 'Bắt đầu phần việc' }).click();
      await grower.getByText('Liên kết lô hoa', { exact: true }).click();
      await grower.getByRole('checkbox', { name: new RegExp(lot.code) }).check();
      await grower.getByRole('button', { name: 'Lưu liên kết lô' }).click();
      await expect(
        grower.getByRole('status').filter({ hasText: 'Đã lưu liên kết lô' }),
      ).toBeVisible();
      await grower.getByText('Ghi nhận giao hàng', { exact: true }).click();
      await grower.getByLabel('Ngày giao thực tế').fill(vnDay());
      await grower.getByRole('button', { name: 'Xác nhận đã giao' }).click();
      await confirmAction(grower, 'Ghi nhận đã giao');
      await expect(grower.getByText('Đã giao', { exact: true }).last()).toBeVisible();
    }
    await buyer.reload();
    await expect(buyer.getByText('3/3', { exact: true })).toBeVisible();
    await expect(buyer.getByRole('link', { name: /TT-/ })).toHaveCount(3);
    await buyer.goto('/khach-hang');
    const recent = buyer.getByRole('table', { name: 'Đơn gần đây' });
    await expect(recent.getByRole('row').filter({ hasText: title })).toContainText('Đã giao');
    await admin.goto(`/quan-tri/don-hang/${orderId}`);
    await expect(admin.getByText('3/3', { exact: true })).toBeVisible();
  } finally {
    await Promise.all([buyer, admin, ...growers].map((page) => page.close()));
  }
});

test('KB-05: đăng ký, từ chối, nộp lại, duyệt và mở hồ sơ trên bản đồ', async ({ browser }) => {
  test.setTimeout(60_000);
  const owner = await browser.newPage();
  const admin = await browser.newPage();
  const token = randomUUID().slice(0, 8);
  const name = 'Vườn kiểm duyệt ' + token;
  const email = `vuonkiemduyet-${token}@demo.vbloom.example`;
  const photo = 'apps/api/seed-assets/photos/f61103982.jpg';
  try {
    // Một tài khoản thành viên duy nhất: đăng ký tối thiểu, xác minh email, rồi mở nhà vườn.
    await owner.goto('/dang-ky');
    await owner.getByLabel('Họ và tên', { exact: true }).fill('Chủ hộ kiểm duyệt');
    await owner.getByLabel('Email', { exact: true }).fill(email);
    await owner.getByLabel('Mật khẩu', { exact: true }).fill(demoPassword);
    await owner.getByRole('checkbox', { name: /Nghị định 13/ }).check();
    await owner.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await expect(owner).toHaveURL('/khach-hang');
    await verifyBuyer(owner.request, email);
    await owner.goto('/mo-nha-vuon');
    await owner.getByLabel('Số điện thoại', { exact: true }).fill('0912345678');
    await owner.getByLabel('Tên nhà vườn', { exact: true }).fill(name);
    await owner.getByLabel('Địa chỉ vườn tại Tây Tựu').fill('Phường Tây Tựu, Hà Nội');
    await owner.getByLabel('Loại hoa chính').selectOption({ label: 'Hoa cúc' });
    await owner.getByLabel('Ảnh minh chứng', { exact: true }).setInputFiles(photo);
    await owner.getByRole('button', { name: 'Gửi hồ sơ nhà vườn' }).click();
    await owner.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(owner).toHaveURL('/quan-ly/ho-so');
    await expect(owner.getByRole('heading', { name: 'Đang chờ Ban quản lý duyệt' })).toBeVisible();

    await login(admin, adminEmail, adminPassword);
    await admin.goto('/quan-tri/duyet-nha-vuon');
    await admin.getByLabel('Tìm kiếm', { exact: true }).fill(name);
    await expect(admin).toHaveURL(/tim=/);
    await admin.getByRole('link', { name }).click();
    await admin.getByRole('button', { name: 'Từ chối hồ sơ', exact: true }).click();
    await confirmAction(admin, 'Từ chối hồ sơ', (dialog) =>
      dialog.getByLabel('Lý do từ chối hồ sơ').fill('Bổ sung số thửa vườn trong phần địa chỉ.'),
    );
    await expect(admin.getByText(/Lý do xét duyệt/)).toContainText('Bổ sung số thửa');

    // Đăng nhập lại: thành viên có nhà vườn bị từ chối vẫn về /khach-hang, hồ sơ nằm ở Kênh nhà vườn.
    await owner.context().clearCookies();
    await login(owner, email);
    await expect(owner).toHaveURL('/khach-hang');
    await owner.goto('/quan-ly/ho-so');
    await expect(owner.getByRole('heading', { name: 'Hồ sơ bị từ chối' })).toBeVisible();
    await expect(owner.getByRole('link', { name: 'Bổ sung ảnh', exact: true })).toHaveAttribute(
      'href',
      '#minh-chung',
    );
    await owner.getByLabel('Địa chỉ vườn', { exact: true }).fill('Thửa 6, phường Tây Tựu, Hà Nội');
    await expect(owner.getByRole('button', { name: 'Lưu trước khi nộp lại' })).toBeVisible();
    await owner.getByRole('button', { name: 'Lưu hồ sơ' }).click();
    await expect(owner.getByRole('status').filter({ hasText: 'Đã lưu hồ sơ' })).toBeVisible();
    await owner.getByRole('button', { name: 'Nộp lại hồ sơ' }).click();
    await expect(owner.getByRole('heading', { name: 'Đang chờ Ban quản lý duyệt' })).toBeVisible();

    await admin.reload();
    await admin.getByRole('button', { name: 'Duyệt hồ sơ', exact: true }).click();
    await confirmAction(admin, 'Duyệt hồ sơ');
    await expect(admin.getByText('Hoạt động', { exact: true })).toBeVisible();
    await owner.reload();
    await owner
      .getByLabel('Câu chuyện của vườn')
      .fill(
        'Gia đình trồng hoa qua nhiều mùa tại làng hoa Tây Tựu và đón khách tìm hiểu cách chăm hoa. Vào vụ, cả nhà cùng lên luống, chăm nụ và bó hoa để giao trong ngày.',
      );
    await owner.getByRole('button', { name: 'Lưu hồ sơ' }).click();
    const sections = owner.getByRole('navigation', { name: 'Các mục hồ sơ nhà vườn' });
    await sections.getByRole('link', { name: 'Ảnh nhà vườn' }).click();
    await owner.getByLabel('Ảnh đại diện', { exact: true }).setInputFiles(photo);
    const avatarEditor = owner
      .getByRole('heading', { name: 'Ảnh đại diện', exact: true })
      .locator('xpath=following-sibling::div[1]');
    await avatarEditor.getByRole('button', { name: 'Thêm ảnh', exact: true }).click();
    await owner.getByLabel('Ảnh vườn', { exact: true }).setInputFiles(photo);
    const gardenEditor = owner
      .getByRole('heading', { name: 'Ảnh vườn', exact: true })
      .locator('xpath=following-sibling::div[1]');
    await gardenEditor.getByRole('button', { name: 'Thêm ảnh', exact: true }).click();
    await sections.getByRole('link', { name: 'Vị trí vườn' }).click();
    await owner.getByLabel('Vĩ độ').fill('21.065');
    await owner.getByLabel('Kinh độ').fill('105.729');
    await owner.getByRole('button', { name: 'Lưu vị trí' }).click();
    await expect(owner.getByRole('link', { name: 'Mở hồ sơ công khai' })).toBeVisible();
    await owner.getByRole('link', { name: 'Mở hồ sơ công khai' }).click();
    await owner.locator('a[href^="/ban-do?vuon="]').filter({ hasText: 'Bản đồ' }).click();
    await expect(owner).toHaveURL(/ban-do\?vuon=/);
    await expect(owner.getByRole('complementary', { name: 'Chi tiết ' + name })).toBeVisible();
    await expect(owner.getByRole('heading', { name: 'Vườn hoa Tây Tựu', level: 1 })).toBeVisible();
    await expect(
      owner.getByRole('button', { name: name + ': Không đón khách tham quan' }),
    ).toBeVisible();
  } finally {
    await Promise.all([owner.close(), admin.close()]);
  }
});

test('KB-07: BQL phát hành tin nội bộ và công khai, đúng đối tượng mới đọc được', async ({
  browser,
}) => {
  const admin = await browser.newPage();
  const buyer = await browser.newPage();
  const grower = await browser.newPage();
  const token = randomUUID().slice(0, 8);
  const internal = 'Lịch cúp điện nội bộ ' + token;
  const publicTitle = 'Lịch mở chợ hoa ' + token;
  try {
    await login(admin, adminEmail, adminPassword);
    const publish = async (title: string, scope: string) => {
      await admin.goto('/quan-tri/tin?tao=1');
      await admin.getByLabel('Tiêu đề tin').fill(title);
      await admin.getByLabel('Chuyên mục').selectOption('lich-cup-dien-nuoc');
      await admin.getByLabel('Phạm vi xem').selectOption(scope);
      await admin
        .getByLabel('Nội dung', { exact: true })
        .fill('Thông báo thử cho lịch hoạt động của làng hoa Tây Tựu.');
      await admin.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
      await admin.getByRole('button', { name: 'Công bố tin' }).click();
      await confirmAction(admin, 'Công bố tin');
      const article = admin.getByRole('link', { name: 'Mở bài đã công bố' });
      await expect(article).toBeVisible();
      if (scope === 'internal') {
        await admin.getByRole('button', { name: 'Ghim tin', exact: true }).click();
        await expect(admin.getByRole('button', { name: 'Bỏ ghim tin' })).toBeVisible();
      }
      return (await article.getAttribute('href'))!;
    };
    const internalPath = await publish(internal, 'internal');
    const publicPath = await publish(publicTitle, 'public');
    await login(grower, growerEmail);
    // Chủ vườn là thành viên: vào Kênh nhà vườn để thấy tin nội bộ ghim.
    await grower.goto('/quan-ly');
    await expect(grower.getByRole('link', { name: internal }).first()).toBeVisible();
    await grower.goto(internalPath);
    await expect(grower.getByRole('heading', { name: internal, exact: true })).toBeVisible();
    await login(buyer, buyerEmail);
    await buyer.goto(internalPath);
    await expect(buyer.getByRole('heading', { name: internal, exact: true })).toHaveCount(0);
    const denied = await buyer.request.get('/api/news/' + internalPath.split('/').at(-1));
    expect(denied.status()).toBe(404);
    await buyer.goto(publicPath);
    await expect(buyer.getByRole('heading', { name: publicTitle, exact: true })).toBeVisible();
  } finally {
    await Promise.all([admin.close(), buyer.close(), grower.close()]);
  }
});

test('NT-ADM-02-5: tin chứa thẻ script hiển thị như chữ thường và không chạy', async ({
  browser,
}) => {
  const admin = await browser.newPage();
  const reader = await browser.newPage();
  const token = randomUUID().slice(0, 8);
  const title = 'Tin thử mã ' + token;
  const script = "<script>window.__xss='script'</script>";
  const image = `<img src=x onerror="window.__xss='img'">`;
  const dialogs: string[] = [];
  reader.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  try {
    await login(admin, adminEmail, adminPassword);
    await admin.goto('/quan-tri/tin?tao=1');
    await admin.getByLabel('Tiêu đề tin').fill(title);
    await admin.getByLabel('Chuyên mục').selectOption('lich-cup-dien-nuoc');
    await admin.getByLabel('Phạm vi xem').selectOption('public');
    await admin
      .getByLabel('Nội dung', { exact: true })
      .fill(`Nội dung thử ${token}. ${script} ${image} Hết tin.`);
    await admin.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
    await admin.getByRole('button', { name: 'Công bố tin' }).click();
    await confirmAction(admin, 'Công bố tin');
    const path = (await admin
      .getByRole('link', { name: 'Mở bài đã công bố' })
      .getAttribute('href'))!;
    await reader.goto(path);
    await expect(reader.getByRole('heading', { name: title, exact: true })).toBeVisible();
    // Mã hiện nguyên văn như chữ; không có thẻ script/img được dựng, không biến nào bị gán, không hộp thoại.
    // Các project chạy song song nên trang có thể liệt kê tin của project khác: chỉ xét đoạn mang mã của lượt này.
    const body = reader.getByText(`Nội dung thử ${token}.`, { exact: false }).first();
    await expect(body).toBeVisible();
    await expect(body).toContainText(script);
    await expect(body).toContainText(image);
    await expect(body).toContainText('Hết tin.');
    expect(await reader.locator('main script').count()).toBe(0);
    expect(await reader.locator('main img[src="x"]').count()).toBe(0);
    expect(
      await reader.evaluate(() => (window as unknown as { __xss?: string }).__xss),
    ).toBeUndefined();
    expect(dialogs).toEqual([]);
    // Trang danh sách tin (có phần trích) cũng không chạy mã.
    await reader.goto('/tin-tuc');
    expect(
      await reader.evaluate(() => (window as unknown as { __xss?: string }).__xss),
    ).toBeUndefined();
  } finally {
    await Promise.all([admin.close(), reader.close()]);
  }
});

test('KB-06: tài khoản bị khóa mất phiên, mở khóa và đặt lại mật khẩu', async ({ browser }) => {
  test.setTimeout(90_000); // thêm bước bật xác thực hai bước trước khi đặt lại mật khẩu
  const buyer = await browser.newPage();
  const admin = await browser.newPage();
  const suffix = randomUUID().slice(0, 8);
  const email = `kiemthu-${suffix}@demo.vbloom.example`;
  const name = 'Khách kiểm tra ' + suffix;
  try {
    await buyer.goto('/dang-ky');
    await buyer.getByLabel('Email', { exact: true }).fill(email);
    await buyer.getByLabel('Mật khẩu', { exact: true }).fill(demoPassword);
    await buyer.getByLabel('Họ và tên', { exact: true }).fill(name);
    await buyer.getByRole('checkbox', { name: /Nghị định 13/ }).check();
    await buyer.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await expect(buyer).toHaveURL('/khach-hang');
    await buyer.goto('/quan-tri/tin');
    await expect(
      buyer.getByRole('heading', { name: 'Bạn không đủ quyền xem nội dung này' }),
    ).toBeVisible();
    await expect(buyer.getByRole('link', { name: 'Về không gian của tôi' })).toHaveAttribute(
      'href',
      '/khach-hang',
    );

    // Đặt lại mật khẩu tạm bắt buộc phiên BQL đã xác thực hai bước (QT-TK-08). Dùng một bản sao riêng của tài khoản
    // quản trị demo (cùng mật khẩu đã băm) để việc bật 2FA không ảnh hưởng các kịch bản khác dùng chung tài khoản gốc.
    const staffEmail = `quantri-2fa-${suffix}@demo.vbloom.example`;
    const db = new pg.Client({ connectionString: e2eDatabaseUrl() });
    await db.connect();
    try {
      await db.query(
        `INSERT INTO accounts (email,"passwordHash",role,status,"fullName",phone,"emailVerifiedAt")
         SELECT $1,"passwordHash",role,status,"fullName",phone,now() FROM accounts WHERE email = 'super-admin@demo.vbloom.example'`,
        [staffEmail],
      );
    } finally {
      await db.end();
    }
    await login(admin, staffEmail, demoPassword);
    await admin.goto('/quan-tri/tai-khoan');
    await admin.getByLabel('Tìm kiếm', { exact: true }).fill(email);
    await expect(admin).toHaveURL(/tim=/);
    const accountActions = admin.getByRole('button', {
      name: 'Thao tác với tài khoản ' + name,
      exact: true,
    });
    await accountActions.click();
    await admin.getByRole('button', { name: 'Khóa tài khoản', exact: true }).click();
    await confirmAction(admin, 'Khóa tài khoản', (dialog) =>
      dialog.getByLabel('Lý do khóa tài khoản').fill('Kiểm tra khóa phiên của tài khoản thử.'),
    );
    const accountRow = admin
      .getByRole('row')
      .or(admin.getByRole('listitem'))
      .filter({ hasText: name });
    await expect(accountRow).toContainText('Tạm khóa');
    await buyer.goto('/yeu-cau-bao-gia');
    await expect(buyer).toHaveURL(/dang-nhap\?tiep-tuc=/);

    await accountActions.click();
    await admin.getByRole('button', { name: 'Mở khóa tài khoản', exact: true }).click();
    await expect(accountRow).toContainText('Hoạt động');
    // Menu tự đóng sau khi chọn, nên phải mở lại mới kiểm được thao tác đã đổi về "Khóa tài khoản".
    await accountActions.click();
    await expect(admin.getByRole('button', { name: 'Khóa tài khoản', exact: true })).toBeVisible();
    // Chưa bật 2FA: giao diện chỉ dẫn thiết lập và máy chủ từ chối (403 TWO_FACTOR_REQUIRED), mật khẩu cũ còn dùng được.
    await admin.getByRole('button', { name: 'Đặt lại mật khẩu', exact: true }).click();
    const resetDialog = admin.getByRole('dialog', { name: /mật khẩu/i });
    await expect(
      resetDialog.getByRole('link', { name: 'Thiết lập xác thực hai bước' }),
    ).toBeVisible();
    await resetDialog.getByRole('checkbox', { name: /Xác nhận tạo mật khẩu tạm thời/ }).check();
    await resetDialog.getByRole('button', { name: 'Đặt lại mật khẩu', exact: true }).click();
    await expect(
      admin.getByText('Hãy xác thực hai bước trong mục Tài khoản để tiếp tục.'),
    ).toBeVisible();
    // Bật 2FA bằng mã TOTP tính từ khóa mà màn hình thiết lập hiển thị; phiên vừa bật đã được xác thực.
    await admin.goto('/tai-khoan?muc=bao-mat');
    const mfa = admin.locator('#xac-thuc-hai-buoc');
    await mfa.getByLabel('Mật khẩu hiện tại').fill(demoPassword);
    await mfa.getByRole('button', { name: 'Thiết lập ứng dụng xác thực' }).click();
    await expect(mfa.getByRole('img')).toBeVisible();
    await mfa
      .getByLabel('Mã 6 số từ ứng dụng xác thực')
      .fill(totpCode((await mfa.locator('code').textContent())!));
    await mfa.getByRole('button', { name: 'Bật xác thực hai bước' }).click();
    await expect(mfa.getByText('Phiên này đã được xác thực trong 10 phút.')).toBeVisible();
    await admin.goto('/quan-tri/tai-khoan');
    await admin.getByLabel('Tìm kiếm', { exact: true }).fill(email);
    await expect(admin).toHaveURL(/tim=/);
    await expect(accountRow).toHaveCount(1);
    await accountActions.click();
    await admin.getByRole('button', { name: 'Đặt lại mật khẩu', exact: true }).click();
    await resetDialog.getByRole('checkbox', { name: /Xác nhận tạo mật khẩu tạm thời/ }).check();
    await resetDialog.getByRole('button', { name: 'Đặt lại mật khẩu', exact: true }).click();
    const temporary = admin
      .getByRole('status')
      .filter({ hasText: 'Mật khẩu tạm thời' })
      .locator('code');
    await expect(temporary).toBeVisible();
    const password = (await temporary.textContent())!;
    await resetDialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(temporary).toHaveCount(0);
    await login(buyer, email, password);
    await expect(buyer).toHaveURL('/khach-hang');
  } finally {
    await Promise.all([buyer.close(), admin.close()]);
  }
});

test('Quản lý lô: tìm theo mã, thu hồi có lý do, xem và khôi phục trang truy xuất', async ({
  page,
  request,
}) => {
  await login(page, growerEmail);
  const categories = await (await page.request.get('/api/categories')).json();
  const headers = { 'X-vCraft-Request': '1' };
  const product = await page.request.post('/api/my/products', {
    headers,
    data: {
      name: 'Cúc kiểm tra thu hồi ' + randomUUID().slice(0, 8),
      categoryId: categories.find(({ slug }: { slug: string }) => slug === 'hoa-cuc').id,
      form: 'cut',
      description: 'Dữ liệu thử dành riêng cho luồng quản lý lô.',
      unit: 'canh',
      referencePrice: 2100,
    },
  });
  expect(product.ok()).toBe(true);
  const created = await page.request.post('/api/my/batches', {
    headers,
    data: {
      productId: (await product.json()).id,
      name: 'Lô kiểm tra thu hồi ' + randomUUID().slice(0, 8),
      startDate: vnDay(),
      story: 'Lứa cúc thử dùng để kiểm tra thu hồi và phục hồi nhật ký.',
    },
  });
  expect(created.ok()).toBe(true);
  const { id, code } = await created.json();
  const filename = 'apps/api/seed-assets/photos/f61103982.jpg';
  const added = await page.request.post(`/api/my/batches/${id}/milestones`, {
    headers,
    multipart: {
      stage: 'Lên luống',
      doneOn: vnDay(),
      files: { name: 'luong.jpg', mimeType: 'image/jpeg', buffer: await readFile(filename) },
    },
  });
  expect(added.ok()).toBe(true);
  expect((await page.request.post(`/api/my/batches/${id}/publish`, { headers })).ok()).toBe(true);
  await login(page, adminEmail, adminPassword);
  await page.goto('/quan-tri/lo');
  await page.getByLabel('Tìm kiếm', { exact: true }).fill(code);
  await expect(page).toHaveURL(/tim=/);
  const lot = page
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: new RegExp('Xem trang truy xuất ' + code) }) });
  await expect(lot).toHaveCount(1);
  const lotActions = lot.getByRole('button', { name: 'Thao tác với ' + code, exact: true });
  await lotActions.click();
  await lot.getByRole('button', { name: 'Thu hồi lô', exact: true }).click();
  const reason = 'Kiểm tra luồng thu hồi lô trong môi trường phát triển.';
  // Hộp thoại nằm ngoài dòng danh sách (gắn vào body).
  await confirmAction(page, 'Thu hồi lô', (dialog) =>
    dialog.getByLabel('Lý do thu hồi lô').fill(reason),
  );
  try {
    await expect(lot.getByText(reason, { exact: false })).toBeVisible();
    await page.getByLabel('Trạng thái', { exact: true }).selectOption('revoked');
    await expect(page).toHaveURL(/trang-thai=revoked/);
    await expect(lot.getByRole('link')).toHaveAttribute('href', '/lo/' + code);
    const response = await request.get('/api/trace/' + code);
    expect(response.status()).toBe(404);
    expect((await response.json()).code).toBe('BATCH_REVOKED');
  } finally {
    await lotActions.click();
    await lot.getByRole('button', { name: 'Khôi phục lô', exact: true }).click();
  }
  await expect.poll(async () => (await request.get('/api/trace/' + code)).status()).toBe(200);
});
