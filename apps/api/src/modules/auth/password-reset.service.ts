import { randomBytes } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { LessThan } from 'typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { Account } from './account.entity.js';
import { AuthService } from './auth.service.js';
import { Mailer } from './mailer.js';
import { PasswordResetToken, RateLimitBucket } from './password-reset.entity.js';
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
const tooMany = () =>
  new HttpException(
    {
      code: 'TOO_MANY_REQUESTS',
      message: 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.',
    },
    429,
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
  ) {}

  status(): { emailEnabled: boolean } {
    return { emailEnabled: this.mailer.enabled };
  }

  /**
   * Tăng bộ đếm một khóa dưới khóa dòng (hai yêu cầu đồng thời không cùng lọt qua giới hạn). Ném 429 khi đã đủ;
   * vì chạy trong giao dịch của yêu cầu nên lần bị từ chối không ghi gì, và kẻ gửi hàng loạt không kéo dài được
   * thời gian chặn của người khác quá một cửa sổ.
   */
  private async hit(manager: EntityManager, key: string, limit: number, now: Date): Promise<void> {
    const repo = manager.getRepository(RateLimitBucket);
    let bucket = await repo.findOne({ where: { key }, lock: { mode: 'pessimistic_write' } });
    if (!bucket) {
      await repo
        .createQueryBuilder()
        .insert()
        .values({ key, windowStart: now, count: 0 })
        .orIgnore()
        .execute();
      bucket = await repo.findOneOrFail({ where: { key }, lock: { mode: 'pessimistic_write' } });
    }
    if (now.getTime() - bucket.windowStart.getTime() >= RESET_LIMITS.windowMs) {
      bucket.windowStart = now;
      bucket.count = 0;
    }
    if (bucket.count >= limit) throw tooMany();
    bucket.count += 1;
    await repo.save(bucket);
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
    let mail: { to: string; fullName: string; token: string } | null = null;
    await this.dataSource.transaction(async (manager) => {
      await this.hit(manager, hashToken(`email:${email}`), RESET_LIMITS.emailPerHour, now);
      await this.hit(manager, hashToken(`ip:${ip}`), RESET_LIMITS.ipPerHour, now);
      const account = await manager.getRepository(Account).findOneBy({ email });
      if (!account || account.status === 'suspended' || account.role === 'admin') return;
      const tokens = manager.getRepository(PasswordResetToken);
      // Yêu cầu mới thay mã cũ: xóa mọi mã còn lại của tài khoản trước khi cấp mã mới.
      await tokens.delete({ accountId: account.id });
      await tokens.delete({ expiresAt: LessThan(new Date(now.getTime() - 24 * 3600_000)) });
      const token = randomBytes(32).toString('base64url');
      await tokens.insert({
        accountId: account.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
      });
      mail = { to: account.email, fullName: account.fullName, token };
    });
    if (mail) this.deliver(mail);
  }

  /** Gửi thư sau khi giao dịch đã ghi mã, không chờ kết quả: phản hồi không phụ thuộc việc có thư hay không. */
  private deliver(mail: { to: string; fullName: string; token: string }): void {
    const link = `${this.config.publicBaseUrl}/dat-lai-mat-khau?token=${mail.token}`;
    const text = [
      `Xin chào ${mail.fullName},`,
      '',
      'Bạn (hoặc ai đó) đã yêu cầu đặt lại mật khẩu tài khoản vBloom. Mở liên kết dưới đây để chọn mật khẩu mới.',
      'Liên kết dùng được một lần và hết hạn sau 30 phút.',
      '',
      link,
      '',
      'Nếu bạn không yêu cầu, hãy bỏ qua thư này: mật khẩu của bạn không thay đổi.',
      'Ban quản lý làng hoa Tây Tựu',
    ].join('\n');
    const escaped = (value: string) =>
      value.replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
      );
    const html =
      `<p>Xin chào ${escaped(mail.fullName)},</p>` +
      '<p>Bạn (hoặc ai đó) đã yêu cầu đặt lại mật khẩu tài khoản vBloom. Mở liên kết dưới đây để chọn mật khẩu mới. Liên kết dùng được một lần và hết hạn sau 30 phút.</p>' +
      `<p><a href="${escaped(link)}">Đặt lại mật khẩu</a></p>` +
      '<p>Nếu bạn không yêu cầu, hãy bỏ qua thư này: mật khẩu của bạn không thay đổi.</p>' +
      '<p>Ban quản lý làng hoa Tây Tựu</p>';
    void this.mailer.send({ to: mail.to, subject: 'Đặt lại mật khẩu vBloom', text, html });
  }

  /**
   * Đổi mật khẩu bằng mã. Khóa dòng mã nên hai lần dùng đồng thời chỉ một thành công; mã hết hạn, đã dùng, đã bị
   * thay, hoặc của tài khoản đã bị tạm khóa đều trả cùng một lỗi. Thành công đóng mọi phiên của tài khoản (QT-TK-04).
   */
  async confirm(token: string, newPassword: string): Promise<void> {
    const passwordHash = await hashPassword(newPassword);
    const now = this.clock.now();
    await this.dataSource.transaction(async (manager) => {
      const tokens = manager.getRepository(PasswordResetToken);
      const row = await tokens.findOne({
        where: { tokenHash: hashToken(token) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row || row.usedAt !== null || row.expiresAt.getTime() <= now.getTime()) {
        throw invalidToken();
      }
      const accounts = manager.getRepository(Account);
      const account = await accounts.findOne({
        where: { id: row.accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || account.status === 'suspended' || account.role === 'admin') {
        throw invalidToken();
      }
      account.passwordHash = passwordHash;
      // Đặt lại bằng email chứng minh quyền với hộp thư: gỡ luôn khóa đăng nhập sai nhiều lần.
      account.failedLogins = 0;
      account.failedWindowStart = null;
      account.lockedUntil = null;
      await accounts.save(account);
      await this.auth.revokeSessions(manager, account.id);
      row.usedAt = now;
      await tokens.save(row);
    });
  }
}
