import { Inject, Injectable } from '@nestjs/common';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';

export type ImageVariant = 'thumb' | 'large';

/** Giao diện nơi lưu ảnh để thay được khi kiểm thử hoặc chuyển sang kho đối tượng (kiến trúc mục 3). */
export abstract class ImageStore {
  abstract save(id: string, variant: ImageVariant, data: Buffer): Promise<void>;
  abstract pathOf(id: string, variant: ImageVariant): string;
  abstract remove(id: string): Promise<void>;
}

@Injectable()
export class DiskImageStore extends ImageStore {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  async save(id: string, variant: ImageVariant, data: Buffer): Promise<void> {
    await mkdir(this.config.uploadsDir, { recursive: true });
    await writeFile(this.pathOf(id, variant), data);
  }

  /** Tên tệp do hệ thống sinh từ UUID; không bao giờ dùng tên tệp gốc (QT-ANH-08). */
  pathOf(id: string, variant: ImageVariant): string {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Mã ảnh không hợp lệ.');
    return join(this.config.uploadsDir, `${id}.${variant}.webp`);
  }

  async remove(id: string): Promise<void> {
    await Promise.all([
      rm(this.pathOf(id, 'thumb'), { force: true }),
      rm(this.pathOf(id, 'large'), { force: true }),
    ]);
  }
}
