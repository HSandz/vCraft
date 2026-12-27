import { describe, expect, it } from 'vitest';
import type { Media } from '../../lib/types';
import { resolveHeroPhoto } from './lot-hero';

function media(id: string): Media {
  return {
    id,
    thumb: `/media/${id}-thumb.webp`,
    medium: `/media/${id}-medium.webp`,
    large: `/media/${id}-large.webp`,
    width: 1200,
    height: 800,
    alt: null,
  };
}

describe('resolveHeroPhoto — khớp alt với đúng nguồn ảnh bìa trang truy xuất', () => {
  const m1 = { id: 'm1', stage: 'Làm đất, lên luống', images: [media('img-soil')] };
  const m2 = { id: 'm2', stage: 'Xuống giống', images: [media('img-seedling')] };
  const m3 = { id: 'm3', stage: 'Tách bầu, xếp khay', images: [] };
  const productImg = media('img-product');

  it('dùng ảnh và alt của chính mốc đang chọn khi mốc có ảnh', () => {
    const result = resolveHeroPhoto({
      title: 'Ly Sorbonne hồng',
      milestones: [m1, m2, m3],
      selectedMilestone: m1,
      product: { name: 'Ly Sorbonne hồng cây giống', image: productImg },
    });

    expect(result).toEqual({
      photo: m1.images[0],
      alt: 'Làm đất, lên luống · Ly Sorbonne hồng',
      source: 'selected-milestone',
      photoMilestoneId: 'm1',
      photoMilestoneStage: 'Làm đất, lên luống',
    });
  });

  it('không gán tên mốc chữ mới lên ảnh của mốc cũ khi lùi về ảnh mốc gần nhất', () => {
    const result = resolveHeroPhoto({
      title: 'Ly Sorbonne hồng',
      milestones: [m1, m2, m3],
      selectedMilestone: m3,
      product: { name: 'Ly Sorbonne hồng cây giống', image: productImg },
    });

    expect(result).toEqual({
      photo: m2.images[0],
      alt: 'Xuống giống · Ly Sorbonne hồng',
      source: 'fallback-milestone',
      photoMilestoneId: 'm2',
      photoMilestoneStage: 'Xuống giống',
    });
    expect(result.alt).not.toContain('Tách bầu');
  });

  it('không gán tên mốc lên ảnh sản phẩm khi lô chưa có ảnh mốc nào', () => {
    const result = resolveHeroPhoto({
      title: 'Cúc pha lê vàng',
      milestones: [m3],
      selectedMilestone: m3,
      product: { name: 'Cúc pha lê vàng', image: productImg },
    });

    expect(result).toEqual({
      photo: productImg,
      alt: 'Ảnh sản phẩm Cúc pha lê vàng',
      source: 'product',
      photoMilestoneId: null,
      photoMilestoneStage: null,
    });
    expect(result.alt).not.toContain('Tách bầu');
  });

  it('trả về trạng thái không có ảnh khi cả mốc và sản phẩm đều thiếu ảnh', () => {
    const result = resolveHeroPhoto({
      title: 'Cúc pha lê vàng',
      milestones: [],
      selectedMilestone: null,
      product: { name: 'Cúc pha lê vàng', image: null },
    });

    expect(result).toEqual({
      photo: null,
      alt: 'Cúc pha lê vàng',
      source: 'none',
      photoMilestoneId: null,
      photoMilestoneStage: null,
    });
  });
});
