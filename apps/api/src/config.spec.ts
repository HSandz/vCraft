import { describe, expect, it } from 'vitest';
import { loadConfig, loadSepay } from './config.js';

describe('Cấu hình môi trường', () => {
  it('từ chối thiếu CSDL, sai driver và port ngoài phạm vi', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
    expect(() => loadConfig({ DATABASE_URL: 'https://example.test/db' })).toThrow('PostgreSQL');
    expect(() => loadConfig({ DATABASE_URL: 'postgres://localhost/db', PORT: '65536' })).toThrow(
      'PORT',
    );
  });

  it('SMTP thật không gửi tên miền thử nghiệm; hộp bắt thư cục bộ thì có; ghi đè được bằng biến', () => {
    const base = { DATABASE_URL: 'postgres://localhost/db', SMTP_FROM: 'vBloom <a@vbloom.shop>' };
    const smtp = (env: Record<string, string>) => loadConfig({ ...base, ...env }).smtp;
    expect(smtp({ SMTP_HOST: 'smtp.resend.com' })?.deliverTestDomains).toBe(false);
    expect(smtp({ SMTP_HOST: '127.0.0.1', SMTP_PORT: '1025' })?.deliverTestDomains).toBe(true);
    expect(smtp({ SMTP_HOST: 'mailpit' })?.deliverTestDomains).toBe(true);
    expect(
      smtp({ SMTP_HOST: 'smtp.resend.com', SMTP_DELIVER_TEST_DOMAINS: 'true' })?.deliverTestDomains,
    ).toBe(true);
    expect(
      smtp({ SMTP_HOST: '127.0.0.1', SMTP_DELIVER_TEST_DOMAINS: 'false' })?.deliverTestDomains,
    ).toBe(false);
  });

  describe('SePay', () => {
    const full = {
      SEPAY_WEBHOOK_API_KEY: 'a'.repeat(32),
      SEPAY_BANK_CODE: 'VPBank',
      SEPAY_ACCOUNT_NUMBER: '0123456789',
      SEPAY_ACCOUNT_NAME: 'NGUYEN VAN A',
    };

    it('tắt khi không khai báo, bật khi đủ và mặc định tiền tố VBL', () => {
      expect(loadSepay({})).toBeUndefined();
      expect(loadSepay(full)).toEqual({
        apiKey: full.SEPAY_WEBHOOK_API_KEY,
        bankCode: 'VPBank',
        accountNumber: '0123456789',
        accountName: 'NGUYEN VAN A',
        paymentPrefix: 'VBL',
      });
      expect(loadSepay({ ...full, SEPAY_PAYMENT_PREFIX: 'dh' })?.paymentPrefix).toBe('DH');
    });

    it('từ chối cấu hình thiếu hoặc sai', () => {
      expect(() => loadSepay({ ...full, SEPAY_ACCOUNT_NAME: '' })).toThrow('SEPAY_ACCOUNT_NAME');
      expect(() => loadSepay({ ...full, SEPAY_WEBHOOK_API_KEY: 'ngan' })).toThrow('16 ký tự');
      expect(() => loadSepay({ ...full, SEPAY_BANK_CODE: 'VP Bank!' })).toThrow('SEPAY_BANK_CODE');
      expect(() => loadSepay({ ...full, SEPAY_ACCOUNT_NUMBER: '12ab' })).toThrow('chữ số');
      expect(() => loadSepay({ ...full, SEPAY_PAYMENT_PREFIX: 'V1' })).toThrow('chữ cái');
      expect(() => loadSepay({ ...full, SEPAY_PAYMENT_PREFIX: 'ABCDEF' })).toThrow('chữ cái');
    });
  });
});
