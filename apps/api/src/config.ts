import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

export interface ObjectStorageConfig {
  bucket: string;
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

export interface AppConfig {
  nodeEnv: string;
  host: string;
  port: number;
  databaseUrl: string;
  /** Địa chỉ gốc công khai; QR được ghép từ đây (KT-11). */
  publicBaseUrl: string;
  /** Thư mục lưu ảnh đã xử lý, nằm ngoài Git (KT-10). */
  uploadsDir: string;
  objectStorage?: ObjectStorageConfig;
}

const defaultUploads = fileURLToPath(new URL('../../../uploads', import.meta.url));

function loadObjectStorage(env: NodeJS.ProcessEnv): ObjectStorageConfig | undefined {
  const bucket = env.MEDIA_S3_BUCKET;
  if (!bucket) return undefined;
  const endpoint = env.AWS_ENDPOINT_URL_S3;
  const region = env.AWS_REGION;
  const accessKeyId = env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY;
  if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
    throw new Error('Thiếu cấu hình AWS cho kho ảnh MEDIA_S3_BUCKET.');
  }
  if (new URL(endpoint).protocol !== 'https:') {
    throw new Error('AWS_ENDPOINT_URL_S3 phải dùng HTTPS.');
  }
  return { bucket, endpoint, region, accessKeyId, secretAccessKey };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT phải là số nguyên từ 1 đến 65535.');
  }
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Thiếu DATABASE_URL. Hãy tạo .env theo .env.example.');
  const url = new URL(databaseUrl);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.pathname.slice(1)
  ) {
    throw new Error('DATABASE_URL phải trỏ tới một CSDL PostgreSQL có tên.');
  }
  const nodeEnv = env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV phải là development, test hoặc production.');
  }
  const publicBaseUrl = (env.PUBLIC_BASE_URL || `http://127.0.0.1:${env.WEB_PORT || 5173}`).replace(
    /\/+$/,
    '',
  );
  try {
    new URL(publicBaseUrl);
  } catch {
    throw new Error('PUBLIC_BASE_URL phải là một địa chỉ http(s) hợp lệ.');
  }
  return {
    nodeEnv,
    host: env.HOST || '127.0.0.1',
    port,
    databaseUrl,
    publicBaseUrl,
    uploadsDir: env.UPLOADS_DIR || defaultUploads,
    objectStorage: loadObjectStorage(env),
  };
}
