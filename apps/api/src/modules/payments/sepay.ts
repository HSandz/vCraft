import { createHash, randomBytes } from 'node:crypto';
import { safeEqual } from '../auth/factor-crypto.js';

/** Cấu hình SePay đã kiểm tra ở `config.ts`; chỉ tồn tại khi đủ cả năm giá trị. */
export interface SepayConfig {
  apiKey: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  /** Tiền tố chữ cái (2-5 ký tự, in hoa) khớp "Cấu trúc mã thanh toán" khai trên SePay. */
  paymentPrefix: string;
}

/** Phần sau tiền tố: đúng 10 ký tự chữ và số in hoa (SePay: "số và chữ", độ dài tối thiểu = tối đa = 10). */
export const SEPAY_SUFFIX_LENGTH = 10;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Thông tin chuyển khoản trả cho giao diện; nội dung chỉ gồm mã thanh toán để ngân hàng không làm hỏng. */
export interface SepayTransferInfo {
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amountVnd: string;
  content: string;
  qrUrl: string;
}

/** Mã thanh toán dạng `VBL` + 10 ký tự chữ-số, không dấu gạch nên sống sót qua các ứng dụng ngân hàng. */
export function generateSepayCode(prefix: string, random: (size: number) => Buffer = randomBytes) {
  let suffix = '';
  // Loại bỏ byte >= 252 để mỗi ký tự trong bảng 36 có xác suất như nhau.
  while (suffix.length < SEPAY_SUFFIX_LENGTH) {
    for (const byte of random(16)) {
      if (byte < 252 && suffix.length < SEPAY_SUFFIX_LENGTH) suffix += ALPHABET[byte % 36];
    }
  }
  return prefix + suffix;
}

export function sepayQrUrl(
  config: Pick<SepayConfig, 'bankCode' | 'accountNumber'>,
  amountVnd: string,
  content: string,
) {
  const url = new URL('https://qr.sepay.vn/img');
  url.search = new URLSearchParams({
    acc: config.accountNumber,
    bank: config.bankCode,
    amount: amountVnd,
    des: content,
  }).toString();
  return url.toString();
}

export function sepayTransferInfo(
  config: SepayConfig,
  amountVnd: string,
  reference: string,
): SepayTransferInfo {
  return {
    bankCode: config.bankCode,
    accountNumber: config.accountNumber,
    accountName: config.accountName,
    amountVnd,
    content: reference,
    qrUrl: sepayQrUrl(config, amountVnd, reference),
  };
}

const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

/**
 * Kiểm tra `Authorization: Apikey <khóa>` của SePay. So sánh băm SHA-256 của hai chuỗi bằng
 * `timingSafeEqual` nên thời gian không phụ thuộc độ dài khóa nhập vào.
 */
export function sepayAuthorized(header: string | undefined, key: string) {
  const match = /^Apikey\s+(\S+)$/i.exec(header?.trim() ?? '');
  if (!match || !key) return false;
  return safeEqual(digest(match[1]!), digest(key));
}

/** Giao dịch SePay đã chuẩn hóa; chỉ giữ các trường nghiệp vụ cần dùng. */
export interface SepayTransaction {
  id: string;
  transferType: string;
  /** Số tiền nguyên VND, dạng chuỗi như phần còn lại của module thanh toán. */
  amountVnd: string;
  code: string;
  content: string;
  accountNumber: string;
}

function text(value: unknown, max: number) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return null;
  return value.length <= max ? value : null;
}

/**
 * SePay gửi nhiều trường (gateway, accumulated, ...). Vì ValidationPipe toàn cục cấm trường lạ, endpoint nhận
 * `Record<string, unknown>` rồi đọc có chọn lọc ở đây; trả `null` nếu thiếu hoặc sai kiểu trường bắt buộc.
 */
export function parseSepayPayload(body: unknown): SepayTransaction | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  const { id, transferAmount: amount } = input;
  const idText =
    typeof id === 'number' && Number.isSafeInteger(id) && id > 0
      ? String(id)
      : typeof id === 'string' && /^[1-9]\d{0,17}$/.test(id)
        ? id
        : null;
  // Webhook cấu hình dạng form gửi số tiền là chuỗi; chấp nhận "100000" hoặc "100000.00" nhưng không có phần lẻ.
  const amountText =
    typeof amount === 'number' && Number.isSafeInteger(amount)
      ? String(amount)
      : typeof amount === 'string' && /^\d{1,17}(\.0+)?$/.test(amount)
        ? amount.split('.')[0]!
        : null;
  const transferType = text(input.transferType, 16);
  const code = text(input.code, 200);
  const content = text(input.content, 1000);
  const accountNumber = text(input.accountNumber, 40);
  if (
    !idText ||
    !amountText ||
    !/^[1-9]\d*$/.test(amountText) ||
    transferType === null ||
    code === null ||
    content === null ||
    accountNumber === null
  )
    return null;
  return {
    id: idText,
    transferType: transferType.toLowerCase(),
    amountVnd: amountText,
    code,
    content,
    accountNumber,
  };
}

/**
 * Tìm mã thanh toán trong trường `code` của SePay trước, rồi trong `content` (ngân hàng có thể thêm chữ
 * trước/sau hoặc bỏ dấu cách). Chỉ lấy đúng tiền tố + 10 ký tự để chữ dính liền phía sau không làm sai mã.
 */
export function extractSepayCode(prefix: string, code: string, content: string): string | null {
  const pattern = new RegExp(`${prefix}[A-Z0-9]{${SEPAY_SUFFIX_LENGTH}}`);
  for (const source of [code, content]) {
    const upper = source.toUpperCase();
    const hit = pattern.exec(upper) ?? pattern.exec(upper.replace(/[^A-Z0-9]/g, ''));
    if (hit) return hit[0];
  }
  return null;
}
