import { describe, expect, it } from 'vitest';
import { fold, matchOptions } from './text';

const names = [
  'Cúc họa mi',
  'Hoa hồng',
  'Đồng tiền',
  'Lay ơn',
  'Hoa mi trắng',
  'Thược dược',
  'Cát tường',
].map((label) => ({ label }));

describe('gợi ý không phân biệt dấu và hoa thường (NT-TEC-03-3)', () => {
  it('bỏ dấu tiếng Việt, đổi đ thành d và gộp khoảng trắng', () => {
    expect(fold('  Cúc  Họa Mi ')).toBe('cuc hoa mi');
    expect(fold('ĐỒNG TIỀN')).toBe('dong tien');
    expect(fold('Thược dược')).toBe('thuoc duoc');
  });
  it('gõ không dấu hoặc sai hoa thường vẫn tìm ra tên có dấu', () => {
    expect(matchOptions('cuc', names).map((n) => n.label)).toEqual(['Cúc họa mi']);
    expect(matchOptions('DONG', names).map((n) => n.label)).toEqual(['Đồng tiền']);
    expect(matchOptions('thuoc duoc', names).map((n) => n.label)).toEqual(['Thược dược']);
    expect(matchOptions('cát', names).map((n) => n.label)).toEqual(['Cát tường']);
  });
  it('khớp đầu tên hoặc đầu từ xếp trước khớp giữa chữ; chữ trống trả danh sách có giới hạn', () => {
    // "mi" khớp đầu từ ở "Cúc họa mi" và "Hoa mi trắng"; "Lay ơn" không chứa "mi".
    expect(matchOptions('mi', names).map((n) => n.label)).toEqual(['Cúc họa mi', 'Hoa mi trắng']);
    // "on" mở đầu từ "ơn" ở "Lay ơn" nên đứng trước; ba tên còn lại chỉ chứa "on" giữa từ, giữ thứ tự gốc.
    expect(matchOptions('on', names).map((n) => n.label)).toEqual([
      'Lay ơn',
      'Hoa hồng',
      'Đồng tiền',
      'Cát tường',
    ]);
    expect(matchOptions('', names, 3)).toHaveLength(3);
    expect(matchOptions('xyz', names)).toEqual([]);
  });
});
