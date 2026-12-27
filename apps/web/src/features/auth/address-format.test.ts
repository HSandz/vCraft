import { describe, expect, it } from 'vitest';
import {
  buildAddressSnapshot,
  formatAddressRegion,
  formatFullAddress,
  hasCoordinates,
} from './address-format';
import { findProvinceByName, findWardByName, loadProvinces, loadWards } from './vn-locations';

describe('address-format', () => {
  it('ghép khu vực và địa chỉ đầy đủ, bỏ qua trường trống', () => {
    expect(
      formatAddressRegion({ ward: 'Phường Tây Tựu', district: '', province: 'Thành phố Hà Nội' }),
    ).toBe('Phường Tây Tựu, Thành phố Hà Nội');
    expect(
      formatFullAddress({
        address: '12 đường Tây Tựu',
        ward: 'Phường Tây Tựu',
        district: '',
        province: 'Thành phố Hà Nội',
      }),
    ).toBe('12 đường Tây Tựu, Phường Tây Tựu, Thành phố Hà Nội');
    expect(
      formatFullAddress({
        address: 'Số 18 Cầu Giấy',
        ward: 'Quan Hoa',
        district: 'Cầu Giấy',
        province: '',
      }),
    ).toBe('Số 18 Cầu Giấy, Quan Hoa, Cầu Giấy');
  });

  it('tạo addressSnapshot tương thích 5 phần tử cho dữ liệu cũ và 8 phần tử khi có tỉnh/tọa độ', () => {
    const legacy = {
      id: '1',
      label: 'Nhà riêng',
      recipientName: 'Nguyễn A',
      recipientPhone: '0912345678',
      address: '12 đường Tây Tựu',
      ward: 'Tây Tựu',
      district: 'Bắc Từ Liêm',
      province: '',
      lat: null,
      lng: null,
      isDefault: true,
    };
    expect(JSON.parse(buildAddressSnapshot(legacy))).toEqual([
      'Nguyễn A',
      '0912345678',
      '12 đường Tây Tựu',
      'Tây Tựu',
      'Bắc Từ Liêm',
    ]);

    const modern = {
      ...legacy,
      ward: 'Phường Tây Tựu',
      district: '',
      province: 'Thành phố Hà Nội',
      lat: 21.0694,
      lng: 105.7393,
    };
    expect(JSON.parse(buildAddressSnapshot(modern))).toEqual([
      'Nguyễn A',
      '0912345678',
      '12 đường Tây Tựu',
      'Phường Tây Tựu',
      '',
      'Thành phố Hà Nội',
      21.0694,
      105.7393,
    ]);
    expect(hasCoordinates(legacy)).toBe(false);
    expect(hasCoordinates(modern)).toBe(true);
  });
});

describe('vn-locations (new-vn-provinces)', () => {
  it('tải đủ 34 tỉnh/thành và phường/xã Hà Nội kèm khớp không dấu', async () => {
    const provinces = await loadProvinces();
    expect(provinces).toHaveLength(34);
    expect(provinces[0]?.name).toBe('Thành phố Hà Nội');

    const hanoi = findProvinceByName(provinces, 'Hà Nội');
    expect(hanoi?.id).toBe('01');

    const wards = await loadWards(hanoi!.id);
    expect(wards.length).toBeGreaterThan(100);
    expect(findWardByName(wards, 'Tây Tựu')?.name).toBe('Phường Tây Tựu');
    expect(findWardByName(wards, 'Phường Cầu Giấy')?.name).toBe('Phường Cầu Giấy');
  });
});
