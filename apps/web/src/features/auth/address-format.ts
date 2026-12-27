import type { SavedAddress } from './api';

export interface AddressLike {
  recipientName: string;
  recipientPhone: string;
  address: string;
  ward: string;
  district?: string;
  province?: string;
  lat?: number | null;
  lng?: number | null;
}

/** Chuỗi khu vực (Phường/Xã, [Quận/Huyện cũ nếu có], Tỉnh/Thành phố). */
export function formatAddressRegion(
  address: Pick<AddressLike, 'ward' | 'district' | 'province'>,
): string {
  return [address.ward, address.district, address.province].filter(Boolean).join(', ');
}

/** Địa chỉ đầy đủ một dòng để hiện trong thẻ địa chỉ, giỏ/thanh toán và gợi ý RFQ. */
export function formatFullAddress(
  address: Pick<AddressLike, 'address' | 'ward' | 'district' | 'province'>,
): string {
  return [address.address, address.ward, address.district, address.province]
    .filter(Boolean)
    .join(', ');
}

export function hasCoordinates(
  address: Pick<AddressLike, 'lat' | 'lng'> | null | undefined,
): address is { lat: number; lng: number } {
  return (
    address != null &&
    typeof address.lat === 'number' &&
    typeof address.lng === 'number' &&
    Number.isFinite(address.lat) &&
    Number.isFinite(address.lng)
  );
}

/**
 * Chuỗi ảnh chụp địa chỉ gửi kèm `POST /api/cart/checkout` để phát hiện địa chỉ vừa đổi ở tab khác.
 * Khớp chính xác công thức phía API (`retail.service.ts`), giữ tương thích 5 phần tử cho địa chỉ cũ.
 */
export function buildAddressSnapshot(address: SavedAddress): string {
  const province = address.province ?? '';
  const lat = address.lat ?? null;
  const lng = address.lng ?? null;
  const hasExtended = Boolean(province) || lat !== null || lng !== null;
  return JSON.stringify(
    hasExtended
      ? [
          address.recipientName,
          address.recipientPhone,
          address.address,
          address.ward,
          address.district,
          province,
          lat,
          lng,
        ]
      : [
          address.recipientName,
          address.recipientPhone,
          address.address,
          address.ward,
          address.district,
        ],
  );
}
