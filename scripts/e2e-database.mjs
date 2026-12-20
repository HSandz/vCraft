import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = fileURLToPath(new URL('..', import.meta.url));
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** Thư mục ảnh riêng của E2E, nằm ngoài Git và tách khỏi `uploads/` của môi trường phát triển. */
export const e2eUploadsDir = join(root, '.e2e', 'uploads');

function dotEnv() {
  const file = join(root, '.env');
  return existsSync(file) ? dotenv.parse(readFileSync(file)) : {};
}

const identity = (value) => {
  const url = new URL(value);
  return `${url.hostname}:${url.port || '5432'}/${url.pathname.slice(1)}`;
};

/**
 * Địa chỉ CSDL dành riêng cho E2E. Từ chối khởi động nếu không phải CSDL cục bộ, nếu tên không kết thúc
 * `_e2e`, hoặc nếu trùng CSDL phát triển / CSDL tích hợp (nơi bộ integration đảo migration).
 */
/** Cổng máy chủ E2E: biến môi trường `E2E_PORT`, rồi `.env`, mặc định 3100. */
export function e2ePort(env = process.env) {
  return env.E2E_PORT || dotEnv().E2E_PORT || '3100';
}

export function e2eDatabaseUrl(env = process.env, { compareEnv = true } = {}) {
  const file = dotEnv();
  const pick = (key) => env[key] ?? file[key];
  const port = pick('POSTGRES_E2E_PORT') || '5435';
  const raw =
    pick('E2E_DATABASE_URL') ||
    `postgresql://${pick('POSTGRES_USER') || 'vcraft'}:${pick('POSTGRES_PASSWORD') || 'vcraft_local_only'}@127.0.0.1:${port}/vcraft_e2e`;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('E2E_DATABASE_URL không phải địa chỉ hợp lệ.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('E2E_DATABASE_URL phải là địa chỉ PostgreSQL.');
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(
      `E2E từ chối chạy: CSDL "${url.hostname}" không phải máy cục bộ. E2E ghi dữ liệu thử và xóa dữ liệu demo, chỉ được dùng CSDL local.`,
    );
  }
  if (!url.pathname.slice(1).endsWith('_e2e')) {
    throw new Error('E2E từ chối chạy: tên CSDL của E2E phải kết thúc bằng _e2e.');
  }
  for (const key of ['DATABASE_URL', 'TEST_DATABASE_URL']) {
    // Tiến trình con do Playwright khởi động đã bị ghi đè DATABASE_URL bằng chính URL E2E; ở đó chỉ so với .env
    // (phép so với biến môi trường thật đã chạy khi nạp playwright.config.ts).
    const other = compareEnv ? pick(key) : file[key];
    if (other && identity(other) === identity(raw)) {
      throw new Error(`E2E từ chối chạy: E2E_DATABASE_URL trùng ${key}.`);
    }
  }
  return raw;
}
