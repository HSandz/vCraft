/** Chọn ảnh xem trước cho nhóm ảnh vườn trong danh sách công khai (ưu tiên ảnh cận cảnh cùng nhà vườn). */
const gardenPreviewSubjects = new Map([
  ['Hồng Sớm Cô Liên', 'Lán bó hoa'],
  ['Vườn ly Cô Thu', 'Lán bó hoa'],
  ['Thược dược Chú Bảy', 'Chi tiết'],
  ['Cúc họa mi Tây Tựu Xanh', 'Chi tiết'],
  ['Lay ơn Gia Bảo', 'Lán bó hoa'],
]);

// Xen ảnh lán bó hoa và cận cảnh của chính vườn trong các nhóm có bố cục ruộng tương tự.
export function gardenPreview<T extends { alt: string; uploaderId: string | null }>(photos: T[]) {
  const cover = photos[0];
  if (!cover || cover.uploaderId !== null || !cover.alt.startsWith('Toàn cảnh ')) return photos;
  const farm = cover.alt.slice('Toàn cảnh '.length);
  const preferred = gardenPreviewSubjects.get(farm);
  const preview =
    preferred &&
    photos.find(
      (p) =>
        p.uploaderId === null &&
        p.alt.startsWith(preferred + ' ') &&
        p.alt.endsWith(' tại ' + farm),
    );
  return preview ? [preview] : photos;
}
