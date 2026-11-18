import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { ImageProcessor } from '../../modules/media/image-processor.js';
import type { ProcessedImage } from '../../modules/media/image-processor.js';
import { ImageStore } from '../../modules/media/image-store.js';
import { MediaFile } from '../../modules/media/media.entity.js';
import { MediaService } from '../../modules/media/media.service.js';
import type { UploadedFile } from '../../modules/media/media.service.js';
import type { ProductForm } from '../../modules/catalog/catalog.entities.js';
import { ApplicationMetadata } from '../metadata.entity.js';

export interface GeneratedAsset {
  id: string;
  title: string;
  role:
    | 'flower'
    | 'arrangement'
    | 'pot'
    | 'seedling'
    | 'garden'
    | 'stage'
    | 'scene'
    | 'hands'
    | 'still'
    | 'brand';
  set?: 'seed' | 'brand';
  category: number | null;
  variant: number | null;
  stage: string | null;
  file: string;
  width: number;
  height: number;
  sha256: string;
}

const DIRECTORY = fileURLToPath(new URL('../../../seed-assets/generated/', import.meta.url));

/** Chỉ dùng ở CLI seed: kiểm đủ nguồn trước khi ghi, không tải ảnh từ mạng lúc seed. */
export class DemoImages {
  readonly assets: GeneratedAsset[];
  private readonly allAssets: GeneratedAsset[];
  private readonly cache = new Map<string, { file: UploadedFile; image: ProcessedImage }>();

  constructor(private readonly app: INestApplication) {
    const manifest: GeneratedAsset[] = JSON.parse(
      readFileSync(`${DIRECTORY}manifest.json`, 'utf8'),
    );
    if (!manifest.length || new Set(manifest.map((a) => a.id)).size !== manifest.length) {
      throw new Error('Manifest ảnh rỗng hoặc trùng ID. Chạy scripts/verify_demo_images.py.');
    }
    this.allAssets = manifest;
    this.assets = manifest.filter((asset) => (asset.set ?? 'seed') === 'seed');
    for (const asset of this.assets) {
      this.verifyFile(asset);
    }
  }

  private verifyFile(asset: GeneratedAsset) {
    if (!/^[a-z0-9-]+\.jpg$/.test(asset.file)) throw new Error('Tên tệp ảnh không hợp lệ.');
    const bytes = readFileSync(DIRECTORY + asset.file);
    if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
      throw new Error(`Ảnh thiếu hoặc sai SHA-256: ${asset.id}`);
    }
  }

  byId(id: string): GeneratedAsset {
    const asset = this.assets.find((a) => a.id === id);
    if (!asset) throw new Error(`Thiếu ảnh demo: ${id}`);
    return asset;
  }

  forNews(id: string): GeneratedAsset {
    const asset = this.allAssets.find((a) => a.id === id);
    if (!asset) throw new Error(`Thiếu ảnh tin demo: ${id}`);
    this.verifyFile(asset);
    return asset;
  }

  optional(id: string): GeneratedAsset | undefined {
    return this.assets.find((asset) => asset.id === id);
  }

  forCategory(category: number, role: GeneratedAsset['role']): GeneratedAsset[] {
    const assets = this.assets.filter((a) => a.category === category && a.role === role);
    if (!assets.length) throw new Error(`Thiếu ảnh đúng loại hoa ${category}, dạng ${role}`);
    return assets;
  }

  forProduct(category: number, form: ProductForm, name: string, offset = 0): GeneratedAsset[] {
    const flowers = this.forCategory(category, 'flower');
    // Tên dài nhất trước: tránh "Cúc họa mi" khớp một phần của giống khác.
    const exact = [...flowers]
      .sort((a, b) => b.title.length - a.title.length)
      .find((a) => name.toLocaleLowerCase('vi').includes(a.title.toLocaleLowerCase('vi')));
    const flower = exact ?? flowers[offset % flowers.length]!;
    if (form === 'cut') return [flower, this.forCategory(category, 'garden')[0]!];
    return [this.forCategory(category, form)[0]!, flower];
  }

  private async prepare(asset: GeneratedAsset) {
    const cached = this.cache.get(asset.id);
    if (cached) return cached;
    const buffer = readFileSync(DIRECTORY + asset.file);
    const prepared = {
      file: { originalname: asset.file, mimetype: 'image/jpeg', size: buffer.length, buffer },
      image: await this.app.get(ImageProcessor).process(buffer),
    };
    this.cache.set(asset.id, prepared);
    return prepared;
  }

  /** Giữ ảnh người dùng tải; chỉ thay ảnh seed. Cùng asset/hash thì giữ nguyên UUID media. */
  async replace(
    type: string,
    id: string,
    assets: GeneratedAsset[],
    visibility: 'public' | 'private' = 'public',
  ) {
    const database = this.app.get(DataSource);
    const repo = database.getRepository(MediaFile);
    const current = await repo.find({
      where: { ownerType: type, ownerId: id },
      order: { position: 'ASC' },
    });
    if (current.some((file) => file.uploaderId !== null)) return;
    const alt = (asset: GeneratedAsset) =>
      asset.title.replace(/(?: tại vườn)? minh họa$/iu, '').slice(0, 200);
    // Hash dùng để đối chiếu nguồn, không đưa vào alt/chú thích mà khách đọc.
    const marker = {
      key: `ai:${type}:${id}`,
      value: createHash('sha256')
        .update(assets.map((asset) => `${asset.id}:${asset.sha256}`).join('|'))
        .digest('hex'),
    };
    const previous = await database
      .getRepository(ApplicationMetadata)
      .findOneBy({ key: marker.key });
    if (
      current.length === assets.length &&
      current.every((file, i) => file.alt === alt(assets[i]!)) &&
      previous?.value === marker.value
    )
      return;
    if (current.length === assets.length && previous?.value === marker.value) {
      await database.transaction(async (manager) => {
        for (const [index, file] of current.entries()) {
          await manager
            .getRepository(MediaFile)
            .update({ id: file.id }, { alt: alt(assets[index]!) });
        }
      });
      return;
    }
    // Nâng bản seed cũ chỉ đổi chú thích: giữ nguyên UUID ảnh đã nạp.
    const legacyAlt = (asset: GeneratedAsset) =>
      `${asset.title} · Minh họa AI Sunburst [${asset.id}:${asset.sha256.slice(0, 12)}]`.slice(
        0,
        200,
      );
    if (
      current.length === assets.length &&
      current.every((file, i) => file.alt === legacyAlt(assets[i]!))
    ) {
      await database.transaction(async (manager) => {
        for (const [index, file] of current.entries()) {
          await manager
            .getRepository(MediaFile)
            .update({ id: file.id }, { alt: alt(assets[index]!) });
        }
        await manager.getRepository(ApplicationMetadata).save(marker);
      });
      return;
    }
    const prepared = await Promise.all(assets.map((asset) => this.prepare(asset)));
    const media = this.app.get(MediaService);
    await database.transaction(async (manager) => {
      // Ảnh mới được xử lý và ghi trước; file cũ chỉ xóa sau commit thành công.
      for (const [index, asset] of assets.entries()) {
        const [saved] = await media.attach(manager, { type, id }, [prepared[index]!], {
          visibility,
          uploaderId: null,
          alt: alt(asset),
        });
        await manager.getRepository(MediaFile).update({ id: saved!.id }, { position: index });
      }
      if (current.length)
        await manager.getRepository(MediaFile).delete({ id: In(current.map((file) => file.id)) });
      await manager.getRepository(ApplicationMetadata).save(marker);
    });
    await Promise.all(current.map((file) => this.app.get(ImageStore).remove(file.id)));
  }
}
