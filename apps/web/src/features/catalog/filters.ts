export const VALID_FORMS = ['cut', 'pot', 'seedling', 'arrangement'] as const;
export const VALID_CHANNELS = ['wholesale', 'retail', 'sample'] as const;
export const VALID_HARVESTS = ['growing', 'harvest-soon'] as const;
export const VALID_SORTS = [
  'newest',
  'price_asc',
  'price_desc',
  'best_selling',
  'top_rated',
] as const;

export type CatalogForm = (typeof VALID_FORMS)[number];
export type CatalogChannel = (typeof VALID_CHANNELS)[number];
export type CatalogHarvest = (typeof VALID_HARVESTS)[number];
export type CatalogSort = (typeof VALID_SORTS)[number];

const FORM_SET = new Set<string>(VALID_FORMS);
const CHANNEL_SET = new Set<string>(VALID_CHANNELS);
const HARVEST_SET = new Set<string>(VALID_HARVESTS);
const SORT_SET = new Set<string>(VALID_SORTS);

const URL_TO_API: ReadonlyArray<readonly [urlKey: string, apiKey: string]> = [
  ['tim', 'q'],
  ['phan-loai', 'category'],
  ['nha-vuon', 'artisan'],
  ['dang', 'form'],
  ['kenh', 'channel'],
  ['danh-gia', 'minRating'],
  ['con-hang', 'inStockOnly'],
  ['thang', 'month'],
  ['thu-hoach', 'harvest'],
  ['sap-xep', 'sort'],
  ['trang', 'page'],
];

function parsePositiveInt(raw: string | null, min: number, max: number): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return String(n);
}

function parseMinRating(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 1 || n > 5) return null;
  return String(n);
}

function parseText(raw: string | null, maxLength: number): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

/**
 * Kiểm tra và chuẩn hóa toàn bộ tham số lọc của danh mục `/hoa` phía trình duyệt.
 * Bỏ mọi khóa lạ hoặc giá trị ngoài tập hợp lệ của API (ví dụ `?kenh=le`) để không gửi 422 lên máy chủ.
 */
export function sanitizeCatalogParams(input: URLSearchParams): {
  params: URLSearchParams;
  changed: boolean;
} {
  const clean = new URLSearchParams();

  const tim = parseText(input.get('tim'), 100);
  if (tim) clean.set('tim', tim);

  const phanLoai = parseText(input.get('phan-loai') ?? input.get('loai'), 80);
  if (phanLoai) clean.set('phan-loai', phanLoai);

  const nhaVuon = parseText(input.get('nha-vuon'), 100);
  if (nhaVuon) clean.set('nha-vuon', nhaVuon);

  const dang = input.get('dang')?.trim() ?? '';
  if (FORM_SET.has(dang)) clean.set('dang', dang);

  const kenh = input.get('kenh')?.trim() ?? '';
  if (CHANNEL_SET.has(kenh)) clean.set('kenh', kenh);

  const danhGia = parseMinRating(input.get('danh-gia'));
  if (danhGia) clean.set('danh-gia', danhGia);

  if (input.get('con-hang')?.trim() === '1') clean.set('con-hang', '1');

  const thang = parsePositiveInt(input.get('thang'), 1, 12);
  if (thang) clean.set('thang', thang);

  const thuHoach = input.get('thu-hoach')?.trim() ?? '';
  if (HARVEST_SET.has(thuHoach)) clean.set('thu-hoach', thuHoach);

  const sapXep = input.get('sap-xep')?.trim() ?? '';
  if (SORT_SET.has(sapXep) && sapXep !== 'newest') clean.set('sap-xep', sapXep);

  const trang = parsePositiveInt(input.get('trang'), 2, 10_000);
  if (trang) clean.set('trang', trang);

  const changed = !sameParams(input, clean);
  return { params: clean, changed };
}

function sameParams(a: URLSearchParams, b: URLSearchParams): boolean {
  const entriesA = Array.from(a.entries());
  const entriesB = Array.from(b.entries());
  if (entriesA.length !== entriesB.length) return false;
  for (let i = 0; i < entriesA.length; i += 1) {
    if (entriesA[i]![0] !== entriesB[i]![0] || entriesA[i]![1] !== entriesB[i]![1]) return false;
  }
  return true;
}

/** Chuyển tham số URL tiếng Việt đã làm sạch sang tham số query của `/api/products`. */
export function toProductApiParams(input: URLSearchParams): URLSearchParams {
  const { params } = sanitizeCatalogParams(input);
  const result = new URLSearchParams();
  for (const [urlKey, apiKey] of URL_TO_API) {
    const value = params.get(urlKey);
    if (value) result.set(apiKey, value);
  }
  return result;
}
