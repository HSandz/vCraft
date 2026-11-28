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

/** Cấu hình gửi email (QT-TK-08). Chỉ có khi khai báo `SMTP_HOST`; không có thì tính năng quên mật khẩu qua email tắt. */
export interface SmtpConfig {
  host: string;
  port: number;
  /** TLS ngay khi kết nối (cổng 465); các cổng khác dùng STARTTLS khi máy chủ hỗ trợ. */
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
}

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
  smtp?: SmtpConfig;
  /** Số lớp proxy tin cậy phía trước ứng dụng, để lấy đúng IP khách khi giới hạn tần suất; 0 là dùng địa chỉ kết nối. */
  trustProxyHops: number;
  twoFactorKey?: string;
  paymentSandbox?: boolean;
  defaultDepositBps?: number;
  metricsToken?: string;
  zaloWebhookUrl?: string;
  zaloWebhookToken?: string;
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

function loadSmtp(env: NodeJS.ProcessEnv): SmtpConfig | undefined {
  const host = env.SMTP_HOST?.trim();
  if (!host) return undefined;
  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT phải là số nguyên từ 1 đến 65535.');
  }
  const from = env.SMTP_FROM?.trim();
  if (!from) throw new Error('Thiếu SMTP_FROM (địa chỉ người gửi) khi đã khai báo SMTP_HOST.');
  const user = env.SMTP_USER?.trim() || undefined;
  const password = env.SMTP_PASSWORD || undefined;
  if (Boolean(user) !== Boolean(password)) {
    throw new Error('SMTP_USER và SMTP_PASSWORD phải khai báo cùng nhau hoặc cùng bỏ trống.');
  }
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE.toLowerCase() === 'true' : port === 465;
  return { host, port, secure, user, password, from };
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
    smtp: loadSmtp(env),
    twoFactorKey: env.TWO_FACTOR_KEY,
    paymentSandbox:
      env.PAYMENT_SANDBOX === 'true' &&
      (nodeEnv !== 'production' ||
        (['127.0.0.1', 'localhost'].includes(url.hostname) &&
          url.pathname.endsWith('_e2e') &&
          ['127.0.0.1', 'localhost'].includes(new URL(publicBaseUrl).hostname) &&
          env.HOST === '127.0.0.1')),
    defaultDepositBps: env.WHOLESALE_DEPOSIT_PERCENT === '100' ? 10000 : 3000,
    trustProxyHops: Number.isInteger(Number(env.TRUST_PROXY_HOPS))
      ? Number(env.TRUST_PROXY_HOPS)
      : 0,
    metricsToken: env.METRICS_TOKEN?.trim() || undefined,
    zaloWebhookUrl: env.ZALO_WEBHOOK_URL?.trim() || undefined,
    zaloWebhookToken: env.ZALO_WEBHOOK_TOKEN?.trim() || undefined,
  };
}
