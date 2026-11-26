import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { forbidden, unauthorized } from '../../common/http.js';
import { PUBLIC_KEY, ROLES_KEY, STATUSES_KEY } from './auth.decorators.js';
import type { AuthedRequest } from './auth.decorators.js';
import { CSRF_HEADER, SESSION_COOKIE, SESSION_IDLE_MS } from './auth.types.js';
import { Account } from './account.entity.js';
import type { Role, AccountStatus } from './account.entity.js';
import { Session } from './session.entity.js';
import { hashToken } from './password.js';

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Guard toàn cục theo KT-04 và QT-CH-01: phiên → trạng thái tài khoản → vai trò.
 * Chủ sở hữu và trạng thái đối tượng được service kiểm tra vì cần đọc dữ liệu.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly clock: Clock,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const handlers = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, handlers) === true;

    // Chống giả mạo yêu cầu (KT-03): mọi lệnh ghi phải mang header tùy biến của lớp fetch dùng chung.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      if (request.headers[CSRF_HEADER] !== '1') {
        throw forbidden('Yêu cầu thiếu dấu hiệu hợp lệ từ ứng dụng.', 'CSRF_REJECTED');
      }
    }

    await this.attachUser(request);
    if (isPublic) return true;

    const user = request.user;
    if (!user) throw unauthorized('Vui lòng đăng nhập để tiếp tục.');

    const allowed = this.reflector.getAllAndOverride<AccountStatus[]>(STATUSES_KEY, handlers) ?? [
      'active',
    ];
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, handlers);
    if (roles && !roles.includes(user.role)) throw forbidden();
    if (!allowed.includes(user.status)) {
      throw forbidden(
        user.status === 'pending'
          ? 'Hồ sơ của bạn đang chờ BQL duyệt nên chưa dùng được chức năng này.'
          : user.status === 'rejected'
            ? 'Hồ sơ đăng ký chưa được duyệt. Hãy xem lý do và nộp lại.'
            : undefined,
        'ACCOUNT_NOT_ACTIVE',
      );
    }
    return true;
  }

  private async attachUser(request: AuthedRequest): Promise<void> {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (!token) return;
    const session = await this.sessions.findOneBy({ tokenHash: hashToken(token) });
    if (!session) return;
    const now = this.clock.now();
    if (now.getTime() - session.lastActiveAt.getTime() > SESSION_IDLE_MS) {
      await this.sessions.delete({ id: session.id });
      return;
    }
    // Mỗi yêu cầu nạp lại tài khoản để trạng thái luôn là trạng thái hiện tại (QT-TK-10).
    const account = await this.accounts.findOneBy({ id: session.accountId });
    if (!account || account.status === 'suspended') {
      await this.sessions.delete({ id: session.id });
      return;
    }
    if (now.getTime() - session.lastActiveAt.getTime() > 60_000) {
      await this.sessions.update({ id: session.id }, { lastActiveAt: now });
    }
    request.user = {
      id: account.id,
      role: account.role,
      status: account.status,
      email: account.email,
      fullName: account.fullName,
      phone: account.phone,
      organization: account.organization,
      statusReason: account.statusReason,
      sessionId: session.id,
    };
  }
}
