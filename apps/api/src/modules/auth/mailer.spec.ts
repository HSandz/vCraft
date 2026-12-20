import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../config.js';
import { isTestAddress, Mailer, type MailTransport } from './mailer.js';

const smtp = (deliverTestDomains: boolean) =>
  ({
    smtp: {
      host: 'smtp.resend.com',
      port: 465,
      secure: true,
      from: 'vBloom <no-reply@vbloom.shop>',
      deliverTestDomains,
    },
  }) as unknown as AppConfig;
const message = (to: string) => ({ to, subject: 's', text: 't', html: '<p>t</p>' });

describe('isTestAddress', () => {
  it('nhận tên miền dành riêng cho thử nghiệm (RFC 2606/6761)', () => {
    for (const to of [
      'khachmua1@demo.vbloom.example',
      'a@test.example',
      'x@foo.test',
      'y@bar.invalid',
      'z@localhost',
      'w@example.com',
      'v@mail.example.org',
      'U@DEMO.VBLOOM.EXAMPLE',
    ])
      expect(isTestAddress(to)).toBe(true);
  });
  it('không chặn địa chỉ thật hoặc chỉ giống tên miền thử nghiệm', () => {
    for (const to of [
      'user@gmail.com',
      'a@vbloom.shop',
      'b@example.com.vn',
      'c@myexample.com',
      'd@testing.io',
    ])
      expect(isTestAddress(to)).toBe(false);
  });
});

describe('Mailer', () => {
  it('nhà cung cấp thật: bỏ qua địa chỉ thử nghiệm nhưng báo đã xử lý, vẫn gửi địa chỉ thật', async () => {
    const transport: MailTransport = { sendMail: vi.fn().mockResolvedValue({}) };
    const mailer = new Mailer(transport, smtp(false));
    await expect(mailer.send(message('khachmua1@demo.vbloom.example'))).resolves.toBe(true);
    expect(transport.sendMail).not.toHaveBeenCalled();
    await expect(mailer.send(message('nguoi.mua@gmail.com'))).resolves.toBe(true);
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
  });
  it('hộp bắt thư cục bộ hoặc bộ ghi thư của kiểm thử: gửi cả địa chỉ thử nghiệm', async () => {
    const local: MailTransport = { sendMail: vi.fn().mockResolvedValue({}) };
    await new Mailer(local, smtp(true)).send(message('a@test.example'));
    expect(local.sendMail).toHaveBeenCalledTimes(1);
    const injected: MailTransport = { sendMail: vi.fn().mockResolvedValue({}) };
    await new Mailer(injected, {} as AppConfig).send(message('a@test.example'));
    expect(injected.sendMail).toHaveBeenCalledTimes(1);
  });
});
