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

  /** Gửi một thư; lỗi chỉ được ghi log (không có địa chỉ người nhận) để không lộ email nào tồn tại. */
  async send(message: Omit<MailMessage, 'from'>): Promise<boolean> {
    if (!this.transport) return false;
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
