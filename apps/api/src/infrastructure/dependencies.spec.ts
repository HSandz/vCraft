import { describe, expect, it } from 'vitest';
import argon2 from 'argon2';
import sharp from 'sharp';
import QRCode from 'qrcode';

describe('Dependency native và QR', () => {
  it('băm argon2id với salt riêng và xác minh được', async () => {
    const first = await argon2.hash('dependency-test-only', { type: argon2.argon2id });
    const second = await argon2.hash('dependency-test-only', { type: argon2.argon2id });
    expect(first).not.toBe(second);
    expect(first).toMatch(/^\$argon2id\$/);
    expect(await argon2.verify(first, 'dependency-test-only')).toBe(true);
    expect(await argon2.verify(first, 'incorrect')).toBe(false);
  });

  it('sharp tạo, resize và giải mã WebP; từ chối byte không phải ảnh', async () => {
    const buffer = await sharp({
      create: { width: 100, height: 50, channels: 3, background: '#226644' },
    })
      .resize(48)
      .webp()
      .toBuffer();
    expect(await sharp(buffer).metadata()).toMatchObject({ format: 'webp', width: 48, height: 24 });
    await expect(sharp(Buffer.from('not an image')).metadata()).rejects.toThrow();
  });

  it('sinh ảnh PNG QR từ URL', async () => {
    const buffer = await QRCode.toBuffer('https://example.test/truy-xuat/demo');
    expect((await sharp(buffer).metadata()).format).toBe('png');
  });
});
