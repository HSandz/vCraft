import { Injectable } from '@nestjs/common';
import sharp from 'sharp';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // QT-ANH-02
/** Chặn ảnh "bom giải nén": 60 triệu điểm ảnh (~7.700 x 7.700) đã vượt xa ảnh chụp thông thường. */
export const MAX_INPUT_PIXELS = 60_000_000;
export const THUMB_EDGE = 480; // QT-ANH-03
export const MEDIUM_EDGE = 960;
export const LARGE_EDGE = 1600;

export interface ProcessedImage {
  thumb: Buffer;
  medium: Buffer;
  large: Buffer;
  width: number;
  height: number;
}

export class ImageRejected extends Error {}

/**
 * Giải mã bằng sharp để xác nhận tệp đúng là ảnh (không tin đuôi tệp hay MIME do trình duyệt gửi),
 * xoay đúng chiều, bỏ metadata gồm vị trí chụp (sharp mặc định không giữ EXIF), rồi sinh ba bản WebP.
 */
@Injectable()
export class ImageProcessor {
  async process(buffer: Buffer): Promise<ProcessedImage> {
    if (buffer.length > MAX_IMAGE_BYTES) throw new ImageRejected('Tệp lớn hơn 8 MB.');
    if (buffer.length === 0) throw new ImageRejected('Tệp rỗng.');
    let format: string | undefined;
    try {
      format = (await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
    } catch {
      throw new ImageRejected('Nội dung tệp không phải ảnh hợp lệ.');
    }
    if (!format || !['jpeg', 'png', 'webp'].includes(format)) {
      throw new ImageRejected('Định dạng chưa hỗ trợ (chỉ nhận JPEG, PNG, WebP).');
    }
    try {
      const base = () =>
        sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }).rotate();
      const large = await base()
        .resize({ width: LARGE_EDGE, height: LARGE_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      const thumb = await base()
        .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 70 })
        .toBuffer();
      return {
        thumb,
        medium: await this.medium(buffer),
        large: large.data,
        width: large.info.width,
        height: large.info.height,
      };
    } catch {
      throw new ImageRejected('Không giải mã được ảnh; tệp có thể bị hỏng.');
    }
  }

  async medium(buffer: Buffer): Promise<Buffer> {
    return sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: MEDIUM_EDGE, height: MEDIUM_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 76 })
      .toBuffer();
  }
}
