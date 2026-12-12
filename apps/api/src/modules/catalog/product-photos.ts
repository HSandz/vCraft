import type { MediaFile } from '../media/media.entity.js';

// Cặp ảnh cắt cành và bình hoa đã đối chiếu trực quan trong bộ demo.
// Các CSDL cũ chỉ lưu tên ảnh ở alt, không có mã asset trên từng tệp.
const verifiedVases = new Map([
  ['Cúc pha lê vàng', 'Bó hoa cúc cắm bình gốm'],
  ['Hồng đỏ', 'Bó hoa hồng cắm bình gốm'],
  ['Ly Sorbonne hồng', 'Bó hoa ly cắm bình gốm'],
  ['Đồng tiền đỏ', 'Bó hoa đồng tiền cắm bình gốm'],
  ['Thược dược đỏ cánh nhọn', 'Bó thược dược cắm bình gốm'],
  ['Cát tường trắng', 'Bó cát tường cắm bình gốm'],
  ['Lay ơn đỏ', 'Bó lay ơn cắm bình gốm'],
  ['Cúc họa mi trắng', 'Bó cúc họa mi cắm bình gốm'],
  ['Violet tím', 'Bó violet cắm bình gốm'],
  ['Loa kèn trắng', 'Bó loa kèn cắm bình gốm'],
  ['Hướng dương', 'Bó hoa khác cắm bình gốm'],
]);

type Photo = Pick<MediaFile, 'alt' | 'uploaderId'>;

export function publicProductPhotos<T extends Photo>(photos: T[]): T[] {
  const [cover, vase] = photos;
  if (
    !cover ||
    !vase ||
    cover.uploaderId !== null ||
    vase.uploaderId !== null ||
    !vase.alt.endsWith(' cắm bình gốm')
  )
    return photos;
  // Không đẩy ảnh luống, hộp mẫu hoặc bó chung của cả nhóm lên vị trí hover.
  return photos.filter(
    (photo, index) =>
      index === 0 ||
      photo.uploaderId !== null ||
      (index === 1 && verifiedVases.get(cover.alt) === vase.alt),
  );
}
