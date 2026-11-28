import type { AccountStatus, Role } from './account.entity.js';

/** Người dùng đã xác thực, gắn vào request bởi guard sau khi nạp lại từ CSDL (QT-TK-10). */
export interface AuthUser {
  id: string;
  role: Role;
  status: AccountStatus;
  email: string;
  emailVerifiedAt: Date | null;
  fullName: string;
  phone: string;
  organization: string | null;
  statusReason: string | null;
  sessionId: string;
}

export const SESSION_COOKIE = 'vb_session';
export const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
export const CSRF_HEADER = 'x-vcraft-request';
