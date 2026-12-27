import type { Media } from '../../lib/types';

export interface HeroMilestone {
  id: string;
  stage: string;
  images: readonly Media[];
}

export interface HeroPhotoResult {
  photo: Media | null;
  alt: string;
  source: 'selected-milestone' | 'fallback-milestone' | 'product' | 'none';
  photoMilestoneId: string | null;
  photoMilestoneStage: string | null;
}

/**
 * Chọn ảnh bìa và văn bản thay thế khớp đúng nguồn ảnh thật:
 * - Mốc đang chọn có ảnh: dùng ảnh và tên công đoạn của chính mốc đó.
 * - Mốc đang chọn không có ảnh (mốc chữ): lùi về ảnh mốc gần nhất có ảnh hoặc ảnh sản phẩm,
 *   và giữ alt theo đúng mốc/sản phẩm của ảnh đang hiển thị thay vì gán tên mốc mới lên ảnh cũ.
 */
export function resolveHeroPhoto(input: {
  title: string;
  milestones: readonly HeroMilestone[];
  selectedMilestone: HeroMilestone | null;
  product: { name: string; image: Media | null };
}): HeroPhotoResult {
  const selectedPhoto = input.selectedMilestone?.images[0] ?? null;
  if (selectedPhoto && input.selectedMilestone) {
    return {
      photo: selectedPhoto,
      alt: `${input.selectedMilestone.stage} · ${input.title}`,
      source: 'selected-milestone',
      photoMilestoneId: input.selectedMilestone.id,
      photoMilestoneStage: input.selectedMilestone.stage,
    };
  }
  const fallbackMilestone =
    [...input.milestones].reverse().find((m) => m.images.length > 0) ?? null;
  const fallbackPhoto = fallbackMilestone?.images[0] ?? null;
  if (fallbackPhoto && fallbackMilestone) {
    return {
      photo: fallbackPhoto,
      alt: `${fallbackMilestone.stage} · ${input.title}`,
      source: 'fallback-milestone',
      photoMilestoneId: fallbackMilestone.id,
      photoMilestoneStage: fallbackMilestone.stage,
    };
  }
  if (input.product.image) {
    return {
      photo: input.product.image,
      alt: `Ảnh sản phẩm ${input.product.name}`,
      source: 'product',
      photoMilestoneId: null,
      photoMilestoneStage: null,
    };
  }
  return {
    photo: null,
    alt: input.title,
    source: 'none',
    photoMilestoneId: null,
    photoMilestoneStage: null,
  };
}
