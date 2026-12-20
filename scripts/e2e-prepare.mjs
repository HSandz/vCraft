/**
 * Chuẩn bị CSDL riêng của E2E: kiểm tra đích là CSDL cục bộ, migrate rồi seed lại demo từ đầu (`--force`)
 * để mỗi lần chạy bắt đầu từ cùng một dữ liệu. Chạy trước khi Playwright khởi động API.
 * Không bao giờ đọc hay ghi DATABASE_URL (CSDL phát triển).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { e2eDatabaseUrl, e2eUploadsDir } from './e2e-database.mjs';

const databaseUrl = e2eDatabaseUrl(process.env, { compareEnv: false });
const api = (path) => fileURLToPath(new URL(`../apps/api/dist/${path}`, import.meta.url));

async function waitForDatabase() {
  let last;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 2000 });
    try {
      await client.connect();
      await client.end();
      return;
    } catch (error) {
      last = error;
      await client.end().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(
    `Không kết nối được CSDL E2E (${new URL(databaseUrl).host}). Hãy chạy "npm run db:up". ${last?.message ?? ''}`,
  );
}

await waitForDatabase();
mkdirSync(e2eUploadsDir, { recursive: true });

const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  UPLOADS_DIR: e2eUploadsDir,
  MEDIA_S3_BUCKET: '',
  // Playwright đặt NODE_ENV=production cho API; lệnh seed coi production là demo trực tuyến và đòi mật khẩu riêng.
  NODE_ENV: 'development',
};
// E2E và báo cáo UI luôn dùng mật khẩu demo mặc định. Đặt rõ giá trị thay vì xóa biến: nếu xóa, dotenv trong
// config của API lại nạp DEMO_SEED_PASSWORD từ .env và mọi lần đăng nhập E2E bằng `Demo12345` trả 401.
env.DEMO_SEED_PASSWORD = 'Demo12345';
const run = (args) => {
  const result = spawnSync(process.execPath, args, { env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`Chuẩn bị CSDL E2E lỗi: node ${args.join(' ')}`);
};

const { DataSource } = await import('typeorm');
const { databaseOptions } = await import(api('database/options.js'));
const source = await new DataSource(databaseOptions(databaseUrl)).initialize();
try {
  await source.runMigrations();
} finally {
  await source.destroy();
}
run([api('database/seed/run.js'), '--demo', '--force']);
console.log('CSDL E2E đã migrate và seed demo.');
