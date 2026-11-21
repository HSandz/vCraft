import { describe, expect, it } from 'vitest';
import { formatCoordinate, parsePoint } from './location-point';

describe('điểm vị trí vườn từ ô tọa độ (QT-BD-07)', () => {
  it('nhận tọa độ hợp lệ, kể cả số thập phân và số âm', () => {
    expect(parsePoint('21.0683', '105.7301')).toEqual({ lat: 21.0683, lng: 105.7301 });
    expect(parsePoint('-33.5', '-70')).toEqual({ lat: -33.5, lng: -70 });
    expect(parsePoint('90', '180')).toEqual({ lat: 90, lng: 180 });
  });
  it('không đặt ghim khi ô trống, không phải số hoặc ngoài khoảng', () => {
    for (const [lat, lng] of [
      ['', '105'],
      ['21', ''],
      ['abc', '105'],
      ['21', 'Infinity'],
      ['91', '105'],
      ['21', '-180.5'],
      ['  ', '  '],
    ])
      expect(parsePoint(lat!, lng!)).toBeNull();
  });
  it('làm tròn tọa độ chọn trên bản đồ còn 6 chữ số thập phân', () => {
    expect(formatCoordinate(21.068312345678)).toBe('21.068312');
    expect(formatCoordinate(105.7)).toBe('105.7');
  });
});
