import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, MAIL_TRANSPORT } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';

export interface MailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

const TEST_TLDS = new Set(['example', 'test', 'invalid', 'localhost']);
const TEST_DOMAINS = ['example.com', 'example.net', 'example.org'];

/**
 * Địa chỉ thuộc tên miền dành riêng cho tài liệu/kiểm thử (RFC 2606, RFC 6761): không có hộp thư thật nào
 * nhận được, nên gửi qua nhà cung cấp thật chỉ sinh thư trả về (bounce) và tốn hạn mức.
 */
export function isTestAddress(address: string): boolean {
  const domain = address.trim().toLowerCase().split('@').pop()?.replace(/\.$/, '') ?? '';
  if (!domain) return false;
  const tld = domain.split('.').pop() ?? '';
  return TEST_TLDS.has(tld) || TEST_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/** Phần của nodemailer mà ứng dụng dùng; kiểm thử thay bằng bộ ghi thư trong bộ nhớ. */
export interface MailTransport {
  sendMail(message: MailMessage): Promise<unknown>;
}

/**
 * Gửi thư giao dịch của tài khoản (hiện chỉ thư đặt lại mật khẩu, QT-TK-08). Đây không phải thông báo: QĐ-19
 * (không gửi email thông báo) giữ nguyên. Khi chưa cấu hình SMTP `enabled` là false và không gửi gì.
 */
@Injectable()
export class Mailer {
  private readonly logger = new Logger(Mailer.name);

  constructor(
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get enabled(): boolean {
    return this.transport !== null;
  }

  /**
   * Gửi một thư; lỗi chỉ được ghi log (không có địa chỉ người nhận) để không lộ email nào tồn tại.
   * Thư tới tên miền thử nghiệm (tài khoản demo `@demo.vbloom.example`…) bị bỏ qua khi SMTP là nhà cung
   * cấp thật và được coi như đã xử lý, để hàng đợi thông báo không thử lại.
   */
  async send(message: Omit<MailMessage, 'from'>): Promise<boolean> {
    if (!this.transport) return false;
    // Không có cấu hình SMTP mà vẫn có transport nghĩa là kiểm thử đưa bộ ghi thư giả: gửi mọi địa chỉ.
    if (!(this.config.smtp?.deliverTestDomains ?? true) && isTestAddress(message.to)) {
      this.logger.debug('Bỏ qua thư tới tên miền thử nghiệm (không gửi qua nhà cung cấp thật).');
      return true;
    }
    try {
      await this.transport.sendMail({
        from: this.config.smtp?.from ?? 'vBloom <no-reply@localhost>',
        ...message,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Không gửi được thư: ${error instanceof Error ? error.message.slice(0, 120) : 'lỗi không rõ'}`,
      );
      return false;
    }
  }
}
