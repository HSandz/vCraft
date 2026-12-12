import { publicProductPhotos } from '../../modules/catalog/product-photos.js';
import type { INestApplication } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ASSET_COLORS,
  colorMatchesAsset,
  DemoImages,
  extractColor,
  type GeneratedAsset,
} from './generated-assets.js';

const MANIFEST_PATH = fileURLToPath(
  new URL('../../../seed-assets/generated/manifest.json', import.meta.url),
);

describe('S-2: khớp màu và ảnh sản phẩm seed trong generated-assets', () => {
  const images = new DemoImages(null as unknown as INestApplication);
  const manifest: GeneratedAsset[] = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));

  it('mọi ảnh loài hoa, dạng sản phẩm và luống vườn đều khai báo nhãn màu', () => {
    const missing = manifest
      .filter(
        (asset) =>
          (asset.set ?? 'seed') === 'seed' &&
          ['flower', 'arrangement', 'pot', 'seedling', 'garden'].includes(asset.role) &&
          !ASSET_COLORS[asset.id]?.length,
      )
      .map((asset) => asset.id);
    expect(missing).toEqual([]);
  });

  it('rút đúng từ khóa màu, không nhầm "hồng" của loài hoa hồng', () => {
    expect(extractColor('Hồng đỏ cắt cành 50 cm')).toBe('do');
    expect(extractColor('Hồng nhung đỏ bó 15 cành')).toBe('do');
    expect(extractColor('Hồng vàng bó 20 cành')).toBe('vang');
    expect(extractColor('Hồng bạch chậu 16 cm')).toBe('trang');
    expect(extractColor('Hồng kem Juliet bó 15 cành')).toBe('kem');
    expect(extractColor('Hồng phấn 50 cm')).toBe('hong');
    expect(extractColor('Hồng cổ Sapa chậu 18 cm')).toBeNull();
    expect(extractColor('Hoa hồng bó tại vườn 15 cành')).toBeNull();
    expect(extractColor('Cúc chi hồng bó 15 cành')).toBe('hong');
    expect(extractColor('Thược dược cam đại đóa bó 10 cành')).toBe('cam');
    expect(extractColor('Cát tường xanh nhạt 45 cm')).toBe('xanh');
    expect(extractColor('Violet tím 50 cm')).toBe('tim');
  });

  it('bó, chậu hoặc giống khác màu không dùng ảnh mặc định sai màu hay sai loài', () => {
    const cases: [number, 'cut' | 'arrangement' | 'pot' | 'seedling', string, string][] = [
      [0, 'arrangement', 'Cúc chi hồng bó 15 cành', 'cuc-flower-05'],
      [0, 'pot', 'Cúc chi hồng chậu 16 cm', 'cuc-flower-05'],
      [1, 'arrangement', 'Hồng kem Juliet bó 15 cành', 'hong-flower-04'],
      [1, 'arrangement', 'Hồng bạch bó 10 cành', 'hong-flower-07'],
      [4, 'arrangement', 'Thược dược cam đại đóa bó 10 cành', 'thuoc-duoc-flower-03'],
      [4, 'arrangement', 'Thược dược hồng phấn bó 15 cành', 'thuoc-duoc-flower-04'],
      [4, 'arrangement', 'Thược dược trắng bó 10 cành', 'thuoc-duoc-flower-05'],
      [6, 'arrangement', 'Lay ơn trắng bó 10 cành', 'lay-on-flower-02'],
      [6, 'arrangement', 'Lay ơn đỏ bó 10 cành', 'lay-on-arrangement'],
      [10, 'arrangement', 'Mõm sói hồng bó 15 cành', 'hoa-khac-flower-02'],
      [10, 'arrangement', 'Hướng dương bó 10 cành', 'hoa-khac-arrangement'],
    ];
    for (const [category, form, name, expectedCoverId] of cases) {
      const [cover] = images.forProduct(category, form, name, 0);
      expect(cover?.id, name).toBe(expectedCoverId);
      expect(colorMatchesAsset(extractColor(name), cover!.id), name).toBe(true);
    }

    expect(images.forProduct(2, 'pot', 'Ly Sorbonne hồng chậu 18 cm')[0]?.id).toBe('ly-pot');
    expect(images.forProduct(2, 'seedling', 'Ly Sorbonne hồng bầu 6 cm')[0]?.id).toBe(
      'ly-seedling',
    );
    expect(images.forProduct(2, 'arrangement', 'Ly Sorbonne hồng bó 10 cành')[0]?.id).toBe(
      'ly-arrangement',
    );
  });

  it('chỉ hiện ảnh phụ đã đối chiếu với giống, màu và dạng bán', () => {
    const gallery = (category: number, form: 'cut' | 'pot', name: string) =>
      publicProductPhotos(
        images
          .forProduct(category, form, name)
          .map((asset) => ({ alt: asset.title, uploaderId: null })),
      );
    expect(gallery(10, 'cut', 'Mõm sói hồng cắt cành')).toHaveLength(1);
    expect(gallery(0, 'cut', 'Cúc pha lê trắng')).toHaveLength(1);
    expect(gallery(1, 'pot', 'Hồng đỏ chậu 18 cm')).toHaveLength(1);
    for (let cat = 0; cat <= 10; cat++) {
      const pairs = images
        .forCategory(cat, 'flower')
        .filter((flower) => gallery(cat, 'cut', flower.title).length === 2);
      expect(pairs, String(cat)).toHaveLength(1);
    }
  });

  it('productSlots mỗi loại hoa đều có ảnh bìa phân biệt và khớp màu', () => {
    for (let cat = 0; cat <= 10; cat++) {
      const slots = images.productSlots(cat);
      const coverIds = slots.map((slot) => slot.cover.id);
      expect(new Set(coverIds).size, `category ${cat}`).toBe(slots.length);
      for (const slot of slots) {
        const picked = images.forProduct(cat, slot.form, `${slot.flower.title} thử`);
        expect(picked[0]?.id, `cat ${cat} ${slot.form} ${slot.flower.title}`).toBe(slot.cover.id);
      }
    }
  });
});
