import type { Role, StaffRole } from './account.entity.js';

export const FINANCE_ROLES = ['admin', 'super_admin', 'finance_admin'] as const;
export const COORDINATOR_ROLES = ['admin', 'super_admin', 'coordinator'] as const;
export const MODERATOR_ROLES = ['admin', 'super_admin', 'moderator'] as const;
export const BQL_ROLES = [
  'admin',
  'super_admin',
  'moderator',
  'coordinator',
  'finance_admin',
] as const;
export const ORDER_ADMIN_ROLES = ['admin', 'super_admin', 'coordinator', 'finance_admin'] as const;

export const hasRole = (role: Role, allowed: readonly Role[]) => allowed.includes(role);

/** Mọi vai trò nội bộ (không phải thành viên). */
export const STAFF_ROLES = [
  'admin',
  'super_admin',
  'moderator',
  'coordinator',
  'finance_admin',
  'shipper',
] as const satisfies readonly StaffRole[];

export const isStaff = (role: Role): role is StaffRole => role !== 'member';
