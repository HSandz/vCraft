import { TwoFactorService } from './two-factor.service.js';
import { BQL_ROLES, hasRole } from './admin-roles.js';
import { EmailVerificationService } from './email-verification.service.js';
import { HttpException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not } from 'typeorm';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmStaff } from '../artisans/farm-staff.entity.js';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { conflict, forbidden, invalid, notFound, unauthorized } from '../../common/http.js';
import { HistoryService } from '../../common/history.js';
import { Account } from './account.entity.js';
import type { AccountStatus, Role } from './account.entity.js';
import { Session } from './session.entity.js';
import { AccountEvents } from './account-events.js';
import type { AuthUser } from './auth.types.js';
import { hashPassword, hashToken, newSessionToken, verifyPassword } from './password.js';
import type { RegisterBuyerDto } from './auth.dto.js';

const MAX_FAILED = 5;
const WINDOW_MS = 15 * 60 * 1000;

export interface PublicUser {
  id: string;
  email: string;
  emailVerifiedAt: Date | null;
  role: Role;
  status: AccountStatus;
  fullName: string;
  phone: string;
  organization: string | null;
  statusReason: string | null;
}

export function toPublicUser(account: Account | AuthUser): PublicUser {
  return {
    id: account.id,
    email: account.email,
    emailVerifiedAt: account.emailVerifiedAt,
    role: account.role,
    status: account.status,
    fullName: account.fullName,
    phone: account.phone,
    organization: account.organization,
    statusReason: account.statusReason,
  };
}

/**
 * Dùng chung một mật khẩu băm giả khi email không tồn tại để thời gian phản hồi không tiết lộ
 * email có đăng ký hay không (QT-TK-03).
 */
let dummyHash: Promise<string> | null = null;

@Injectable()
export class AuthService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    private readonly clock: Clock,
    private readonly events: AccountEvents,
    private readonly history: HistoryService,
    private readonly verification: EmailVerificationService,
    private readonly factor: TwoFactorService,
  ) {}

  async provision(
    user: AuthUser,
    dto: RegisterBuyerDto & {
      role: 'moderator' | 'coordinator' | 'finance_admin' | 'super_admin' | 'shipper';
    },
  ) {
    if (
      user.role !== 'admin' &&
      user.role !== 'super_admin' &&
      !(user.role === 'coordinator' && dto.role === 'shipper')
    )
      throw forbidden();
    return this.dataSource.transaction(async (manager) => {
      if (user.role !== 'coordinator') await this.factor.requireStepUp(user, manager, true);
      const created = await this.createAccount(manager, { ...dto, status: 'active' });
      await this.history.record(manager, {
        entityType: 'account',
        entityId: created.id,
        from: null,
        to: 'active',
        actorId: user.id,
        actorRole: user.role,
        metadata: { role: created.role },
      });
      return toPublicUser(created);
    });
  }

  /** Tạo tài khoản trong giao dịch của người gọi (dùng cả cho đăng ký nhà vườn). */
  async createAccount(
    manager: EntityManager,
    data: {
      email: string;
      password: string;
      role: Role;
      status: AccountStatus;
      fullName: string;
      phone: string;
      organization?: string | null;
      unverified?: boolean;
      privacyConsent?: boolean;
    },
  ): Promise<Account> {
    if (data.privacyConsent === false) {
      throw invalid({
        privacyConsent: ['Bạn cần đồng ý chính sách bảo vệ dữ liệu cá nhân.'],
      });
    }
    const repo = manager.getRepository(Account);
    const email = data.email.trim().toLowerCase();
    if (await repo.existsBy({ email })) {
      throw invalid({ email: ['Email này đã được đăng ký.'] });
    }
    const now = this.clock.now();
    try {
      return await repo.save(
        repo.create({
          email,
          passwordHash: await hashPassword(data.password),
          role: data.role,
          status: data.status,
          fullName: data.fullName,
          phone: data.phone,
          organization: data.organization ?? null,
          emailVerifiedAt: data.unverified ? null : now,
          privacyConsentAt: now,
        }),
      );
    } catch (error) {
      // Hai yêu cầu đăng ký cùng email chạy song song: chỉ chỉ mục duy nhất mới chặn được.
      if ((error as { code?: string }).code === '23505') {
        throw invalid({ email: ['Email này đã được đăng ký.'] });
      }
      throw error;
    }
  }

  private async issueSession(
    manager: EntityManager,
    accountId: string,
    now: Date,
  ): Promise<string> {
    const token = newSessionToken();
    await manager.save(Session, {
      tokenHash: hashToken(token),
      accountId,
      lastActiveAt: now,
    });
    return token;
  }

  async registerBuyer(dto: RegisterBuyerDto): Promise<{ token: string; user: PublicUser }> {
    const { account, verificationToken, sessionToken } = await this.dataSource.transaction(
      async (manager) => {
        const account = await this.createAccount(manager, {
          ...dto,
          role: 'buyer',
          status: 'active',
          unverified: true,
        });
        const verificationToken = await this.verification.issue(manager, account.id);
        const sessionToken = await this.issueSession(manager, account.id, this.clock.now());
        return { account, verificationToken, sessionToken };
      },
    );
    this.verification.deliver(account, verificationToken);
    return { token: sessionToken, user: toPublicUser(account) };
  }

  async login(email: string, password: string): Promise<{ token: string; user: PublicUser }> {
    const now = this.clock.now();
    const account = await this.accounts.findOneBy({ email: email.trim().toLowerCase() });
    const genericError = () =>
      unauthorized('Email hoặc mật khẩu không đúng.', 'INVALID_CREDENTIALS');
    if (!account) {
      dummyHash ??= hashPassword('khong-ton-tai-0');
      await verifyPassword(await dummyHash, password);
      throw genericError();
    }
    if (account.lockedUntil && account.lockedUntil > now) {
      throw this.loginLocked();
    }
    if (!(await verifyPassword(account.passwordHash, password))) {
      await this.recordFailure(account.id, now);
      throw genericError();
    }
    return this.dataSource.transaction(async (manager) => {
      if (account.role === 'artisan_staff') {
        const staff = await manager.findOneBy(FarmStaff, {
          accountId: account.id,
          revokedAt: IsNull(),
        });
        const farm = staff && (await manager.findOneBy(ArtisanProfile, { id: staff.artisanId }));
        const owner =
          farm &&
          (await manager.findOne(Account, {
            where: { id: farm.accountId },
            lock: { mode: 'pessimistic_write' },
          }));
        if (owner?.status !== 'active')
          throw forbidden('Nhà vườn đang ngừng hoạt động.', 'ACCOUNT_SUSPENDED');
      }
      const latest = await manager.findOne(Account, {
        where: { id: account.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!latest || latest.passwordHash !== account.passwordHash) throw genericError();
      if (latest.status === 'suspended') {
        throw forbidden(
          'Tài khoản đang bị tạm khóa. Vui lòng liên hệ Ban quản lý làng hoa Tây Tựu.',
          'ACCOUNT_SUSPENDED',
        );
      }
      if (latest.lockedUntil && latest.lockedUntil > now) throw this.loginLocked();
      await manager.update(Account, latest.id, {
        failedLogins: 0,
        failedWindowStart: null,
        lockedUntil: null,
      });
      const token = await this.issueSession(manager, latest.id, now);
      return { token, user: toPublicUser(latest) };
    });
  }

  private loginLocked(): HttpException {
    return new HttpException(
      {
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.',
      },
      429,
    );
  }

  private async recordFailure(accountId: string, now: Date): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Account);
      const account = await repo.findOne({
        where: { id: accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || (account.lockedUntil && account.lockedUntil > now)) return;
      const inWindow =
        account.failedWindowStart &&
        now.getTime() - account.failedWindowStart.getTime() < WINDOW_MS;
      const failed = (inWindow ? account.failedLogins : 0) + 1;
      await repo.update(
        { id: account.id },
        {
          failedLogins: failed >= MAX_FAILED ? 0 : failed,
          failedWindowStart: inWindow ? account.failedWindowStart : now,
          lockedUntil: failed >= MAX_FAILED ? new Date(now.getTime() + WINDOW_MS) : null,
        },
      );
    });
  }

  async logout(sessionId: string): Promise<void> {
    await this.sessions.delete({ id: sessionId });
  }

  async revokeSessions(
    manager: EntityManager,
    accountId: string,
    exceptSessionId?: string,
  ): Promise<void> {
    const repo = manager.getRepository(Session);
    if (exceptSessionId) await repo.delete({ accountId, id: Not(exceptSessionId) });
    else await repo.delete({ accountId });
  }

  async changePassword(user: AuthUser, current: string, next: string): Promise<string> {
    const account = await this.accounts.findOneByOrFail({ id: user.id });
    if (!(await verifyPassword(account.passwordHash, current))) {
      throw invalid({ currentPassword: ['Mật khẩu hiện tại không đúng.'] });
    }
    const passwordHash = await hashPassword(next);
    const token = newSessionToken();
    const now = this.clock.now();
    // Đổi mật khẩu hủy mọi phiên cũ và cấp phiên mới cho thiết bị đang dùng (KT-03).
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(Account).update({ id: account.id }, { passwordHash });
      await this.revokeSessions(manager, account.id);
      await manager.getRepository(Session).save({
        tokenHash: hashToken(token),
        accountId: account.id,
        lastActiveAt: now,
      });
    });
    return token;
  }

  /** BQL đặt lại mật khẩu tạm khi người dùng quên (QT-TK-08). Mật khẩu chỉ trả một lần. */
  async resetPassword(accountId: string): Promise<string> {
    const account = await this.accounts.findOneBy({ id: accountId });
    if (!account || hasRole(account.role, BQL_ROLES)) throw notFound('Không tìm thấy tài khoản.');
    const temporary = `Tam${newSessionToken().slice(0, 7)}9`;
    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(Account)
        .update({ id: account.id }, { passwordHash: await hashPassword(temporary) });
      await this.revokeSessions(manager, account.id);
    });
    return temporary;
  }

  /** Tạm khóa khách mua hoặc nhà vườn Hoạt động; hủy mọi phiên ngay (NT-SEC-01-8). */
  async suspend(
    accountId: string,
    actorId: string,
    reason: string,
    farmOnly = false,
  ): Promise<PublicUser> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Account);
      const account = await repo.findOne({
        where: { id: accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || hasRole(account.role, BQL_ROLES)) throw notFound('Không tìm thấy tài khoản.');
      if (farmOnly && account.role !== 'artisan') throw forbidden();
      if (account.status !== 'active') {
        throw conflict(
          'Chỉ tạm khóa được tài khoản đang Hoạt động.',
          'CONFLICT',
          toPublicUser(account),
        );
      }
      const from = account.status;
      account.status = 'suspended';
      account.statusReason = reason;
      await repo.save(account);
      await this.revokeSessions(manager, account.id);
      if (account.role === 'artisan') {
        await manager.query(
          `DELETE FROM sessions s USING farm_staff fs, artisan_profiles p, accounts staff
           WHERE p."accountId" = $1 AND p.id = fs."artisanId" AND fs."revokedAt" IS NULL
             AND staff.id = fs."accountId" AND staff.role = 'artisan_staff' AND staff.status = 'active'
             AND s."accountId" = staff.id`,
          [account.id],
        );
      }
      await this.history.record(manager, {
        entityType: 'account',
        entityId: account.id,
        from,
        to: 'suspended',
        actorId,
        reason,
      });
      await this.events.emitSuspended(manager, account, reason);
      return toPublicUser(account);
    });
  }

  async unsuspend(accountId: string, actorId: string, farmOnly = false): Promise<PublicUser> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Account);
      const account = await repo.findOne({
        where: { id: accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || hasRole(account.role, BQL_ROLES)) throw notFound('Không tìm thấy tài khoản.');
      if (farmOnly && account.role !== 'artisan') throw forbidden();
      if (account.status !== 'suspended') {
        throw conflict('Tài khoản không ở trạng thái tạm khóa.', 'CONFLICT', toPublicUser(account));
      }
      account.status = 'active';
      account.statusReason = null;
      await repo.save(account);
      await this.history.record(manager, {
        entityType: 'account',
        entityId: account.id,
        from: 'suspended',
        to: 'active',
        actorId,
      });
      return toPublicUser(account);
    });
  }

  async listAccounts(filter: {
    role?: Role;
    status?: AccountStatus;
    q?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: (PublicUser & { createdAt: string })[]; total: number }> {
    const query = this.accounts
      .createQueryBuilder('a')
      .where('a.role NOT IN (:...roles)', { roles: BQL_ROLES });
    if (filter.role) query.andWhere('a.role = :role', { role: filter.role });
    if (filter.status) query.andWhere('a.status = :status', { status: filter.status });
    if (filter.q) {
      query.andWhere(
        "(vbloom_search(a.email) LIKE vbloom_search(:q) ESCAPE '\\' OR vbloom_search(a.fullName) LIKE vbloom_search(:q) ESCAPE '\\')",
        {
          q: `%${escapeLike(filter.q)}%`,
        },
      );
    }
    const [items, total] = await query
      .orderBy('a.createdAt', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip((filter.page - 1) * filter.pageSize)
      .take(filter.pageSize)
      .getManyAndCount();
    return {
      items: items.map((item) => ({
        ...toPublicUser(item),
        createdAt: item.createdAt.toISOString(),
      })),
      total,
    };
  }
}
