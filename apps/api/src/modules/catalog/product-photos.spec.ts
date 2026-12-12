import { describe, expect, it } from 'vitest';
import { publicProductPhotos } from './product-photos.js';

describe('Ảnh công khai của sản phẩm', () => {
  const demo = (alt: string) => ({ alt, uploaderId: null });
  const vase = demo('Bó hoa hồng cắm bình gốm');
  const field = demo('Luống hoa hồng');
  it('giữ đúng cặp đã duyệt, không đưa luống chung lên khi bỏ bình sai màu', () => {
    const red = demo('Hồng đỏ');
    const pink = demo('Hồng phấn');
    expect(publicProductPhotos([red, vase, field])).toEqual([red, vase]);
    expect(publicProductPhotos([pink, vase, field])).toEqual([pink]);
  });
  it('giữ ảnh người dùng kể cả khi trùng chú thích demo', () => {
    const uploaded = { ...vase, uploaderId: 'user' };
    const mixed = [demo('Hồng phấn'), vase, uploaded];
    expect(publicProductPhotos(mixed)).toEqual([mixed[0], uploaded]);
    expect(publicProductPhotos([uploaded, vase])).toEqual([uploaded, vase]);
    expect(publicProductPhotos([])).toEqual([]);
  });
});
