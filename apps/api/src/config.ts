import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import type { SepayConfig } from './modules/payments/sepay.js';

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
  /**
   * Có gửi thư tới tên miền dành riêng cho thử nghiệm (`*.example`, `*.test`, `*.invalid`, `*.localhost`,
   * `example.com/net/org`) hay không. Mặc định chỉ bật khi SMTP là hộp bắt thư cục bộ (Mailpit trên
   * loopback): ở đó kiểm thử E2E đọc thư xác minh/đặt lại mật khẩu. Qua nhà cung cấp thật (Resend…), các
   * địa chỉ này không tồn tại nên thư chỉ bị trả về và tốn hạn mức gửi. Ghi đè bằng `SMTP_DELIVER_TEST_DOMAINS`.
   */
  deliverTestDomains: boolean;
}

/** Cổng thanh toán ngoài SePay. Mỗi cổng chỉ bật khi khai đủ nhóm biến của nó. */
export interface PaymentGatewayConfig {
  vietQr?: { bankBin: string; accountNumber: string };
  vnpay?: { checkoutUrl: string; tmnCode: string; hashSecret: string };
  momo?: { checkoutUrl: string; partnerCode: string; accessKey: string; secretKey: string };
  /** Khóa HMAC của webhook chuẩn hóa `/api/payments/webhooks/:provider`. */
  webhookSecrets: { vietqr?: string; vnpay?: string; momo?: string };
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
  /** Thanh toán chuyển khoản qua SePay; chỉ có khi khai báo đủ các biến `SEPAY_*` (xem docs/features/payments.md). */
  sepay?: SepayConfig;
  gateways?: PaymentGatewayConfig;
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
  const localSink = ['127.0.0.1', '::1', 'localhost', 'mailpit'].includes(host.toLowerCase());
  const deliverTestDomains = env.SMTP_DELIVER_TEST_DOMAINS
    ? env.SMTP_DELIVER_TEST_DOMAINS.toLowerCase() === 'true'
    : localSink;
  return { host, port, secure, user, password, from, deliverTestDomains };
}

const SEPAY_VARIABLES = [
  'SEPAY_WEBHOOK_API_KEY',
  'SEPAY_BANK_CODE',
  'SEPAY_ACCOUNT_NUMBER',
  'SEPAY_ACCOUNT_NAME',
] as const;

/** Cấu hình SePay: bỏ trống cả bốn biến bắt buộc thì tắt; khai báo thiếu hoặc sai thì dừng khởi động. */
export function loadSepay(env: NodeJS.ProcessEnv): SepayConfig | undefined {
  const values = SEPAY_VARIABLES.map((name) => env[name]?.trim() ?? '');
  if (values.every((value) => !value)) return undefined;
  const missing = SEPAY_VARIABLES.filter((_, index) => !values[index]);
  if (missing.length)
    throw new Error(`Thiếu ${missing.join(', ')} khi đã khai báo cấu hình SePay.`);
  const [apiKey, bankCode, accountNumber, accountName] = values as [string, string, string, string];
  if (apiKey.length < 16 || /\s/.test(apiKey))
    throw new Error('SEPAY_WEBHOOK_API_KEY phải dài ít nhất 16 ký tự và không chứa khoảng trắng.');
  if (!/^[A-Za-z0-9]{2,30}$/.test(bankCode))
    throw new Error('SEPAY_BANK_CODE phải là tên ngân hàng của qr.sepay.vn, ví dụ VPBank.');
  if (!/^\d{4,22}$/.test(accountNumber))
    throw new Error('SEPAY_ACCOUNT_NUMBER phải gồm 4 đến 22 chữ số.');
  if (accountName.length > 100) throw new Error('SEPAY_ACCOUNT_NAME tối đa 100 ký tự.');
  const paymentPrefix = (env.SEPAY_PAYMENT_PREFIX?.trim() || 'VBL').toUpperCase();
  if (!/^[A-Z]{2,5}$/.test(paymentPrefix))
    throw new Error('SEPAY_PAYMENT_PREFIX phải gồm 2 đến 5 chữ cái.');
  return { apiKey, bankCode, accountNumber, accountName, paymentPrefix };
}

/** Đọc một nhóm biến đi cùng nhau: bỏ trống cả nhóm thì tắt, khai thiếu thì dừng khởi động. */
function variableGroup<const T extends readonly string[]>(env: NodeJS.ProcessEnv, names: T) {
  const values = names.map((name) => env[name]?.trim() ?? '');
  if (values.every((value) => !value)) return undefined;
  const missing = names.filter((_, index) => !values[index]);
  if (missing.length)
    throw new Error(`Thiếu ${missing.join(', ')} khi đã khai báo ${names.join(', ')}.`);
  return values as { -readonly [K in keyof T]: string };
}

function httpsUrl(name: string, value: string) {
  if (!URL.canParse(value) || new URL(value).protocol !== 'https:')
    throw new Error(`${name} phải là địa chỉ HTTPS hợp lệ.`);
}

export function loadGateways(env: NodeJS.ProcessEnv): PaymentGatewayConfig {
  const result: PaymentGatewayConfig = { webhookSecrets: {} };
  const vietQr = variableGroup(env, ['VIETQR_BANK_BIN', 'VIETQR_BANK_ACCOUNT']);
  if (vietQr) {
    const [bankBin, accountNumber] = vietQr;
    if (!/^\d{6}$/.test(bankBin)) throw new Error('VIETQR_BANK_BIN phải gồm 6 chữ số.');
    if (!/^\d{4,22}$/.test(accountNumber))
      throw new Error('VIETQR_BANK_ACCOUNT phải gồm 4 đến 22 chữ số.');
    result.vietQr = { bankBin, accountNumber };
  }
  const vnpay = variableGroup(env, ['VNPAY_CHECKOUT_URL', 'VNPAY_TMN_CODE', 'VNPAY_HASH_SECRET']);
  if (vnpay) {
    const [checkoutUrl, tmnCode, hashSecret] = vnpay;
    httpsUrl('VNPAY_CHECKOUT_URL', checkoutUrl);
    result.vnpay = { checkoutUrl, tmnCode, hashSecret };
  }
  const momo = variableGroup(env, [
    'MOMO_CHECKOUT_URL',
    'MOMO_PARTNER_CODE',
    'MOMO_ACCESS_KEY',
    'MOMO_SECRET_KEY',
  ]);
  if (momo) {
    const [checkoutUrl, partnerCode, accessKey, secretKey] = momo;
    httpsUrl('MOMO_CHECKOUT_URL', checkoutUrl);
    result.momo = { checkoutUrl, partnerCode, accessKey, secretKey };
  }
  for (const provider of ['vietqr', 'vnpay', 'momo'] as const) {
    const name = `${provider.toUpperCase()}_WEBHOOK_SECRET`;
    const secret = env[name]?.trim();
    if (!secret) continue;
    if (secret.length < 16) throw new Error(`${name} phải dài ít nhất 16 ký tự.`);
    result.webhookSecrets[provider] = secret;
  }
  return result;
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
    sepay: loadSepay(env),
    gateways: loadGateways(env),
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
