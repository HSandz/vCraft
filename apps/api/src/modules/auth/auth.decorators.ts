import { SetMetadata, createParamDecorator } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Role } from './account.entity.js';
import type { AuthUser, FarmStatus } from './auth.types.js';

export const EXTERNAL_WEBHOOK_KEY = 'auth:external-webhook';
export const ExternalWebhook = () => SetMetadata(EXTERNAL_WEBHOOK_KEY, true);

export const PUBLIC_KEY = 'auth:public';
export const ROLES_KEY = 'auth:roles';
export const FARM_KEY = 'auth:farm';

/** Endpoint công khai; vẫn nhận biết người dùng nếu có phiên (KT-04). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);
/** Giới hạn theo vai trò. Không đặt nghĩa là mọi vai trò đã đăng nhập. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export interface FarmAccessOptions {
  /** Chỉ chủ nhà vườn; mặc định cả nhân viên. */
  owner?: boolean;
  /** Trạng thái nhà vườn được phép; mặc định chỉ `active`. */
  statuses?: FarmStatus[];
}

/**
 * Cổng theo nhà vườn của thành viên. Qua khi vai trò nội bộ trong `@Roles` khớp, hoặc thành viên có
 * nhà vườn đúng trạng thái (và là chủ nếu `owner`).
 */
export const FarmAccess = (options: FarmAccessOptions = {}) => SetMetadata(FARM_KEY, options);

export type AuthedRequest = Request & { user?: AuthUser };

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});
