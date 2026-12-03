import type { BrandName } from '../../components/brand-image';

/** Bộ `brand-moment-*` theo thứ tự của kế hoạch ảnh; nửa đầu ở trang chủ, nửa sau ở trang làng. */
const BRAND_MOMENTS = [
  'Sương sớm trên cánh hồng',
  'Hàng xô hoa trong lán',
  'Đôi tay buộc lạt bó hoa',
  'Phun sương tưới luống hoa',
  'Thùng xốp đóng hoa sỉ',
  'Giỏ tre đựng hoa cắt sáng sớm',
  'Xe rùa giữa luống hoa',
  'Mưa nhẹ trên mái nhà lưới',
  'Hoàng hôn trên ruộng lay ơn',
  'Kéo cắt cành và găng tay trên bàn',
  'Bó thược dược trên yên xe đạp',
  'Chậu nước ngâm dưỡng cành',
  'Hàng cọc tre và dây đỡ luống hoa',
  'Ruộng họa mi trắng trong sương',
  'Nụ ly vừa hé màu trong nhà lưới',
  'Bó hướng dương trên bàn gỗ mộc',
].map((caption, index) => ({
  id: `moment-${String(index + 1).padStart(2, '0')}` as BrandName,
  caption,
}));
export const HOME_MOMENTS = BRAND_MOMENTS.slice(0, 8);
export const VILLAGE_MOMENTS = BRAND_MOMENTS.slice(8);

/**
 * Các lứa cùng công đoạn thường dùng ảnh giống nhau; mỗi công đoạn chỉ hiện một khung trên một trang.
 * API trả mốc mới nhất trước, nên giữ mốc gặp đầu tiên.
 */
export function oncePerStage<T extends { stage: string }>(moments: T[]): T[] {
  const stages = new Set<string>();
  return moments.filter((moment) => !stages.has(moment.stage) && stages.add(moment.stage));
}
