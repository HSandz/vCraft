import { describe, expect, it } from 'vitest';
import { detailFromList, listBack } from './list-navigation';

describe('listBack & detailFromList (khôi phục bộ lọc chỉ đường nội bộ)', () => {
  it('giữ chuỗi lọc và trang hợp lệ, bỏ qua đường dẫn ngoài hoặc ký tự không an toàn', () => {
    expect(detailFromList('/yeu-cau-bao-gia', 'id-1', '?den-luot=1&trang=2')).toBe(
      '/yeu-cau-bao-gia/id-1?ve=%3Fden-luot%3D1%26trang%3D2',
    );
    expect(detailFromList('/yeu-cau-bao-gia', 'id-1', '')).toBe('/yeu-cau-bao-gia/id-1');
    expect(detailFromList('/yeu-cau-bao-gia', 'id-1', '?')).toBe('/yeu-cau-bao-gia/id-1');

    expect(listBack('/yeu-cau-bao-gia', '?den-luot=1&trang=2')).toBe(
      '/yeu-cau-bao-gia?den-luot=1&trang=2',
    );
    expect(listBack('/yeu-cau-bao-gia', null)).toBe('/yeu-cau-bao-gia');
    expect(listBack('/yeu-cau-bao-gia', '?')).toBe('/yeu-cau-bao-gia');
    expect(listBack('/yeu-cau-bao-gia', 'https://evil.example/phish')).toBe('/yeu-cau-bao-gia');
    expect(listBack('/yeu-cau-bao-gia', '//evil.example')).toBe('/yeu-cau-bao-gia');
    expect(listBack('/yeu-cau-bao-gia', '/quan-tri/dieu-phoi')).toBe('/yeu-cau-bao-gia');
    expect(listBack('/yeu-cau-bao-gia', '?a=1#frag')).toBe('/yeu-cau-bao-gia');
    expect(listBack('/yeu-cau-bao-gia', '?a=1\\b')).toBe('/yeu-cau-bao-gia');
    expect(listBack('/yeu-cau-bao-gia', '?a=1\nLocation: //evil')).toBe('/yeu-cau-bao-gia');
  });
});

it('trả đúng trang kiểm duyệt và không chấp nhận đường dẫn khác', () => {
  const route = '/quan-tri/duyet-nha-vuon';
  for (const search of ['?trang-thai=pending&trang=2', '?muc=de-nghi&de-nghi=123']) {
    const url = new URL(detailFromList(route, '123', search), 'https://example.test');
    expect(listBack(route, url.searchParams.get('ve'))).toBe(route + search);
  }
  for (const value of [
    'https://evil.example/quan-tri/duyet-nha-vuon',
    '//evil.example',
    '/quan-tri/don-hang',
    null,
  ]) {
    expect(listBack(route, value)).toBe(route);
  }
});
