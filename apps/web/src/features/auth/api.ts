import { useQuery } from '@tanstack/react-query';
import { safeReturn } from '../../lib/format';
import { apiFetch } from '../../lib/api';
export type StaffRole =
  'admin' | 'super_admin' | 'moderator' | 'coordinator' | 'finance_admin' | 'shipper';
export type Role = 'member' | StaffRole;
export type FarmStatus = 'pending' | 'rejected' | 'active' | 'suspended';
export interface FarmMembership {
  id: string;
  slug: string;
  name: string;
  status: FarmStatus;
  isOwner: boolean;
}
export interface User {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  fullName: string;
  phone: string | null;
  role: Role;
  status: 'active' | 'suspended';
  organization: string | null;
  statusReason: string | null;
  farm: FarmMembership | null;
}
export const sessionKey = ['session'];
export const getSession = () => apiFetch<{ user: User | null }>('/api/auth/me');
export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: getSession, staleTime: 30_000, retry: false });
}
export const roleLabel: Record<Role, string> = {
  member: 'Thành viên',
  admin: 'Ban quản lý',
  super_admin: 'Quản trị hệ thống',
  moderator: 'Kiểm duyệt viên',
  coordinator: 'Điều phối viên',
  finance_admin: 'Quản trị tài chính',
  shipper: 'Người giao hàng',
};
export const farmRoleLabel = { owner: 'Chủ nhà vườn', staff: 'Nhân viên vườn' } as const;
export const farmStatusLabel: Record<FarmStatus, string> = {
  pending: 'Chờ duyệt',
  rejected: 'Cần bổ sung',
  active: 'Đang hoạt động',
  suspended: 'Tạm ngưng',
};
export const STAFF_ROLES: readonly StaffRole[] = [
  'admin',
  'super_admin',
  'moderator',
  'coordinator',
  'finance_admin',
  'shipper',
];
export const isStaff = (user: Pick<User, 'role'> | null | undefined): boolean =>
  Boolean(user) && user!.role !== 'member';
export const isMember = (user: Pick<User, 'role'> | null | undefined): boolean =>
  user?.role === 'member';
/** Thành viên có nhà vườn khớp điều kiện (mặc định nhà vườn đang hoạt động). */
export function farmAccess(
  user: User | null | undefined,
  options: { owner?: boolean; statuses?: FarmStatus[] } = {},
): boolean {
  if (!user || user.role !== 'member' || !user.farm) return false;
  if (!(options.statuses ?? ['active']).includes(user.farm.status)) return false;
  return !options.owner || user.farm.isOwner;
}
/** Không mua/đặt/báo giá với nhà vườn của chính mình; tài khoản nội bộ không mua hàng. */
export const canBuyFrom = (user: User | null | undefined, artisanId?: string | null): boolean =>
  !isStaff(user) && !(artisanId && user?.farm?.id === artisanId);
export const FINANCE_ROLES = ['admin', 'super_admin', 'finance_admin'] as const;
export const COORDINATOR_ROLES = ['admin', 'super_admin', 'coordinator'] as const;
export const MODERATOR_ROLES = ['admin', 'super_admin', 'moderator'] as const;
export const ORDER_ADMIN_ROLES = ['admin', 'super_admin', 'coordinator', 'finance_admin'] as const;
/** Người giao hàng và Ban quản lý chỉ làm việc trong khu quản trị nên dùng header gọn. */
export const WORKSPACE_ONLY_ROLES: readonly string[] = [
  ...new Set([...MODERATOR_ROLES, ...ORDER_ADMIN_ROLES, 'shipper']),
];
export const roleHome = (user: User) => {
  if (user.role === 'shipper') return '/giao-hang';
  if (user.role === 'coordinator') return '/quan-tri/dieu-phoi';
  if (user.role === 'moderator') return '/quan-tri/duyet-nha-vuon';
  if (user.role === 'finance_admin') return '/quan-tri/tai-chinh';
  return user.role === 'admin' || user.role === 'super_admin' ? '/quan-tri' : '/khach-hang';
};

export function loginDestination(user: User, params: URLSearchParams) {
  if (params.has('tiep-tuc')) return safeReturn(params.get('tiep-tuc'));
  if (user.role === 'member' && params.has('tu')) return safeReturn(params.get('tu'));
  return roleHome(user);
}

interface AddressFields {
  label: string;
  recipientName: string;
  recipientPhone: string;
  address: string;
  ward: string;
  district: string;
  isDefault: boolean;
}
export interface SavedAddress extends AddressFields {
  id: string;
}

export const addressKey = (id?: string) => ['account-addresses', id];
export const getAddresses = ({ signal }: { signal: AbortSignal }) =>
  apiFetch<SavedAddress[]>('/api/auth/addresses', { signal });
