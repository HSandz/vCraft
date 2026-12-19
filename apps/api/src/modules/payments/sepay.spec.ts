import { describe, expect, it } from 'vitest';
import {
  extractSepayCode,
  generateSepayCode,
  parseSepayPayload,
  sepayAuthorized,
  sepayQrUrl,
} from './sepay.js';

const KEY = 'k'.repeat(32);

describe('Xác thực webhook SePay', () => {
  it('chỉ nhận đúng "Authorization: Apikey <khóa>"', () => {
    expect(sepayAuthorized(`Apikey ${KEY}`, KEY)).toBe(true);
    expect(sepayAuthorized(`apikey ${KEY}`, KEY)).toBe(true);
    expect(sepayAuthorized(undefined, KEY)).toBe(false);
    expect(sepayAuthorized('', KEY)).toBe(false);
    expect(sepayAuthorized(KEY, KEY)).toBe(false);
    expect(sepayAuthorized(`Bearer ${KEY}`, KEY)).toBe(false);
    expect(sepayAuthorized(`Apikey ${KEY}x`, KEY)).toBe(false);
    expect(sepayAuthorized(`Apikey ${'k'.repeat(5)}`, KEY)).toBe(false);
    expect(sepayAuthorized('Apikey ', KEY)).toBe(false);
    expect(sepayAuthorized('Apikey anything', '')).toBe(false);
  });
});

describe('Mã thanh toán SePay', () => {
  it('sinh tiền tố + 10 ký tự chữ-số in hoa, không dấu gạch', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = generateSepayCode('VBL');
      expect(code).toMatch(/^VBL[A-Z0-9]{10}$/);
      seen.add(code);
    }
    expect(seen.size).toBe(200);
  });

  it('bỏ byte lệch bảng chữ khi lấy ngẫu nhiên', () => {
    const bytes = Buffer.from([255, 254, 252, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(generateSepayCode('VBL', () => bytes)).toBe('VBLABCDEFGHIJ');
  });

  it('trích mã từ trường code, từ nội dung và từ nội dung đã bị ngân hàng đổi dạng', () => {
    expect(extractSepayCode('VBL', 'VBLAB12CD34EF', '')).toBe('VBLAB12CD34EF');
    expect(extractSepayCode('VBL', '', 'MBVCB.123.vblab12cd34ef.CT tu A')).toBe('VBLAB12CD34EF');
    expect(extractSepayCode('VBL', '', 'NGUYEN VAN A chuyen VBL AB12 CD34EF')).toBe(
      'VBLAB12CD34EF',
    );
    expect(extractSepayCode('VBL', 'VBLAB12CD34EFTHANHTOAN', '')).toBe('VBLAB12CD34EF');
    expect(extractSepayCode('VBL', 'DH123456', 'DH123456 thanh toan')).toBeNull();
    expect(extractSepayCode('VBL', 'VBLSHORT', 'VBLSHORT')).toBeNull();
  });
});

describe('Đọc payload SePay', () => {
  const base = {
    id: 92704,
    gateway: 'VPBank',
    transactionDate: '2025-01-15 09:30:00',
    accountNumber: '0123456789',
    subAccount: null,
    code: 'VBLAB12CD34EF',
    content: 'VBLAB12CD34EF',
    transferType: 'in',
    description: 'x',
    transferAmount: 1200000,
    referenceCode: 'FT1',
    accumulated: 50000000,
  };

  it('chuẩn hóa giao dịch và bỏ qua các trường thừa', () => {
    expect(parseSepayPayload(base)).toEqual({
      id: '92704',
      transferType: 'in',
      amountVnd: '1200000',
      code: 'VBLAB12CD34EF',
      content: 'VBLAB12CD34EF',
      accountNumber: '0123456789',
    });
    expect(
      parseSepayPayload({ ...base, id: '5', transferAmount: '1200000.00', code: null }),
    ).toMatchObject({ id: '5', amountVnd: '1200000', code: '' });
  });

  it('từ chối thiếu id, số tiền lẻ/âm/không phải số và kiểu sai', () => {
    expect(parseSepayPayload(null)).toBeNull();
    expect(parseSepayPayload([])).toBeNull();
    expect(parseSepayPayload({ ...base, id: undefined })).toBeNull();
    expect(parseSepayPayload({ ...base, id: 0 })).toBeNull();
    expect(parseSepayPayload({ ...base, transferAmount: 10.5 })).toBeNull();
    expect(parseSepayPayload({ ...base, transferAmount: -5 })).toBeNull();
    expect(parseSepayPayload({ ...base, transferAmount: 0 })).toBeNull();
    expect(parseSepayPayload({ ...base, transferAmount: '1e6' })).toBeNull();
    expect(parseSepayPayload({ ...base, content: { a: 1 } })).toBeNull();
    expect(parseSepayPayload({ ...base, transferType: 5 })).toBeNull();
  });
});

describe('QR SePay', () => {
  it('ghép đúng tham số acc, bank, amount, des', () => {
    const url = new URL(
      sepayQrUrl({ bankCode: 'VPBank', accountNumber: '0123456789' }, '150000', 'VBLAB12CD34EF'),
    );
    expect(url.origin + url.pathname).toBe('https://qr.sepay.vn/img');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      acc: '0123456789',
      bank: 'VPBank',
      amount: '150000',
      des: 'VBLAB12CD34EF',
    });
  });
});
