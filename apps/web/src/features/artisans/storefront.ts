export type StoreSection = 'hoa' | 'lich-don' | 'nhat-ky' | 'danh-gia';

export const STORE_SECTIONS: readonly { key: StoreSection; label: string }[] = [
  { key: 'hoa', label: 'Hoa' },
  { key: 'lich-don', label: 'Lịch đón' },
  { key: 'nhat-ky', label: 'Nhật ký' },
  { key: 'danh-gia', label: 'Đánh giá' },
];

const FLOWER_FILTER_KEYS = ['q', 'loai', 'hinh-thuc', 'kenh', 'sap-xep', 'trang'] as const;

export function parseStoreSectionParam(raw: string | null | undefined): StoreSection | null {
  switch (raw?.trim().toLowerCase()) {
    case 'hoa':
      return 'hoa';
    case 'lich-don':
    case 'trai-nghiem':
      return 'lich-don';
    case 'nhat-ky':
    case 'lua':
      return 'nhat-ky';
    case 'danh-gia':
      return 'danh-gia';
    default:
      return null;
  }
}

export function sectionFromHash(hash: string | null | undefined): StoreSection | null {
  switch (hash?.replace(/^#/, '').trim().toLowerCase()) {
    case 'den-vuon':
    case 'lich-don':
      return 'lich-don';
    case 'batches-heading':
    case 'nhat-ky':
    case 'lua':
      return 'nhat-ky';
    case 'danh-gia-vuon':
    case 'danh-gia':
      return 'danh-gia';
    case 'hoa-vuon':
    case 'mua-hoa':
    case 'hoa':
      return 'hoa';
    default:
      return null;
  }
}

export function cameFromVillageMap(referrer: string | null | undefined): boolean {
  if (!referrer) return false;
  try {
    const pathname = new URL(referrer, 'http://localhost').pathname.replace(/\/+$/, '');
    return pathname === '/ban-do';
  } catch {
    return false;
  }
}

export function hasFlowerFilters(params: URLSearchParams): boolean {
  return FLOWER_FILTER_KEYS.some((key) => Boolean(params.get(key)));
}

/**
 * Xác định mục đang mở trên gian hàng `/nha-vuon/:slug`:
 * ưu tiên `?muc=`, sau đó tới bộ lọc hoa trong URL, neo `#...` cũ, nguồn từ `/ban-do` (mở thẳng Lịch đón),
 * và mặc định là `hoa`.
 */
export function resolveStoreSection(
  params: URLSearchParams,
  options: { hash?: string; referrer?: string; fromMap?: boolean } = {},
): StoreSection {
  const explicit = parseStoreSectionParam(params.get('muc'));
  if (explicit) return explicit;
  if (hasFlowerFilters(params)) return 'hoa';
  const hashed = sectionFromHash(options.hash);
  if (hashed) return hashed;
  if (options.fromMap || cameFromVillageMap(options.referrer)) return 'lich-don';
  return 'hoa';
}

/** Tạo URL liên kết sâu cho từng mục gian hàng mà vẫn giữ bộ lọc và tham số khác trong URL. */
export function buildStoreSectionHref(
  slug: string,
  currentParams: URLSearchParams,
  section: StoreSection,
): string {
  const next = new URLSearchParams(currentParams);
  next.set('muc', section);
  const qs = next.toString();
  return `/nha-vuon/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
}
