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

// Mỗi mốc khớp giờ và nội dung của ảnh `brand-day-*` (kế hoạch ảnh §7.4).
export const DAY_TIMELINE = [
  {
    time: '03:00',
    title: 'Chợ hoa đêm Tây Tựu',
    caption: 'Từ nửa đêm đến rạng sáng, trục đường hoa sáng đèn theo từng chuyến xe rời làng.',
    image: 'day-0300-market',
  },
  {
    time: '05:30',
    title: 'Cắt hoa sương sớm',
    caption: 'Cắt cành khi sương còn đọng trên lá để giữ thân căng nước và bền cánh.',
    image: 'day-0530-harvest',
  },
  {
    time: '08:00',
    title: 'Đóng bó giấy kraft',
    caption: 'Phân loại từng cỡ nụ, bọc giấy kraft thoáng ẩm và gắn tem lô tại sân vườn.',
    image: 'day-0800-bundling',
  },
  {
    time: '11:00',
    title: 'Chăm luống trong nhà lưới',
    caption: 'Phun sương giữ ẩm, tỉa nụ phụ và dựng dây đỡ cho thân hoa thẳng.',
    image: 'day-1100-greenhouse',
  },
  {
    time: '16:00',
    title: 'Hoa rời làng',
    caption: 'Bó hoa xếp lên xe, theo đường làng ra phố cho kịp chuyến giao.',
    image: 'day-1600-delivery',
  },
  {
    time: '18:30',
    title: 'Thắp đèn trên ruộng cúc',
    caption: 'Kéo dài thời gian chiếu sáng để điều tiết thời điểm phân hóa mầm hoa đón vụ Tết.',
    image: 'day-1830-lamps',
  },
] as const;

/**
 * Lấy mốc đại diện của từng công đoạn trước khi bổ sung ảnh của các vườn khác.
 * API trả mốc mới nhất trước, nên giữ mốc gặp đầu tiên.
 */
export function oncePerStage<T extends { stage: string }>(moments: T[]): T[] {
  const stages = new Set<string>();
  return moments.filter((moment) => !stages.has(moment.stage) && stages.add(moment.stage));
}

export function journalHighlights<
  T extends { stage: string; id: string; batchCode: string; artisanSlug: string },
>(moments: T[]) {
  const images = new Set<string>();
  const batches = new Set<string>();
  const unique = moments.filter((m) => {
    if (images.has(m.id) || batches.has(m.batchCode)) return false;
    batches.add(m.batchCode);
    images.add(m.id);
    return true;
  });
  const result = oncePerStage(unique).slice(0, 4);
  const farms = new Set(result.map((m) => m.artisanSlug));
  for (const m of unique) {
    if (result.length === 4) break;
    if (farms.has(m.artisanSlug)) continue;
    farms.add(m.artisanSlug);
    result.push(m);
  }
  for (const m of unique) {
    if (result.length === 4) break;
    if (!result.includes(m)) result.push(m);
  }
  return result;
}
