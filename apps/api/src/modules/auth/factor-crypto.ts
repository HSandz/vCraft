import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(value: Buffer): string {
  const bits = [...value].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? [])
    .map((part) => ALPHABET[parseInt(part.padEnd(5, '0'), 2)])
    .join('');
}

export function totp(secret: Buffer, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secret).update(message).digest();
  const offset = digest[digest.length - 1]! & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

export function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function seal(key: Buffer, value: Buffer, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context));
  const payload = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), payload]).toString('base64url');
}

export function open(key: Buffer, value: string, context: string): Buffer {
  const cipher = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, cipher.subarray(0, 12))
    .setAAD(Buffer.from(context))
    .setAuthTag(cipher.subarray(12, 28));
  return Buffer.concat([decipher.update(cipher.subarray(28)), decipher.final()]);
}

/** Đọc mã để hiển thị; khóa máy chủ đã đổi thì trả undefined thay vì làm hỏng cả trang. */
export function reveal(key: Buffer, value: string, context: string): string | undefined {
  try {
    return open(key, value, context).toString();
  } catch {
    return undefined;
  }
}
