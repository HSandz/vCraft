import { describe, expect, it } from 'vitest';
import metadata from '../../assets/brand/images.json';
import { HOME_MOMENTS, VILLAGE_MOMENTS, oncePerStage, journalHighlights } from './moments';

describe('khung minh họa nhịp làng', () => {
  it('mỗi khung có ảnh thật trong images.json và không trùng giữa hai trang', () => {
    const ids = [...HOME_MOMENTS, ...VILLAGE_MOMENTS].map((moment) => moment.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(Object.keys(metadata)).toContain(id);
  });

  it('cùng công đoạn vẫn đủ bốn ảnh khác lô, ưu tiên vườn hoặc công đoạn chưa có', () => {
    const all = Array.from({ length: 8 }, (_, i) => ({
      id: 'img' + i,
      stage: 'Đóng gói',
      batchCode: 'code' + i,
      artisanSlug: 'farm' + Math.floor(i / 2),
    }));
    expect(journalHighlights(all).map((m) => m.id)).toEqual(['img0', 'img2', 'img4', 'img6']);
    const first = all[0]!;
    expect(
      journalHighlights([...all, { ...first, id: 'new', batchCode: 'new', stage: 'Thu' }]).map(
        (m) => m.id,
      ),
    ).toEqual(['img0', 'new', 'img2', 'img4']);
    expect(
      journalHighlights([first, { ...first, id: 'other' }, { ...first, batchCode: 'other' }]),
    ).toEqual([first]);
    expect(journalHighlights(all.slice(0, 2))).toEqual(all.slice(0, 2));
    expect(journalHighlights([])).toEqual([]);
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
