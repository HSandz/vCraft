import { apiParams } from './api';
import { describe, expect, it } from 'vitest';
import { bloomsFirst, classifySeasons, formatProductSeason, formatSeasonShort } from './season';

const categories = [
  { id: '1', slug: 'hoa-cuc', name: 'Hoa cúc', productCount: 18 },
  { id: '2', slug: 'hoa-hong', name: 'Hoa hồng', productCount: 22 },
  { id: '3', slug: 'cuc-hoa-mi', name: 'Cúc họa mi', productCount: 10 },
  { id: '4', slug: 'loa-ken', name: 'Loa kèn', productCount: 9 },
  { id: '5', slug: 'hoa-khac', name: 'Hoa khác', productCount: 8 },
];

const calendar = [
  { slug: 'hoa-cuc', name: 'Hoa cúc', months: [10, 11, 12, 1, 2, 3] },
  { slug: 'hoa-hong', name: 'Hoa hồng', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  { slug: 'cuc-hoa-mi', name: 'Cúc họa mi', months: [10, 11] },
  { slug: 'loa-ken', name: 'Loa kèn', months: [3, 4, 5] },
  { slug: 'hoa-khac', name: 'Hoa khác', months: [11, 12] },
];

describe('TK-39 & TK-31: phân nhóm mùa hoa và định dạng chữ mùa', () => {
  it('tạo nhãn khoảng mùa vắt qua năm mới và lọc bỏ Hoa khác', () => {
    expect(formatSeasonShort([10, 11, 12, 1, 2, 3])).toBe('Th.10–Th.3');
    expect(formatSeasonShort([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe('Quanh năm');
    expect(formatSeasonShort([4])).toBe('Th.4');

    const nov = classifySeasons(calendar, categories, 11);
    expect(nov.map((c) => c.label)).toEqual(['Đang rộ', 'Cuối mùa']);
    expect(nov[0]!.items.map((i) => [i.slug, i.range, i.productCount])).toEqual([
      ['hoa-cuc', 'Th.10–Th.3', 18],
      ['hoa-hong', 'Quanh năm', 22],
    ]);
    expect(nov[1]!.items.map((i) => i.slug)).toEqual(['cuc-hoa-mi']);
    expect(nov.flatMap((c) => c.items).some((i) => i.slug === 'hoa-khac')).toBe(false);

    const feb = classifySeasons(calendar, categories, 3);
    expect(feb.find((c) => c.id === 'coming')?.items.map((i) => i.slug)).toEqual(['loa-ken']);
  });

  it('xếp mùa bắt đầu trong tháng được chọn và ẩn nhóm rỗng (TK-39)', () => {
    expect(classifySeasons(calendar, categories, 9).map((group) => group.label)).toEqual([
      'Đang rộ',
    ]);
    const oct = classifySeasons(calendar, categories, 10);
    expect(oct.find((group) => group.id === 'coming')?.items.map((item) => item.slug)).toEqual([
      'hoa-cuc',
      'cuc-hoa-mi',
    ]);
  });

  it('định dạng dòng mùa cho trang sản phẩm theo tháng hiện tại (TK-31)', () => {
    expect(formatProductSeason([11, 12, 1, 2, 3, 4], 11)).toBe('tháng 11 – tháng 4, đang vào mùa');
    expect(formatProductSeason([3, 4, 5], 11)).toBe('tháng 3 – tháng 5, ngoài mùa');
    expect(formatProductSeason([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 11)).toBe(
      'quanh năm, đang vào mùa',
    );
  });
});

it('chuyển bộ lọc tháng cùng phân loại sang API và nhận URL loai cũ', () => {
  expect(apiParams(new URLSearchParams('phan-loai=hoa-cuc&thang=2')).toString()).toBe(
    'category=hoa-cuc&month=2',
  );
  expect(apiParams(new URLSearchParams('loai=hoa-cuc&thu-hoach=growing')).toString()).toBe(
    'category=hoa-cuc&harvest=growing',
  );
});

describe('thứ tự hoa trên trang chủ', () => {
  it('đưa cây giống xuống sau hoa, giữ thứ tự còn lại', () => {
    const picked = bloomsFirst([
      { form: 'seedling', id: 'a' },
      { form: 'cut', id: 'b' },
      { form: 'pot', id: 'c' },
      { form: 'arrangement', id: 'd' },
    ]);
    expect(picked.map((p) => p.id)).toEqual(['b', 'c', 'd', 'a']);
  });
});
