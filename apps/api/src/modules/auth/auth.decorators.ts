import { SetMetadata, createParamDecorator } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AccountStatus, Role } from './account.entity.js';
import type { AuthUser } from './auth.types.js';

export const EXTERNAL_WEBHOOK_KEY = 'auth:external-webhook';
export const ExternalWebhook = () => SetMetadata(EXTERNAL_WEBHOOK_KEY, true);

export const PUBLIC_KEY = 'auth:public';
export const ROLES_KEY = 'auth:roles';
export const STATUSES_KEY = 'auth:statuses';

/** Endpoint công khai; vẫn nhận biết người dùng nếu có phiên (KT-04). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);
/** Giới hạn theo vai trò. Không đặt nghĩa là mọi vai trò đã đăng nhập. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
/** Mặc định chỉ tài khoản Hoạt động; nhóm endpoint đăng ký hồ sơ mở thêm Chờ duyệt và Bị từ chối. */
export const AllowStatuses = (...statuses: AccountStatus[]) => SetMetadata(STATUSES_KEY, statuses);

export type AuthedRequest = Request & { user?: AuthUser };

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});
