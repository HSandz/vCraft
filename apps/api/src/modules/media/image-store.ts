import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';

export const IMAGE_VARIANTS = ['thumb', 'medium', 'large'] as const;
export type ImageVariant = (typeof IMAGE_VARIANTS)[number];

export function imageKey(id: string, variant: ImageVariant): string {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Mã ảnh không hợp lệ.');
  return `${id}.${variant}.webp`;
}

/** Giao diện nơi lưu ảnh để thay được khi kiểm thử hoặc chuyển sang kho đối tượng (kiến trúc mục 3). */
export abstract class ImageStore {
  abstract save(id: string, variant: ImageVariant, data: Buffer): Promise<void>;
  abstract read(id: string, variant: ImageVariant): Promise<Buffer | undefined>;
  abstract remove(id: string): Promise<void>;

  /** Tệp cũ trên đĩa có thể có từ trước khi hệ thống theo dõi ảnh đang tải. */
  legacyCandidates?(before: Date): AsyncIterable<string>;
}

@Injectable()
export class DiskImageStore extends ImageStore {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  async save(id: string, variant: ImageVariant, data: Buffer): Promise<void> {
    await mkdir(this.config.uploadsDir, { recursive: true });
    const destination = this.pathOf(id, variant);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, data);
      await rename(temporary, destination);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  override async *legacyCandidates(before: Date): AsyncIterable<string> {
    const entries = await readdir(this.config.uploadsDir, { withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return [];
        throw error;
      },
    );
    const old = new Set<string>();
    const recent = new Set<string>();
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const match = entry.name.match(
        /^([0-9a-f-]{36})\.(thumb|medium|large)\.webp(?:\.[0-9a-f-]{36}\.tmp)?$/,
      );
      if (!match) continue;
      const path = join(this.config.uploadsDir, entry.name);
      const info = await stat(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (!info) continue;
      if (info.mtime >= before) recent.add(match[1]);
      else if (entry.name.endsWith('.tmp')) await rm(path, { force: true });
      else old.add(match[1]);
    }
    for (const id of old) if (!recent.has(id)) yield id;
  }

  /** Tên tệp do hệ thống sinh từ UUID; không bao giờ dùng tên tệp gốc (QT-ANH-08). */
  private pathOf(id: string, variant: ImageVariant): string {
    return join(this.config.uploadsDir, imageKey(id, variant));
  }

  async read(id: string, variant: ImageVariant): Promise<Buffer | undefined> {
    try {
      return await readFile(this.pathOf(id, variant));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    await Promise.all(
      IMAGE_VARIANTS.map((variant) => rm(this.pathOf(id, variant), { force: true })),
    );
  }
}
