import { fold } from '../../lib/text';

export interface ProvinceItem {
  id: string;
  name: string;
}

export interface WardItem {
  id: string;
  provinceId: string;
  name: string;
}

/** Tọa độ trung tâm ước lượng theo mã tỉnh/thành để bản đồ tự đưa về gần khu vực đã chọn. */
const PROVINCE_CENTERS: Record<string, { lat: number; lng: number }> = {
  '01': { lat: 21.0285, lng: 105.8542 }, // Thành phố Hà Nội
  '79': { lat: 10.7769, lng: 106.7009 }, // Thành phố Hồ Chí Minh
  '31': { lat: 20.8449, lng: 106.6881 }, // Thành phố Hải Phòng
  '48': { lat: 16.0544, lng: 108.2022 }, // Thành phố Đà Nẵng
  '92': { lat: 10.0452, lng: 105.7469 }, // Thành phố Cần Thơ
  '46': { lat: 16.4637, lng: 107.5909 }, // Thành phố Huế
  '22': { lat: 20.9599, lng: 107.0425 }, // Tỉnh Quảng Ninh
  '24': { lat: 21.1861, lng: 106.0763 }, // Tỉnh Bắc Ninh
  '33': { lat: 20.6464, lng: 106.0511 }, // Tỉnh Hưng Yên
  '37': { lat: 20.2506, lng: 105.9745 }, // Tỉnh Ninh Bình
  '38': { lat: 19.8067, lng: 105.7852 }, // Tỉnh Thanh Hóa
  '40': { lat: 18.6796, lng: 105.6813 }, // Tỉnh Nghệ An
  '56': { lat: 12.2388, lng: 109.1967 }, // Tỉnh Khánh Hòa
  '68': { lat: 11.9404, lng: 108.4583 }, // Tỉnh Lâm Đồng
  '75': { lat: 10.9574, lng: 106.8427 }, // Tỉnh Đồng Nai
  '80': { lat: 10.6956, lng: 106.2431 }, // Tỉnh Tây Ninh
  '91': { lat: 10.3864, lng: 105.4352 }, // Tỉnh An Giang
};

/** Mặc định đưa bản đồ về khu vực Hà Nội / Tây Tựu khi người dùng chưa chọn tỉnh thành. */
export const DEFAULT_DELIVERY_CENTER = { lat: 21.0285, lng: 105.8542 };

const PRIORITY_PROVINCES = new Map<string, number>([
  ['01', 0], // Thành phố Hà Nội
  ['79', 1], // Thành phố Hồ Chí Minh
  ['48', 2], // Thành phố Đà Nẵng
  ['31', 3], // Thành phố Hải Phòng
  ['92', 4], // Thành phố Cần Thơ
  ['46', 5], // Thành phố Huế
]);

let provincesPromise: Promise<ProvinceItem[]> | null = null;
const wardsCache = new Map<string, Promise<WardItem[]>>();

/** Tải danh sách 34 Tỉnh / Thành phố (dữ liệu hành chính 2 cấp từ gói `new-vn-provinces`, tải lười). */
export function loadProvinces(): Promise<ProvinceItem[]> {
  if (!provincesPromise) {
    provincesPromise = import('new-vn-provinces/provinces').then(async (mod) => {
      const list = await mod.getAllProvincesSorted();
      return list
        .map((item) => ({ id: item.idProvince, name: item.name }))
        .sort((a, b) => {
          const pa = PRIORITY_PROVINCES.get(a.id) ?? 99;
          const pb = PRIORITY_PROVINCES.get(b.id) ?? 99;
          if (pa !== pb) return pa - pb;
          return a.name.localeCompare(b.name, 'vi');
        });
    });
  }
  return provincesPromise;
}

/** Tải danh sách Phường / Xã trực thuộc một Tỉnh / Thành phố từ gói `new-vn-provinces`. */
export function loadWards(provinceId: string): Promise<WardItem[]> {
  if (!provinceId) return Promise.resolve([]);
  let pending = wardsCache.get(provinceId);
  if (!pending) {
    pending = import('new-vn-provinces/provinces').then(async (mod) => {
      const list = await mod.getWardsByProvinceId(provinceId);
      return list
        .map((item) => ({ id: item.idWard, provinceId: item.idProvince, name: item.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    });
    wardsCache.set(provinceId, pending);
  }
  return pending;
}

export function provinceCenter(provinceId: string | undefined): { lat: number; lng: number } {
  if (!provinceId) return DEFAULT_DELIVERY_CENTER;
  return PROVINCE_CENTERS[provinceId] ?? DEFAULT_DELIVERY_CENTER;
}

function stripAdminPrefix(value: string): string {
  return fold(value)
    .replace(/^(thanh pho|tinh|phuong|xa|thi tran|dac khu)\s+/, '')
    .trim();
}

/** Khớp tên tỉnh/thành (hỗ trợ cả dạng ngắn như "Hà Nội" lẫn dạng đầy đủ "Thành phố Hà Nội"). */
export function findProvinceByName(
  provinces: readonly ProvinceItem[],
  name: string | undefined,
): ProvinceItem | undefined {
  const needle = fold(name ?? '');
  if (!needle) return undefined;
  const exact = provinces.find((item) => fold(item.name) === needle);
  if (exact) return exact;
  const bare = stripAdminPrefix(needle);
  return provinces.find((item) => stripAdminPrefix(item.name) === bare);
}

/** Khớp tên phường/xã (hỗ trợ dữ liệu cũ chưa có tiền tố "Phường"/"Xã", ví dụ "Tây Tựu"). */
export function findWardByName(
  wards: readonly WardItem[],
  name: string | undefined,
): WardItem | undefined {
  const needle = fold(name ?? '');
  if (!needle) return undefined;
  const exact = wards.find((item) => fold(item.name) === needle);
  if (exact) return exact;
  const bare = stripAdminPrefix(needle);
  return wards.find((item) => stripAdminPrefix(item.name) === bare);
}
