import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';
import {
  e2eDatabaseUrl,
  e2ePort as resolveE2ePort,
  e2eUploadsDir,
} from './scripts/e2e-database.mjs';

// E2E tạo yêu cầu, đơn, tin, lô... thật qua API, nên chạy trên CSDL và thư mục ảnh riêng (khác CSDL phát triển
// và CSDL tích hợp). Hàm này ném lỗi, tức từ chối chạy, nếu đích không phải CSDL cục bộ `_e2e`.
const databaseUrl = e2eDatabaseUrl();
// Thư đặt lại mật khẩu (QT-TK-08) đi qua Mailpit cục bộ của compose.yaml; E2E đọc liên kết từ API của Mailpit.
const mailpitSmtpPort = process.env.MAILPIT_SMTP_PORT || '1025';
// Cổng máy chủ E2E (E2E_PORT trong môi trường hoặc .env); đặt khác nhau để chạy song song nhiều worktree (mỗi worktree một CSDL `_e2e`).
const e2ePort = resolveE2ePort();
const e2eOrigin = `http://127.0.0.1:${e2ePort}`;
const tec03 = /tec-03\.spec\.ts/;
const round9 = /round9\.spec\.ts/;
const round10 = /round10\.spec\.ts/;
const phase2 = /commercial-phase2\.spec\.ts/;
const phase3 = /commercial-phase3\.spec\.ts/;
const phase4 = /commercial-phase4\.spec\.ts/;
const reset = /password-reset\.spec\.ts/;
const unified = /unified-accounts\.spec\.ts/;
const sepay = /sepay\.spec\.ts/;
// Khóa webhook SePay dành riêng cho E2E (≥ 16 ký tự); các tiến trình kiểm thử đọc lại qua E2E_SEPAY_WEBHOOK_KEY.
const sepayE2eKey = (process.env.E2E_SEPAY_WEBHOOK_KEY ||= 'e2e-sepay-webhook-key-0123456789');

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  // Một tiến trình API phục vụ mọi trình duyệt; mặc định (một nửa số lõi) trên máy nhiều lõi làm quá tải
  // và gây lỗi hết hạn hàng loạt (F-10). Hai tiến trình ổn định (máy 12 GB bộ nhớ làm Chromium sập trang hoặc hết hạn khi dùng ba trở lên).
  workers: 2,
  // Máy chậm hoặc đang tải nhiều tiến trình cần hơn 5 giây mặc định cho các chờ trạng thái; không đổi nội dung kiểm tra.
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : 'list',
  use: { baseURL: e2eOrigin, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chromium',
      testIgnore: [tec03, round9, round10, reset, phase2, phase3, phase4, unified, sepay],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'tablet',
      testIgnore: [tec03, round9, round10, reset, phase2, phase3, phase4, unified, sepay],
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'mobile',
      testIgnore: [tec03, round9, round10, reset, phase2, phase3, phase4, unified, sepay],
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 780 } },
    },
    ...[360, 1280].map((width) => ({
      name: `phase2-${width}`,
      testMatch: phase2,
      use: { ...devices['Desktop Chrome'], viewport: { width, height: 900 } },
    })),
    ...[360, 1280].map((width) => ({
      name: `phase3-${width}`,
      testMatch: phase3,
      use: { ...devices['Desktop Chrome'], viewport: { width, height: 900 } },
    })),
    ...[360, 1280].map((width) => ({
      name: `phase4-${width}`,
      testMatch: phase4,
      use: { ...devices['Desktop Chrome'], viewport: { width, height: 900 } },
    })),
    // Màn hình nhập liệu của vòng 7 (TEC-03, tổng quan nhà vườn): chỉ chạy ở hai khổ điện thoại và máy tính.
    ...[390, 1440].map((width) => ({
      name: `tec03-${width}`,
      testMatch: tec03,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width, height: width === 390 ? 844 : 960 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      },
    })),
    // Vòng 9: phản ánh, gia hạn nhận chào giá, điểm chung của làng, điều phối lại, đặt lại mật khẩu qua Mailpit.
    ...[390, 1440].map((width) => ({
      name: `round9-${width}`,
      testMatch: /round9\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width, height: width === 390 ? 844 : 960 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      },
    })),
    ...[390, 1440].map((width) => ({
      name: `round10-${width}`,
      testMatch: round10,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width, height: width === 390 ? 844 : 960 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      },
    })),
    // Tài khoản chung (kế hoạch 003): thành viên, mở nhà vườn, chuyển không gian; hai khổ điện thoại và máy tính.
    ...[390, 1440].map((width) => ({
      name: `unified-${width}`,
      testMatch: unified,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width, height: width === 390 ? 844 : 960 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      },
    })),
    // Thanh toán chuyển khoản SePay (webhook thật tới API): điện thoại 390 px và máy tính 1.440 px.
    ...[390, 1440].map((width) => ({
      name: `sepay-${width}`,
      testMatch: sepay,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width, height: width === 390 ? 844 : 960 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      },
    })),
    // Quên mật khẩu qua Mailpit (B5): chỉ ở khổ điện thoại 390 px.
    {
      name: 'reset-390',
      testMatch: reset,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
      },
    },
    ...[390, 1440].map((width) => ({
      name: `review-${width}`,
      testMatch: /public-review\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width, height: width === 390 ? 844 : 960 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      },
    })),
  ],
  webServer: {
    // Migrate và seed lại CSDL E2E rồi mới khởi động API; seed demo (kèm ảnh) mất vài chục giây.
    command: 'node scripts/e2e-prepare.mjs && npm start',
    url: `${e2eOrigin}/api/health`,
    env: {
      NODE_ENV: 'production',
      PAYMENT_SANDBOX: 'true',
      TWO_FACTOR_KEY: randomBytes(32).toString('base64'),
      HOST: '127.0.0.1',
      PORT: e2ePort,
      TRUST_PROXY_HOPS: '1',
      DATABASE_URL: databaseUrl,
      UPLOADS_DIR: e2eUploadsDir,
      // .env có thể bật kho ảnh S3 cho môi trường khác; E2E luôn lưu ảnh trên đĩa riêng.
      MEDIA_S3_BUCKET: '',
      // Địa chỉ gốc công khai là chính máy chủ E2E, để liên kết trong thư đặt lại mật khẩu mở được trang thật.
      PUBLIC_BASE_URL: e2eOrigin,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: mailpitSmtpPort,
      SMTP_SECURE: 'false',
      SMTP_USER: '',
      SMTP_PASSWORD: '',
      SMTP_FROM: 'vBloom <no-reply@vbloom.example>',
      // SePay bật cho E2E (tài khoản giả, không có tiền thật): phương thức mặc định của thanh toán trực tuyến.
      // Webhook được gọi thẳng vào API bằng khóa này; ảnh QR (qr.sepay.vn) bị chặn ở trình duyệt, xem sepay.spec.ts.
      SEPAY_WEBHOOK_API_KEY: sepayE2eKey,
      SEPAY_BANK_CODE: 'VPBank',
      SEPAY_ACCOUNT_NUMBER: '0123456789',
      SEPAY_ACCOUNT_NAME: 'CONG TY E2E VBLOOM',
    },
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
