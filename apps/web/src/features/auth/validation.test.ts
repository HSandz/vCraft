import { describe, expect, it } from 'vitest';
import { checkPasswordRules, maskEmail } from './validation';

describe('auth validation helpers', () => {
  it('maskEmail ẩn phần tên địa chỉ nhưng giữ ký tự đầu và tên miền', () => {
    expect(maskEmail('  Nguyen@Vbloom.Shop ')).toBe('n•••@vbloom.shop');
    expect(maskEmail('a@b.vn')).toBe('a•••@b.vn');
    expect(maskEmail('khong-hop-le')).toBe('khong-hop-le');
  });

  it('checkPasswordRules kiểm tra đủ 4 tiêu chí mật khẩu', () => {
    expect(checkPasswordRules('abc', 'abc')).toEqual({
      length: false,
      hasLetter: true,
      hasNumber: false,
      matches: true,
    });
    expect(checkPasswordRules('Matkhau123', 'Matkhau123')).toEqual({
      length: true,
      hasLetter: true,
      hasNumber: true,
      matches: true,
    });
    expect(checkPasswordRules('12345678', '12345679')).toEqual({
      length: true,
      hasLetter: false,
      hasNumber: true,
      matches: false,
    });
  });
});
