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
import { AccountFactor } from './auth-extras.entities.js';
import { Session } from './session.entity.js';
import { FINANCE_ROLES, hasRole } from './admin-roles.js';
import type { AuthUser } from './auth.types.js';
import { base32, open, safeEqual, seal, totp } from './factor-crypto.js';
import { Mailer } from './mailer.js';
import { verifyPassword } from './password.js';
import { MINUTE } from './rate-limit.js';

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
  ): Promise<AccountFactor | undefined> {
    const row = await manager.findOne(AccountFactor, {
      where: { accountId },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    return row ?? undefined;
  }

  async status(user: AuthUser, manager = this.database.manager) {
    const factor = await this.factor(manager, user.id);
    const required = hasRole(user.role, FINANCE_ROLES);
    if (!factor?.enabledAt) return { enabled: false, required, verified: false };
    const session = await manager.findOne(Session, {
      where: { id: user.sessionId, accountId: user.id },
      select: { id: true, factorVerifiedAt: true },
    });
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
      await manager.upsert(
        AccountFactor,
        {
          accountId: user.id,
          secret: seal(key, secret, user.id),
          setupExpiresAt: new Date(this.clock.now().getTime() + 10 * MINUTE),
        },
        ['accountId'],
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
    await this.database.getRepository(Session).update(
      { id: user.sessionId, accountId: user.id },
      {
        factorEmailHash: this.emailHash(user, code),
        factorEmailExpiresAt: new Date(this.clock.now().getTime() + 5 * MINUTE),
      },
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
        await manager.update(
          AccountFactor,
          { accountId: user.id },
          { lastCounter: String(counter) },
        );
      } else {
        if (action === 'enable') throw badCode();
        const session = await manager.findOne(Session, {
          where: { id: user.sessionId, accountId: user.id },
          select: { id: true, factorEmailHash: true, factorEmailExpiresAt: true },
          lock: { mode: 'pessimistic_write' },
        });
        if (
          !session?.factorEmailHash ||
          !session.factorEmailExpiresAt ||
          session.factorEmailExpiresAt <= now ||
          !safeEqual(session.factorEmailHash, this.emailHash(user, code))
        )
          throw badCode();
      }
      if (action === 'disable') {
        await manager.delete(AccountFactor, { accountId: user.id });
        await manager.update(
          Session,
          { accountId: user.id },
          { factorVerifiedAt: null, factorEmailHash: null, factorEmailExpiresAt: null },
        );
        return;
      }
      if (action === 'enable')
        await manager.update(AccountFactor, { accountId: user.id }, { enabledAt: now });
      await manager.update(
        Session,
        { id: user.sessionId, accountId: user.id },
        { factorVerifiedAt: now, factorEmailHash: null, factorEmailExpiresAt: null },
      );
    });
    return this.status(user);
  }
}
