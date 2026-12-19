import type { AccountStatus, Role, StaffRole } from './account.entity.js';

export type { StaffRole };

/** Trạng thái nhà vườn (artisan_profiles.status). */
export type FarmStatus = 'pending' | 'rejected' | 'active' | 'suspended';

/** Nhà vườn mà tài khoản sở hữu hoặc làm nhân viên (một tài khoản thuộc tối đa một nhà vườn). */
export interface FarmMembership {
  id: string;
  slug: string;
  name: string;
  status: FarmStatus;
  isOwner: boolean;
}

/** Người dùng đã xác thực, gắn vào request bởi guard sau khi nạp lại từ CSDL (QT-TK-10). */
export interface AuthUser {
  id: string;
  role: Role;
  status: AccountStatus;
  email: string;
  emailVerifiedAt: Date | null;
  fullName: string;
  phone: string | null;
  organization: string | null;
  statusReason: string | null;
  farm: FarmMembership | null;
  sessionId: string;
}

export const SESSION_COOKIE = 'vb_session';
export const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
/** Tuổi tối đa của một phiên kể từ lúc cấp, dù người dùng vẫn hoạt động liên tục. */
export const SESSION_ABSOLUTE_MS = 30 * 24 * 60 * 60 * 1000;
export const CSRF_HEADER = 'x-vcraft-request';
