import { describe, expect, it } from 'vitest';
import metadata from '../../assets/brand/images.json';
import { HOME_MOMENTS, VILLAGE_MOMENTS, oncePerStage } from './moments';

describe('khung minh họa nhịp làng', () => {
  it('mỗi khung có ảnh thật trong images.json và không trùng giữa hai trang', () => {
    const ids = [...HOME_MOMENTS, ...VILLAGE_MOMENTS].map((moment) => moment.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(Object.keys(metadata)).toContain(id);
  });

  it('chỉ giữ khung mới nhất (đứng đầu) của mỗi công đoạn', () => {
    const moments = [
      { stage: 'Tưới', id: 'hom-nay' },
      { stage: 'Tưới', id: 'thang-truoc' },
      { stage: 'Cắt', id: 'cat' },
    ];
    expect(oncePerStage(moments).map((moment) => moment.id)).toEqual(['hom-nay', 'cat']);
  });
});
