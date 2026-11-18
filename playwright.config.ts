import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  // Một tiến trình API phục vụ mọi trình duyệt; mặc định (một nửa số lõi) trên máy nhiều lõi làm quá tải
  // và gây lỗi hết hạn hàng loạt (F-10). Ba tiến trình ổn định (máy 12 GB bộ nhớ bị Chromium làm sập trang khi dùng bốn).
  workers: process.env.CI ? 2 : 3,
  // Máy chậm hoặc đang tải nhiều tiến trình cần hơn 5 giây mặc định cho các chờ trạng thái; không đổi nội dung kiểm tra.
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 780 } },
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
    command: 'npm start',
    url: 'http://127.0.0.1:3100/api/health',
    env: { NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '3100' },
    reuseExistingServer: false,
    timeout: 30000,
  },
});
