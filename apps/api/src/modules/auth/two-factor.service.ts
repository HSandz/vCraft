import QRCode from 'qrcode';
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { conflict, forbidden } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { Account } from './account.entity.js';
import { FINANCE_ROLES, hasRole } from './admin-roles.js';
import type { AuthUser } from './auth.types.js';
import { base32, open, safeEqual, seal, totp } from './factor-crypto.js';
import { Mailer } from './mailer.js';
import { verifyPassword } from './password.js';
import { MINUTE } from './rate-limit.js';

interface Factor {
  secret: string;
  enabledAt: Date | null;
  setupExpiresAt: Date;
  lastCounter: string;
}

@Injectable()
export class TwoFactorService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly mailer: Mailer,
  ) {}

  private key(): Buffer {
    const key = this.config.twoFactorKey && Buffer.from(this.config.twoFactorKey, 'base64');
    if (!key || key.length !== 32) {
      throw new HttpException(
        { code: 'TWO_FACTOR_UNAVAILABLE', message: 'Chưa cấu hình xác thực hai bước.' },
        503,
      );
    }
    return key;
  }

  private async factor(
    manager: EntityManager,
    accountId: string,
    lock = false,
  ): Promise<Factor | undefined> {
    const [row] = await manager.query<Factor[]>(
      `SELECT * FROM account_factors WHERE "accountId" = $1 ${lock ? 'FOR UPDATE' : ''}`,
      [accountId],
    );
    return row;
  }

  async status(user: AuthUser, manager = this.database.manager) {
    const factor = await this.factor(manager, user.id);
    const required = hasRole(user.role, FINANCE_ROLES);
    if (!factor?.enabledAt) return { enabled: false, required, verified: false };
    const [session] = await manager.query<{ factorVerifiedAt: Date | null }[]>(
      'SELECT "factorVerifiedAt" FROM sessions WHERE id = $1 AND "accountId" = $2',
      [user.sessionId, user.id],
    );
    const now = this.clock.now().getTime();
    const verified = session?.factorVerifiedAt;
    return {
      enabled: true,
      required,
      verified: Boolean(
        factor?.enabledAt &&
        verified &&
        verified.getTime() <= now &&
        verified.getTime() >= now - 10 * MINUTE,
      ),
    };
  }

  async requireStepUp(user: AuthUser, manager = this.database.manager, mandatory = false) {
    const status = await this.status(user, manager);
    if ((mandatory || status.enabled) && !status.verified) {
      throw forbidden(
        'Hãy xác thực hai bước trong mục Tài khoản để tiếp tục.',
        'TWO_FACTOR_REQUIRED',
      );
    }
  }

  async setup(user: AuthUser, password: string) {
    const key = this.key();
    const secret = randomBytes(20);
    await this.database.transaction(async (manager) => {
      const account = await manager.findOneOrFail(Account, {
        where: { id: user.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!(await verifyPassword(account.passwordHash, password)))
        throw forbidden('Mật khẩu hiện tại không đúng.');
      if ((await this.factor(manager, user.id, true))?.enabledAt)
        throw conflict('Xác thực hai bước đã bật.');
      await manager.query(
        `INSERT INTO account_factors ("accountId", secret, "setupExpiresAt")
          VALUES ($1, $2, $3)
          ON CONFLICT ("accountId") DO UPDATE SET secret = EXCLUDED.secret, "setupExpiresAt" = EXCLUDED."setupExpiresAt"`,
        [user.id, seal(key, secret, user.id), new Date(this.clock.now().getTime() + 10 * MINUTE)],
      );
    });
    const encoded = base32(secret);
    const params = new URLSearchParams({ secret: encoded, issuer: 'vBloom' });
    const uri = `otpauth://totp/${encodeURIComponent(`vBloom:${user.email}`)}?${params}`;
    return { secret: encoded, uri, qrImage: await QRCode.toDataURL(uri) };
  }

  async sendEmail(user: AuthUser) {
    if (!user.emailVerifiedAt || !this.mailer.enabled) {
      throw new HttpException(
        { code: 'EMAIL_OTP_UNAVAILABLE', message: 'Cần email đã xác minh và dịch vụ gửi thư.' },
        503,
      );
    }
    if (!(await this.factor(this.database.manager, user.id))?.enabledAt) throw forbidden();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.database.query(
      'UPDATE sessions SET "factorEmailHash" = $1, "factorEmailExpiresAt" = $2 WHERE id = $3 AND "accountId" = $4',
      [
        this.emailHash(user, code),
        new Date(this.clock.now().getTime() + 5 * MINUTE),
        user.sessionId,
        user.id,
      ],
    );
    const sent = await this.mailer.send({
      to: user.email,
      subject: 'Mã xác thực vBloom',
      text: `Mã xác thực vBloom của bạn là ${code}. Mã có hiệu lực trong 5 phút.`,
      html: `<p>Mã xác thực vBloom của bạn là <strong>${code}</strong>. Mã có hiệu lực trong 5 phút.</p>`,
    });
    if (!sent)
      throw new HttpException(
        { code: 'EMAIL_OTP_UNAVAILABLE', message: 'Chưa gửi được mã xác thực.' },
        503,
      );
  }

  private emailHash(user: AuthUser, code: string) {
    return createHmac('sha256', this.key()).update(`email:${user.sessionId}:${code}`).digest('hex');
  }

  async apply(
    user: AuthUser,
    code: string,
    method: 'totp' | 'email',
    action: 'enable' | 'verify' | 'disable',
  ) {
    if (action === 'disable' && hasRole(user.role, FINANCE_ROLES))
      throw forbidden('Vai trò tài chính bắt buộc bật xác thực hai bước.');
    await this.database.transaction(async (manager) => {
      const now = this.clock.now();
      const factor = await this.factor(manager, user.id, true);
      if (
        !factor ||
        (action === 'enable' ? factor.enabledAt || factor.setupExpiresAt <= now : !factor.enabledAt)
      ) {
        throw conflict('Trạng thái xác thực hai bước đã thay đổi hoặc mã thiết lập đã hết hạn.');
      }
      const badCode = () => forbidden('Mã xác thực sai, đã dùng hoặc hết hạn.', 'INVALID_OTP');
      if (method === 'totp') {
        const current = Math.floor(now.getTime() / 30_000);
        const secret = open(this.key(), factor.secret, user.id);
        const counter = [current, current - 1, current + 1].find(
          (step) => step > Number(factor.lastCounter) && safeEqual(totp(secret, step), code),
        );
        if (counter === undefined) throw badCode();
        await manager.query(
          'UPDATE account_factors SET "lastCounter" = $1 WHERE "accountId" = $2',
          [counter, user.id],
        );
      } else {
        if (action === 'enable') throw badCode();
        const [session] = await manager.query<
          { factorEmailHash: string | null; factorEmailExpiresAt: Date | null }[]
        >(
          'SELECT "factorEmailHash", "factorEmailExpiresAt" FROM sessions WHERE id = $1 AND "accountId" = $2 FOR UPDATE',
          [user.sessionId, user.id],
        );
        if (
          !session?.factorEmailHash ||
          !session.factorEmailExpiresAt ||
          session.factorEmailExpiresAt <= now ||
          !safeEqual(session.factorEmailHash, this.emailHash(user, code))
        )
          throw badCode();
      }
      if (action === 'disable') {
        await manager.query('DELETE FROM account_factors WHERE "accountId" = $1', [user.id]);
        await manager.query(
          'UPDATE sessions SET "factorVerifiedAt" = NULL, "factorEmailHash" = NULL, "factorEmailExpiresAt" = NULL WHERE "accountId" = $1',
          [user.id],
        );
        return;
      }
      if (action === 'enable')
        await manager.query('UPDATE account_factors SET "enabledAt" = $1 WHERE "accountId" = $2', [
          now,
          user.id,
        ]);
      await manager.query(
        'UPDATE sessions SET "factorVerifiedAt" = $1, "factorEmailHash" = NULL, "factorEmailExpiresAt" = NULL WHERE id = $2 AND "accountId" = $3',
        [now, user.sessionId, user.id],
      );
    });
    return this.status(user);
  }
}
