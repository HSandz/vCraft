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
    | 'brand'
    | 'sample'
    | 'review'
    | 'storefront'
    | 'ink'
    | 'keeper'
    | 'farm'
    | 'tour'
    | 'lifestyle';
  set?: 'seed' | 'brand' | 'ink';
  category: number | null;
  variant: number | null;
  stage: string | null;
  file: string;
  width: number;
  height: number;
  sha256: string;
}

const LIFESTYLE_IDS = [
  'cuc-lifestyle',
  'hong-lifestyle',
  'ly-lifestyle',
  'dong-tien-lifestyle',
  'thuoc-duoc-lifestyle',
  'cat-tuong-lifestyle',
  'lay-on-lifestyle',
  'hoa-mi-lifestyle',
  'violet-lifestyle',
  'loa-ken-lifestyle',
  'hoa-khac-lifestyle',
] as const;

export type ColorTag = 'vang' | 'trang' | 'do' | 'hong' | 'cam' | 'tim' | 'xanh' | 'kem';

/** Nhãn màu của ảnh sản phẩm, vườn và công đoạn có hoa nhìn thấy. */
export const ASSET_COLORS: Record<string, readonly ColorTag[]> = {
  'stage-buds': ['vang'],
  'stage-bundling': ['vang', 'trang'],
  'stage-dispatch': ['vang', 'trang', 'hong', 'cam'],
  'stage-harvest-cuc': ['vang'],
  'stage-harvest-hong': ['do', 'hong'],
  'stage-harvest-ly': ['trang', 'hong'],
  'stage-inspection': ['hong'],
  'stage-lily-buds': ['hong'],
  'stage-packing': ['vang', 'trang', 'hong', 'cam'],
  'stage-sorting': ['vang', 'trang'],
  'dong-tien-stage-buds': ['do'],
  'dong-tien-stage-harvest': ['do'],
  'hong-stage-buds': ['do'],
  'hoa-khac-stage-buds': ['vang'],
  'hoa-khac-stage-harvest': ['vang'],
  'hoa-mi-stage-buds': ['trang'],
  'hoa-mi-stage-harvest': ['trang'],
  'lay-on-stage-buds': ['do'],
  'lay-on-stage-harvest': ['do'],
  'loa-ken-stage-buds': ['trang', 'xanh'],
  'loa-ken-stage-harvest': ['trang', 'xanh'],
  'cat-tuong-stage-harvest': ['trang'],
  'thuoc-duoc-stage-buds': ['do'],
  'thuoc-duoc-stage-harvest': ['do'],
  'violet-stage-buds': ['tim'],
  'violet-stage-harvest': ['tim'],
  'cuc-flower-01': ['vang'],
  'cuc-flower-02': ['trang'],
  'cuc-flower-03': ['vang'],
  'cuc-flower-04': ['vang'],
  'cuc-flower-05': ['hong'],
  'cuc-flower-06': ['trang'],
  'cuc-flower-07': ['cam'],
  'cuc-arrangement': ['vang'],
  'cuc-pot': ['vang'],
  'cuc-seedling': ['vang'],
  'cuc-garden': ['vang'],
  'hong-flower-01': ['do'],
  'hong-flower-02': ['hong'],
  'hong-flower-03': ['do'],
  'hong-flower-04': ['kem', 'trang'],
  'hong-flower-05': ['hong'],
  'hong-flower-06': ['vang'],
  'hong-flower-07': ['trang'],
  'hong-arrangement': ['do'],
  'hong-pot': ['do'],
  'hong-seedling': ['do'],
  'hong-garden': ['do'],
  'ly-flower-01': ['hong'],
  'ly-flower-02': ['hong'],
  'ly-flower-03': ['vang'],
  'ly-flower-04': ['trang'],
  'ly-flower-05': ['do'],
  'ly-flower-06': ['cam'],
  'ly-arrangement': ['hong'],
  'ly-pot': ['hong'],
  'ly-seedling': ['hong'],
  'ly-garden': ['hong'],
  'dong-tien-flower-01': ['do'],
  'dong-tien-flower-02': ['cam'],
  'dong-tien-flower-03': ['hong'],
  'dong-tien-flower-04': ['vang'],
  'dong-tien-flower-05': ['trang'],
  'dong-tien-flower-06': ['hong', 'cam'],
  'dong-tien-arrangement': ['do'],
  'dong-tien-pot': ['do'],
  'dong-tien-seedling': ['do'],
  'dong-tien-garden': ['do'],
  'thuoc-duoc-flower-01': ['do'],
  'thuoc-duoc-flower-02': ['vang'],
  'thuoc-duoc-flower-03': ['cam'],
  'thuoc-duoc-flower-04': ['hong'],
  'thuoc-duoc-flower-05': ['trang'],
  'thuoc-duoc-arrangement': ['do'],
  'thuoc-duoc-pot': ['do'],
  'thuoc-duoc-seedling': ['do'],
  'thuoc-duoc-garden': ['do'],
  'cat-tuong-flower-01': ['trang'],
  'cat-tuong-flower-02': ['hong'],
  'cat-tuong-flower-03': ['xanh'],
  'cat-tuong-flower-04': ['hong'],
  'cat-tuong-flower-05': ['vang'],
  'cat-tuong-arrangement': ['trang'],
  'cat-tuong-pot': ['trang'],
  'cat-tuong-seedling': ['trang'],
  'cat-tuong-garden': ['trang'],
  'lay-on-flower-01': ['do'],
  'lay-on-flower-02': ['trang'],
  'lay-on-flower-03': ['vang'],
  'lay-on-flower-04': ['cam'],
  'lay-on-flower-05': ['hong'],
  'lay-on-arrangement': ['do'],
  'lay-on-pot': ['do'],
  'lay-on-seedling': ['do'],
  'lay-on-garden': ['do'],
  'hoa-mi-flower-01': ['trang'],
  'hoa-mi-flower-02': ['trang'],
  'hoa-mi-flower-03': ['trang'],
  'hoa-mi-flower-04': ['trang'],
  'hoa-mi-flower-05': ['trang'],
  'hoa-mi-arrangement': ['trang'],
  'hoa-mi-pot': ['trang'],
  'hoa-mi-seedling': ['trang'],
  'hoa-mi-garden': ['trang'],
  'violet-flower-01': ['tim'],
  'violet-flower-02': ['hong'],
  'violet-flower-03': ['trang'],
  'violet-flower-04': ['tim'],
  'violet-arrangement': ['tim'],
  'violet-pot': ['tim'],
  'violet-seedling': ['tim'],
  'violet-garden': ['tim'],
  'loa-ken-flower-01': ['trang'],
  'loa-ken-flower-02': ['trang', 'xanh'],
  'loa-ken-flower-03': ['trang'],
  'loa-ken-flower-04': ['trang'],
  'loa-ken-arrangement': ['trang'],
  'loa-ken-pot': ['trang'],
  'loa-ken-seedling': ['trang'],
  'loa-ken-garden': ['trang'],
  'hoa-khac-flower-01': ['vang'],
  'hoa-khac-flower-02': ['hong'],
  'hoa-khac-flower-03': ['tim'],
  'hoa-khac-flower-04': ['trang'],
  'hoa-khac-flower-05': ['do'],
  'hoa-khac-arrangement': ['vang'],
  'hoa-khac-pot': ['vang'],
  'hoa-khac-seedling': ['vang'],
  'hoa-khac-garden': ['vang'],
};

/** Rút từ khóa màu từ tên sản phẩm; bỏ từ "hồng" khi chỉ tên loài hoa hồng. */
export function extractColor(name: string): ColorTag | null {
  const lower = name
    .toLocaleLowerCase('vi')
    .replace(/\bhoa\s+hồng\b/gu, ' ')
    .replace(/(?:^|\s)hồng(?=\s+(?:đỏ|nhung|vàng|bạch|kem|cổ|phấn))/gu, ' ');
  if (/(?:^|\s)(?:đỏ|nhung)(?=$|\s)/u.test(lower)) return 'do';
  if (/(?:^|\s)(?:trắng|bạch)(?=$|\s)/u.test(lower)) return 'trang';
  if (/(?:^|\s)vàng(?=$|\s)/u.test(lower)) return 'vang';
  if (/(?:^|\s)cam(?=$|\s)/u.test(lower)) return 'cam';
  if (/(?:^|\s)(?:hồng|phấn)(?=$|\s)/u.test(lower)) return 'hong';
  if (/(?:^|\s)tím(?=$|\s)/u.test(lower)) return 'tim';
  if (/(?:^|\s)xanh(?=$|\s)/u.test(lower)) return 'xanh';
  if (/(?:^|\s)kem(?=$|\s)/u.test(lower)) return 'kem';
  return null;
}

export function colorMatchesAsset(color: ColorTag | null, assetId: string): boolean {
  if (color === null) return true;
  const tags = ASSET_COLORS[assetId];
  return tags ? tags.includes(color) : true;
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
    const nameColor = extractColor(name);
    const colorMatched = nameColor ? flowers.filter((a) => colorMatchesAsset(nameColor, a.id)) : [];
    const flower =
      exact ??
      (colorMatched.length ? colorMatched[offset % colorMatched.length]! : undefined) ??
      flowers[offset % flowers.length]!;
    const secondary =
      category === 10 && flower.id !== 'hoa-khac-flower-01'
        ? this.byId('hoa-khac-hands')
        : this.forCategory(category, 'garden')[0]!;
    const lifestyle = this.optional(LIFESTYLE_IDS[category] ?? '');
    if (form === 'cut') return lifestyle ? [flower, lifestyle, secondary] : [flower, secondary];
    const formAsset = this.forCategory(category, form)[0]!;
    const flowerColors = ASSET_COLORS[flower.id] ?? [];
    const formColors = ASSET_COLORS[formAsset.id] ?? [];
    const formMatchesSpeciesAndColor =
      (category !== 10 || flower.id === 'hoa-khac-flower-01') &&
      colorMatchesAsset(nameColor, formAsset.id) &&
      formColors.some((c) => flowerColors.includes(c));
    if (formMatchesSpeciesAndColor) {
      return lifestyle ? [formAsset, lifestyle, flower] : [formAsset, flower];
    }
    return lifestyle ? [flower, lifestyle, secondary] : [flower, secondary];
  }

  /** S-2: danh sách vị trí ảnh bìa phân biệt cho một loại hoa (gồm mọi giống cắt cành + ba dạng bó/chậu/giống). */
  productSlots(
    category: number,
  ): { form: ProductForm; flower: GeneratedAsset; cover: GeneratedAsset }[] {
    const flowers = this.forCategory(category, 'flower');
    const slots: { form: ProductForm; flower: GeneratedAsset; cover: GeneratedAsset }[] =
      flowers.map((flower) => ({ form: 'cut' as ProductForm, flower, cover: flower }));
    for (const form of ['arrangement', 'pot', 'seedling'] as const) {
      const formAsset = this.forCategory(category, form)[0]!;
      const formColors = ASSET_COLORS[formAsset.id] ?? [];
      const matchingFlower =
        category === 10
          ? this.byId('hoa-khac-flower-01')
          : (flowers.find((f) => (ASSET_COLORS[f.id] ?? []).some((c) => formColors.includes(c))) ??
            flowers[0]!);
      slots.push({ form, flower: matchingFlower, cover: formAsset });
    }
    return slots;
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
