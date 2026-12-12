import { describe, expect, it } from 'vitest';
import {
  date,
  dateTime,
  isMoneyShape,
  moneyAmount,
  moneyText,
  normalizePhone,
  parseVnd,
  safeReturn,
} from './format';
import { validateAuth, validateFarmApply } from '../features/auth/validation';
describe('hỗ trợ nhập liệu và đường quay lại', () => {
  it('nhận tiền có hoặc không dấu phân cách, từ chối số lẻ và chuỗi hỏng', () => {
    expect(parseVnd('3.200')).toBe(3200);
    expect(parseVnd('3200')).toBe(3200);
    for (const invalid of ['3.20', '-20', '0', '3e3', '1.2.3', 'hoa'])
      expect(parseVnd(invalid)).toBeNull();
  });
  it('ô tiền hiểu "3.200" và "3200" cùng là 3.200 đồng, không thành 3,2', () => {
    for (const typed of ['3.200', '3200', ' 3 200 ', '3,200']) {
      expect(moneyText(typed)).toBe('3.200');
      expect(moneyAmount(typed)).toBe(3200);
    }
    expect(moneyText('1200000')).toBe('1.200.000');
    expect(moneyAmount('1.200.000')).toBe(1_200_000);
    for (const empty of ['', '0', 'hoa']) expect(moneyAmount(empty)).toBeNull();
  });
  it('ô tiền không đổi lặng lẽ số có nhóm dấu chấm sai thành số khác', () => {
    // "3.20" từng bị xóa dấu chấm thành 320 đồng; nay là lỗi để người nhập tự sửa.
    for (const wrong of [
      '3.20',
      '3,5',
      '3.2',
      '1.2.3',
      '12.34',
      '1.2000',
      '.200',
      '3.',
      '3..200',
      '1.200.00',
    ])
      expect(moneyAmount(wrong)).toBeNull();
    for (const right of ['3.200', '3200', '1.200.000', '12.345', '999.999', '1,200,000'])
      expect(moneyAmount(right)).not.toBeNull();
    expect(moneyAmount('3.200')).toBe(3200);
    expect(moneyAmount('1.200.000')).toBe(1_200_000);
    expect(isMoneyShape('3.20')).toBe(false);
    expect(isMoneyShape('0')).toBe(true);
  });
  it('một định dạng ngày dd/mm/yyyy, giờ HH:mm khi cần, theo giờ Việt Nam', () => {
    expect(date('2026-11-30')).toBe('30/11/2026');
    expect(date('2026-03-05T10:00:00.000Z')).toBe('05/03/2026');
    // 16:59 UTC ngày 23/11 là 23:59 giờ Việt Nam cùng ngày.
    expect(dateTime('2026-11-23T16:59:00.000Z')).toBe('23:59 23/11/2026');
    // 20:00 UTC là 03:00 ngày hôm sau theo giờ Việt Nam.
    expect(dateTime('2026-11-23T20:00:00.000Z')).toBe('03:00 24/11/2026');
    expect(date(null)).toBe('Chưa cập nhật');
    expect(dateTime(undefined, 'Chưa đặt')).toBe('Chưa đặt');
  });
  it('chuẩn hóa điện thoại Việt Nam và kiểm tra đầu số', () => {
    expect(normalizePhone('+84 912 345 678')).toBe('0912345678');
    expect(normalizePhone('84 912 345 678')).toBe('0912345678');
    expect(normalizePhone('0912 345 678')).toBe('0912345678');
  });
  it('đăng ký chỉ cần email, mật khẩu, họ tên và đồng ý chính sách', () => {
    const values = {
      email: 'test@example.test',
      password: 'MậtKhẩu123',
      fullName: 'Nguyễn Ánh',
      privacyConsent: 'true',
    };
    expect(validateAuth(values, 'register')).toEqual({});
    expect(validateAuth({ ...values, privacyConsent: '' }, 'register')).toHaveProperty(
      'privacyConsent',
    );
  });
  it('giữ URL nội bộ có query, chặn chuyển hướng ra ngoài', () => {
    expect(safeReturn('/yeu-cau-bao-gia/123?tab=chao-gia')).toBe(
      '/yeu-cau-bao-gia/123?tab=chao-gia',
    );
    for (const value of ['//example.com', 'https://example.com', '/\\example.com', null])
      expect(safeReturn(value)).toBe('/');
  });
  it('bắt đủ trường và minh chứng trước khi gửi hồ sơ nhà vườn', () => {
    const errors = validateFarmApply(
      { ownerName: 'A', phone: '0123456789', name: '', address: '' },
      [],
    );
    expect(Object.keys(errors).sort()).toEqual([
      'address',
      'images',
      'mainCategoryId',
      'name',
      'ownerName',
      'phone',
    ]);
  });
});
