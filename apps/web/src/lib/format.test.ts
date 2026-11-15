import { describe, expect, it } from 'vitest';
import { normalizePhone, parseVnd, safeReturn } from './format';
import { validateAuth } from '../features/auth/validation';
describe('hỗ trợ nhập liệu và đường quay lại', () => {
  it('nhận tiền có hoặc không dấu phân cách, từ chối số lẻ và chuỗi hỏng', () => {
    expect(parseVnd('3.200')).toBe(3200);
    expect(parseVnd('3200')).toBe(3200);
    for (const invalid of ['3.20', '-20', '0', '3e3', '1.2.3', 'hoa'])
      expect(parseVnd(invalid)).toBeNull();
  });
  it('chuẩn hóa điện thoại Việt Nam và kiểm tra đầu số', () => {
    expect(normalizePhone('+84 912 345 678')).toBe('0912345678');
    expect(normalizePhone('84 912 345 678')).toBe('0912345678');
    const values = {
      email: 'test@example.test',
      password: 'MậtKhẩu123',
      fullName: 'Nguyễn Ánh',
      phone: '+84 912 345 678',
    };
    expect(validateAuth(values, 'buyer', [])).toEqual({});
    expect(validateAuth({ ...values, phone: '0123456789' }, 'buyer', [])).toHaveProperty('phone');
  });
  it('giữ URL nội bộ có query, chặn chuyển hướng ra ngoài', () => {
    expect(safeReturn('/yeu-cau-bao-gia/123?tab=chao-gia')).toBe(
      '/yeu-cau-bao-gia/123?tab=chao-gia',
    );
    for (const value of ['//example.com', 'https://example.com', '/\\example.com', null])
      expect(safeReturn(value)).toBe('/');
  });
  it('bắt đủ trường và minh chứng trước khi gửi hồ sơ', () => {
    const errors = validateAuth(
      { email: 'sai', password: '123', ownerName: 'A', phone: '', name: '', address: '' },
      'artisan',
      [],
    );
    expect(Object.keys(errors).sort()).toEqual([
      'address',
      'email',
      'images',
      'mainCategoryId',
      'name',
      'ownerName',
      'password',
      'phone',
    ]);
  });
});
