import { apiParams } from './api';
import { describe, expect, it } from 'vitest';
import { bloomsFirst, categoriesInSeason, formatProductSeason } from './season';

const calendar = [
  { slug: 'hoa-cuc', name: 'Hoa cúc', months: [10, 11, 12, 1, 2, 3] },
  { slug: 'hoa-hong', name: 'Hoa hồng', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  { slug: 'cuc-hoa-mi', name: 'Cúc họa mi', months: [10, 11] },
  { slug: 'loa-ken', name: 'Loa kèn', months: [3, 4, 5] },
  { slug: 'hoa-khac', name: 'Hoa khác', months: [11, 12] },
];

describe('Loại hoa đang mùa và định dạng chữ mùa (TK-31, TK-58)', () => {
  it('chỉ lấy loại có hoa trong tháng, giữ thứ tự phân loại và bỏ Hoa khác', () => {
    const slugs = (month: number) => categoriesInSeason(calendar, month).map((c) => c.slug);
    expect(slugs(11)).toEqual(['hoa-cuc', 'hoa-hong', 'cuc-hoa-mi']);
    expect(slugs(4)).toEqual(['hoa-hong', 'loa-ken']);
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
