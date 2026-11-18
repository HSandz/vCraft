import { describe, expect, it } from 'vitest';
import { keepUnits } from '../../lib/text';
import { lotNameParts } from './lot-name';

describe('Tên lô hiển thị (TK-27)', () => {
  it('tách loài giống, quy cách và lứa', () => {
    expect(lotNameParts('Ly Sorbonne hồng cắt cành 45 cm lứa tháng 10/2026')).toEqual({
      title: 'Ly Sorbonne hồng',
      spec: 'cắt cành 45 cm',
      cycle: 'Lứa tháng 10/2026',
    });
    expect(lotNameParts('Cúc chi hồng bó 25 cành lứa tháng 8/2026')).toMatchObject({
      title: 'Cúc chi hồng',
      spec: 'bó 25 cành',
    });
    expect(lotNameParts('Violet tím cây giống bầu 6 cm lứa tháng 11/2026').spec).toBe(
      'cây giống bầu 6 cm',
    );
    expect(lotNameParts('Hồng nhung chậu 18 cm lứa tháng 3/2027').spec).toBe('chậu 18 cm');
  });
  it('tên không theo mẫu dùng nguyên văn làm tiêu đề', () => {
    expect(lotNameParts('Lứa nhập từ vườn')).toEqual({
      title: 'Lứa nhập từ vườn',
      spec: null,
      cycle: null,
    });
    expect(lotNameParts('Cát tường xanh')).toMatchObject({ title: 'Cát tường xanh', cycle: null });
  });
});

describe('Số và đơn vị đi liền nhau', () => {
  it('dùng khoảng trắng không ngắt cho cm, cành, đ và tháng', () => {
    expect(keepUnits('Cành dài 50 cm, bó 20 cành, 5.000 đ')).toBe(
      'Cành dài 50 cm, bó 20 cành, 5.000 đ',
    );
    expect(keepUnits('lứa tháng 11/2026')).toBe('lứa tháng 11/2026');
  });
  it('không ghép chữ cái thành đơn vị khác', () => {
    expect(keepUnits('60 cmx và 3 gam')).toBe('60 cmx và 3 gam');
  });
});
