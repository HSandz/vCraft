import { BQL_ROLES, hasRole } from './admin-roles.js';
import { randomBytes } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { Account } from './account.entity.js';
import { AuthService } from './auth.service.js';
import { Mailer } from './mailer.js';
import { formatVietnamClock, renderEmail } from './mail-templates.js';
import { PasswordResetToken } from './password-reset.entity.js';
import { RateLimiter } from './rate-limit.js';
import { hashPassword, hashToken } from './password.js';

/** Mã đặt lại sống 30 phút và dùng một lần (QT-TK-08). */
export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
/** Giới hạn yêu cầu đặt lại: theo email 3 lần mỗi giờ, theo IP 20 lần mỗi giờ. */
export const RESET_LIMITS = { emailPerHour: 3, ipPerHour: 20, windowMs: 60 * 60 * 1000 } as const;

const invalidToken = () =>
  new HttpException(
    {
      code: 'RESET_TOKEN_INVALID',
      message: 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.',
    },
    400,
  );
/**
 * Quên mật khẩu qua email (QT-TK-08, Tùy chọn; B5 vòng 9). Đây là thư an ninh của tài khoản, không phải thông
 * báo nên không trái QĐ-19.
 *
 * Bảo mật: phản hồi giống nhau dù email có tồn tại hay không; tài khoản tạm khóa và BQL không nhận thư; mã là
 * 32 byte ngẫu nhiên, chỉ lưu SHA-256, sống 30 phút, dùng một lần, yêu cầu mới thay mã cũ; giới hạn theo email
 * và theo IP lưu trong CSDL; đặt lại thành công đóng mọi phiên và theo luật mật khẩu của QĐ-14; liên kết lấy
 * từ `PUBLIC_BASE_URL`, không bao giờ từ header Host của yêu cầu.
 */
@Injectable()
export class PasswordResetService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly mailer: Mailer,
    private readonly auth: AuthService,
    private readonly rateLimiter: RateLimiter,
  ) {}

  status(): { emailEnabled: boolean } {
    return { emailEnabled: this.mailer.enabled };
  }

  /**
   * Nhận yêu cầu đặt lại. Không bao giờ cho biết email có tồn tại: mọi trường hợp (có, không, tạm khóa, BQL)
   * trả cùng kết quả; chỉ giới hạn tần suất, tính theo chuỗi email dù có tài khoản hay không, mới trả 429.
   */
  async request(rawEmail: string, ip: string): Promise<void> {
    if (!this.mailer.enabled) {
      throw new HttpException(
        {
          code: 'EMAIL_NOT_CONFIGURED',
          message: 'Máy chủ chưa cấu hình gửi email. Hãy nhờ Ban quản lý cấp mật khẩu tạm.',
        },
        503,
      );
    }
    const email = rawEmail.trim().toLowerCase();
    const now = this.clock.now();
    let mail: { to: string; fullName: string; token: string; expiresAt: Date } | null = null;
    await this.dataSource.transaction(async (manager) => {
      await this.rateLimiter.hit(
        manager,
        `ip:${ip}`,
        RESET_LIMITS.ipPerHour,
        RESET_LIMITS.windowMs,
        now,
      );
      await this.rateLimiter.hit(
        manager,
        `email:${email}`,
        RESET_LIMITS.emailPerHour,
        RESET_LIMITS.windowMs,
        now,
      );
      const account = await manager.getRepository(Account).findOneBy({ email });
      if (!account || account.status === 'suspended' || hasRole(account.role, BQL_ROLES)) return;
      const tokens = manager.getRepository(PasswordResetToken);
      // Yêu cầu mới thay mã cũ: xóa mọi mã còn lại của tài khoản trước khi cấp mã mới.
      await tokens.delete({ accountId: account.id });
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);
      await tokens.insert({
        accountId: account.id,
        tokenHash: hashToken(token),
        expiresAt,
      });
      mail = { to: account.email, fullName: account.fullName, token, expiresAt };
    });
    if (mail) this.deliver(mail);
  }

  /** Gửi thư sau khi giao dịch đã ghi mã, không chờ kết quả: phản hồi không phụ thuộc việc có thư hay không. */
  private deliver(mail: { to: string; fullName: string; token: string; expiresAt: Date }): void {
    const link = `${this.config.publicBaseUrl}/dat-lai-mat-khau?token=${mail.token}`;
    const expiresLabel = formatVietnamClock(mail.expiresAt);
    const { html, text } = renderEmail({
      preheader: `Liên kết đặt lại mật khẩu có hiệu lực trong 30 phút (hết hạn lúc ${expiresLabel}).`,
      heading: 'Đặt lại mật khẩu vBloom',
      paragraphs: [
        `Xin chào ${mail.fullName},`,
        `Bạn (hoặc ai đó) đã yêu cầu đặt lại mật khẩu tài khoản vBloom. Liên kết dùng được một lần trong 30 phút, hết hạn lúc ${expiresLabel}.`,
        'Nếu bạn không gửi yêu cầu này, hãy bỏ qua thư này: mật khẩu hiện tại không thay đổi.',
      ],
      action: { label: 'Đặt lại mật khẩu', url: link },
      footnote: 'Bạn nhận thư này vì có yêu cầu đặt lại mật khẩu cho tài khoản vBloom.',
    });
    void this.mailer.send({ to: mail.to, subject: 'Đặt lại mật khẩu vBloom', text, html });
  }

  /**
   * Đổi mật khẩu bằng mã. Khóa dòng mã nên hai lần dùng đồng thời chỉ một thành công; mã hết hạn, đã dùng, đã bị
   * thay, hoặc của tài khoản đã bị tạm khóa đều trả cùng một lỗi. Thành công đóng mọi phiên của tài khoản (QT-TK-04).
   */
  async confirm(token: string, newPassword: string, ip: string): Promise<void> {
    const now = this.clock.now();
    const tokenHash = hashToken(token);
    // Kiểm mã trước khi băm: argon2 tốn CPU, mã sai không được trả giá đó. Chưa khóa dòng nào ở bước này.
    await this.usableToken(this.dataSource.manager, tokenHash, now);
    const passwordHash = await hashPassword(newPassword);
    await this.dataSource.transaction(async (manager) => {
      // Khóa rồi kiểm lại: giữa lúc băm, mã có thể đã được dùng hoặc bị thay.
      const { row, account } = await this.usableToken(manager, tokenHash, now, true);
      account.passwordHash = passwordHash;
      // Đặt lại bằng email chứng minh quyền với hộp thư: gỡ luôn bộ đếm đăng nhập sai (cột cũ ở đây, bộ đếm mới ở clearLoginFailures).
      account.failedLogins = 0;
      account.failedWindowStart = null;
      account.lockedUntil = null;
      await manager.getRepository(Account).save(account);
      await this.auth.revokeSessions(manager, account.id);
      await this.auth.clearLoginFailures(manager, account.email, ip);
      row.usedAt = now;
      await manager.getRepository(PasswordResetToken).save(row);
    });
  }

  private async usableToken(manager: EntityManager, tokenHash: string, now: Date, locked = false) {
    const lock = locked ? { lock: { mode: 'pessimistic_write' as const } } : {};
    const row = await manager
      .getRepository(PasswordResetToken)
      .findOne({ where: { tokenHash }, ...lock });
    if (!row || row.usedAt !== null || row.expiresAt.getTime() <= now.getTime()) {
      throw invalidToken();
    }
    const account = await manager
      .getRepository(Account)
      .findOne({ where: { id: row.accountId }, ...lock });
    if (!account || account.status === 'suspended' || hasRole(account.role, BQL_ROLES)) {
      throw invalidToken();
    }
    return { row, account };
  }
}
