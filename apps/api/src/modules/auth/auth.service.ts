import { TwoFactorService } from './two-factor.service.js';
import { BQL_ROLES, hasRole } from './admin-roles.js';
import { EmailVerificationService } from './email-verification.service.js';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not } from 'typeorm';
import { loadFarmMembership } from '../artisans/farm-access.js';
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
import { RateLimiter } from './rate-limit.js';
import { AccountEvents } from './account-events.js';
import type { AuthUser, FarmMembership, FarmStatus } from './auth.types.js';
import { hashPassword, hashToken, newSessionToken, verifyPassword } from './password.js';
import type { RegisterDto } from './auth.dto.js';

/** Đăng nhập sai: 5 lần/15 phút cho mỗi cặp (tài khoản, IP); trần 50 lần/15 phút cho cả tài khoản. */
export const LOGIN_FAILURE_LIMITS = {
  perAccountAndIp: 5,
  perAccount: 50,
  windowMs: 15 * 60 * 1000,
} as const;
const loginFailureKeys = (email: string, ip: string) => ({
  perAccountAndIp: `login-fail:${email}|${ip}`,
  perAccount: `login-fail-account:${email}`,
});

export interface PublicUser {
  id: string;
  email: string;
  emailVerifiedAt: Date | null;
  role: Role;
  status: AccountStatus;
  fullName: string;
  phone: string | null;
  organization: string | null;
  statusReason: string | null;
  farm: FarmMembership | null;
}

/** `farm` lấy từ AuthUser; với Account trần thì truyền vào (đã nạp bằng loadFarmMembership). */
export function toPublicUser(
  account: Account | AuthUser,
  farm?: FarmMembership | null,
): PublicUser {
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
    farm: farm !== undefined ? farm : 'farm' in account ? account.farm : null,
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
    private readonly limiter: RateLimiter,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  async provision(
    user: AuthUser,
    dto: {
      email: string;
      password: string;
      fullName: string;
      phone: string;
      organization?: string | null;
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

  /** Tạo tài khoản trong giao dịch của người gọi . */
  async createAccount(
    manager: EntityManager,
    data: {
      email: string;
      password: string;
      role: Role;
      status: AccountStatus;
      fullName: string;
      phone?: string | null;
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
          phone: data.phone ?? null,
          organization: data.organization ?? null,
          emailVerifiedAt: data.unverified ? null : now,
          privacyConsentAt: now,
        }),
      );
    } catch (error) {
      // Hai yêu cầu đăng ký cùng email chạy song song: chỉ chỉ mục duy nhất mới chặn được.
      if (this.dialect.isUniqueViolation(error)) {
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
      createdAt: now,
      lastActiveAt: now,
    });
    return token;
  }

  async register(dto: RegisterDto): Promise<{ token: string; user: PublicUser }> {
    const { account, verificationToken, sessionToken } = await this.dataSource.transaction(
      async (manager) => {
        const account = await this.createAccount(manager, {
          ...dto,
          role: 'member',
          status: 'active',
          unverified: true,
          privacyConsent: dto.privacyConsent,
        });
        const verificationToken = await this.verification.issue(manager, account.id);
        const sessionToken = await this.issueSession(manager, account.id, this.clock.now());
        return { account, verificationToken, sessionToken };
      },
    );
    this.verification.deliver(account, verificationToken);
    return { token: sessionToken, user: toPublicUser(account, null) };
  }

  /**
   * Đăng nhập. Đếm lần sai theo cặp (tài khoản, IP) và theo tài khoản (mọi IP) trong bảng
   * `rate_limit_buckets` thay vì khóa cả tài khoản: người lạ sai mật khẩu liên tục chỉ tự chặn IP của
   * mình, không khóa được chủ tài khoản đăng nhập từ IP khác. Khóa đếm tính theo chuỗi email dù có tài
   * khoản hay không nên 429 không tiết lộ email có đăng ký (QT-TK-03, QT-TK-06).
   */
  async login(
    email: string,
    password: string,
    ip: string,
  ): Promise<{ token: string; user: PublicUser }> {
    const now = this.clock.now();
    const normalized = email.trim().toLowerCase();
    const keys = loginFailureKeys(normalized, ip);
    const { windowMs, perAccountAndIp, perAccount } = LOGIN_FAILURE_LIMITS;
    if (
      (await this.limiter.isExhausted(keys.perAccountAndIp, perAccountAndIp, windowMs)) ||
      (await this.limiter.isExhausted(keys.perAccount, perAccount, windowMs))
    ) {
      throw this.loginLocked();
    }
    const account = await this.accounts.findOneBy({ email: normalized });
    const genericError = () =>
      unauthorized('Email hoặc mật khẩu không đúng.', 'INVALID_CREDENTIALS');
    if (!account) {
      dummyHash ??= hashPassword('khong-ton-tai-0');
      await verifyPassword(await dummyHash, password);
      await this.recordLoginFailure(keys);
      throw genericError();
    }
    if (!(await verifyPassword(account.passwordHash, password))) {
      await this.recordLoginFailure(keys);
      throw genericError();
    }
    return this.dataSource.transaction(async (manager) => {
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
      await this.limiter.clear(keys.perAccountAndIp, manager);
      const token = await this.issueSession(manager, latest.id, now);
      const farm = latest.role === 'member' ? await loadFarmMembership(manager, latest.id) : null;
      return { token, user: toPublicUser(latest, farm) };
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

  private async recordLoginFailure(keys: ReturnType<typeof loginFailureKeys>): Promise<void> {
    const { windowMs } = LOGIN_FAILURE_LIMITS;
    await this.limiter.record(keys.perAccountAndIp, windowMs);
    await this.limiter.record(keys.perAccount, windowMs);
  }

  /** Gỡ bộ đếm đăng nhập sai sau khi chủ tài khoản đặt lại mật khẩu bằng email (QT-TK-08). */
  async clearLoginFailures(manager: EntityManager, email: string, ip: string): Promise<void> {
    const keys = loginFailureKeys(email.trim().toLowerCase(), ip);
    await this.limiter.clear(keys.perAccountAndIp, manager);
    await this.limiter.clear(keys.perAccount, manager);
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
        createdAt: now,
        lastActiveAt: now,
      });
    });
    return token;
  }

  /**
   * BQL đặt lại mật khẩu tạm khi người dùng quên (QT-TK-08). Mật khẩu chỉ trả một lần. Giống `provision`,
   * thao tác này bắt buộc phiên đã xác thực hai bước: một phiên admin bị chiếm không đủ để chiếm tài khoản khác.
   */
  async resetPassword(user: AuthUser, accountId: string): Promise<string> {
    const temporary = `Tam${newSessionToken().slice(0, 7)}9`;
    await this.dataSource.transaction(async (manager) => {
      await this.factor.requireStepUp(user, manager, true);
      const account = await manager.getRepository(Account).findOneBy({ id: accountId });
      if (!account || hasRole(account.role, BQL_ROLES)) throw notFound('Không tìm thấy tài khoản.');
      await manager
        .getRepository(Account)
        .update({ id: account.id }, { passwordHash: await hashPassword(temporary) });
      await this.revokeSessions(manager, account.id);
    });
    return temporary;
  }

  /** Tạm khóa thành viên đang Hoạt động (nhà vườn sở hữu ẩn theo); hủy mọi phiên ngay (NT-SEC-01-8). */
  async suspend(accountId: string, actorId: string, reason: string): Promise<PublicUser> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Account);
      const account = await repo.findOne({
        where: { id: accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || hasRole(account.role, BQL_ROLES)) throw notFound('Không tìm thấy tài khoản.');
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
      // Nhân viên của nhà vườn mình sở hữu mất phiên: nhà vườn ngừng hoạt động theo chủ.
      const ownedFarmIds = (
        await manager
          .getRepository(ArtisanProfile)
          .find({ where: { accountId: account.id }, select: { id: true } })
      ).map((farm) => farm.id);
      if (ownedFarmIds.length > 0) {
        const staffIds = (
          await manager.getRepository(FarmStaff).find({
            where: { artisanId: In(ownedFarmIds), revokedAt: IsNull() },
            select: { accountId: true },
          })
        ).map((staff) => staff.accountId);
        if (staffIds.length > 0)
          await manager.getRepository(Session).delete({ accountId: In(staffIds) });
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

  async unsuspend(accountId: string, actorId: string): Promise<PublicUser> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Account);
      const account = await repo.findOne({
        where: { id: accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || hasRole(account.role, BQL_ROLES)) throw notFound('Không tìm thấy tài khoản.');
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
    id?: string;
    role?: Role;
    status?: AccountStatus;
    q?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: (PublicUser & { createdAt: string })[]; total: number }> {
    const query = this.accounts
      .createQueryBuilder('a')
      .where('a.role NOT IN (:...roles)', { roles: BQL_ROLES });
    if (filter.id) query.andWhere('a.id = :id', { id: filter.id });
    if (filter.role) query.andWhere('a.role = :role', { role: filter.role });
    if (filter.status) query.andWhere('a.status = :status', { status: filter.status });
    if (filter.q) {
      query.andWhere(
        `(${this.dialect.accentInsensitiveLike('a.email', 'q')} OR ${this.dialect.accentInsensitiveLike('a.fullName', 'q')})`,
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
    const ids = items.map((item) => item.id);
    const farms: {
      accountId: string;
      id: string;
      slug: string;
      name: string;
      status: FarmStatus;
      isOwner: boolean;
    }[] = [];
    if (ids.length > 0) {
      // Nhà vườn sở hữu trước, rồi nhà vườn mình làm nhân viên: `find` bên dưới lấy dòng đầu theo thứ tự này.
      const owned = await this.accounts.manager.getRepository(ArtisanProfile).find({
        where: { accountId: In(ids) },
        select: { id: true, accountId: true, slug: true, name: true, status: true },
      });
      for (const p of owned) {
        farms.push({
          accountId: p.accountId,
          id: p.id,
          slug: p.slug,
          name: p.name,
          status: p.status,
          isOwner: true,
        });
      }
      const staffed = await this.accounts.manager
        .createQueryBuilder(FarmStaff, 'fs')
        .innerJoin(ArtisanProfile, 'p', 'p.id = fs.artisanId')
        .select([
          'fs.accountId AS "accountId"',
          'p.id AS id',
          'p.slug AS slug',
          'p.name AS name',
          'p.status AS status',
        ])
        .where('fs.accountId IN (:...ids)', { ids })
        .andWhere('fs.revokedAt IS NULL')
        .getRawMany<{
          accountId: string;
          id: string;
          slug: string;
          name: string;
          status: FarmStatus;
        }>();
      for (const row of staffed) farms.push({ ...row, isOwner: false });
    }
    return {
      items: items.map((item) => {
        const farm = farms.find((f) => f.accountId === item.id);
        return {
          ...toPublicUser(
            item,
            farm
              ? {
                  id: farm.id,
                  slug: farm.slug,
                  name: farm.name,
                  status: farm.status,
                  isOwner: farm.isOwner,
                }
              : null,
          ),
          createdAt: item.createdAt.toISOString(),
        };
      }),
      total,
    };
  }
}
