import { HttpException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Not } from 'typeorm';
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
  ) {}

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
    },
  ): Promise<Account> {
    const repo = manager.getRepository(Account);
    const email = data.email.trim().toLowerCase();
    if (await repo.existsBy({ email })) {
      throw invalid({ email: ['Email này đã được đăng ký.'] });
    }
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

  async registerBuyer(dto: RegisterBuyerDto): Promise<PublicUser> {
    const account = await this.dataSource.transaction((manager) =>
      this.createAccount(manager, { ...dto, role: 'buyer', status: 'active' }),
    );
    return toPublicUser(account);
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
      throw new HttpException(
        {
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.',
        },
        429,
      );
    }
    if (!(await verifyPassword(account.passwordHash, password))) {
      await this.recordFailure(account.id, now);
      throw genericError();
    }
    if (account.status === 'suspended') {
      // Chỉ lộ trạng thái khi người gọi đã biết đúng mật khẩu.
      throw forbidden(
        'Tài khoản đang bị tạm khóa. Vui lòng liên hệ Ban quản lý làng hoa Tây Tựu.',
        'ACCOUNT_SUSPENDED',
      );
    }
    await this.accounts.update(
      { id: account.id },
      { failedLogins: 0, failedWindowStart: null, lockedUntil: null },
    );
    const token = newSessionToken();
    await this.sessions.save({
      tokenHash: hashToken(token),
      accountId: account.id,
      lastActiveAt: now,
    });
    return { token, user: toPublicUser(account) };
  }

  private async recordFailure(accountId: string, now: Date): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Account);
      const account = await repo.findOne({
        where: { id: accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) return;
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
    if (!account || account.role === 'admin') throw notFound('Không tìm thấy tài khoản.');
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
  async suspend(accountId: string, actorId: string, reason: string): Promise<PublicUser> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Account);
      const account = await repo.findOne({
        where: { id: accountId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || account.role === 'admin') throw notFound('Không tìm thấy tài khoản.');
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
      if (!account || account.role === 'admin') throw notFound('Không tìm thấy tài khoản.');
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
  }): Promise<{ items: PublicUser[]; total: number }> {
    const query = this.accounts.createQueryBuilder('a').where("a.role <> 'admin'");
    if (filter.role) query.andWhere('a.role = :role', { role: filter.role });
    if (filter.status) query.andWhere('a.status = :status', { status: filter.status });
    if (filter.q) {
      query.andWhere(
        "(LOWER(a.email) LIKE :q ESCAPE '\\' OR LOWER(a.fullName) LIKE :q ESCAPE '\\')",
        {
          q: `%${escapeLike(filter.q.toLowerCase())}%`,
        },
      );
    }
    const [items, total] = await query
      .orderBy('a.createdAt', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip((filter.page - 1) * filter.pageSize)
      .take(filter.pageSize)
      .getManyAndCount();
    return { items: items.map(toPublicUser), total };
  }
}
