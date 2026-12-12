import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { invalid } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { Account } from './account.entity.js';
import { Mailer } from './mailer.js';
import { renderEmail } from './mail-templates.js';
import { hashToken, newSessionToken } from './password.js';
import { HOUR } from './rate-limit.js';

@Injectable()
export class EmailVerificationService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly mailer: Mailer,
  ) {}

  async issue(manager: EntityManager, accountId: string): Promise<string | null> {
    if (!this.mailer.enabled) return null;
    const token = newSessionToken();
    await manager.query(
      `INSERT INTO email_verification_tokens ("accountId", "tokenHash", "expiresAt")
       VALUES ($1, $2, $3) ON CONFLICT ("accountId") DO UPDATE
       SET "tokenHash" = EXCLUDED."tokenHash", "expiresAt" = EXCLUDED."expiresAt"`,
      [accountId, hashToken(token), new Date(this.clock.now().getTime() + 24 * HOUR)],
    );
    return token;
  }

  deliver(account: Account, token: string | null): void {
    if (!token) return;
    const url = new URL('/xac-minh-email', this.config.publicBaseUrl);
    // Fragment giữ mã ngoài URL gửi đến máy chủ và access log.
    url.hash = new URLSearchParams({ token }).toString();
    void this.mailer.send({
      to: account.email,
      subject: 'Xác minh email tài khoản vBloom',
      ...renderEmail({
        heading: 'Xác minh email',
        preheader: 'Liên kết dùng một lần trong 24 giờ.',
        paragraphs: [
          `Chào ${account.fullName},`,
          'Xác minh địa chỉ email của bạn để gửi yêu cầu báo giá trên vBloom. Liên kết có hiệu lực trong 24 giờ.',
        ],
        action: { label: 'Xác minh email', url: url.toString() },
        footnote: 'Bạn có thể bỏ qua thư này nếu không đăng ký tài khoản vBloom.',
      }),
    });
  }

  async resend(accountId: string): Promise<void> {
    if (!this.mailer.enabled) {
      throw new HttpException(
        {
          code: 'EMAIL_NOT_CONFIGURED',
          message: 'Máy chủ chưa cấu hình gửi email xác minh. Vui lòng liên hệ Ban quản lý.',
        },
        503,
      );
    }
    const result = await this.database.transaction(async (manager) => {
      const account = await manager.findOne(Account, {
        where: { id: accountId, role: 'member', status: 'active' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || account.emailVerifiedAt) return;
      return { account, token: await this.issue(manager, account.id) };
    });
    if (result) this.deliver(result.account, result.token);
  }

  async confirm(token: string): Promise<void> {
    const hash = hashToken(token);
    await this.database.transaction(async (manager) => {
      const [candidate] = await manager.query(
        'SELECT "accountId" FROM email_verification_tokens WHERE "tokenHash" = $1',
        [hash],
      );
      const reject = () => invalid({ token: ['Liên kết xác minh không hợp lệ hoặc đã hết hạn.'] });
      if (!candidate) throw reject();
      // Cả gửi lại và xác minh đều khóa tài khoản trước khi ghi mã.
      const account = await manager.findOne(Account, {
        where: { id: candidate.accountId, role: 'member', status: 'active' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || account.emailVerifiedAt) throw reject();
      const now = this.clock.now();
      const [[used]] = await manager.query(
        `DELETE FROM email_verification_tokens WHERE "accountId" = $1 AND "tokenHash" = $2
         AND "expiresAt" > $3 RETURNING "accountId"`,
        [account.id, hash, now],
      );
      if (!used) throw reject();
      await manager.update(Account, account.id, { emailVerifiedAt: now });
    });
  }
}
