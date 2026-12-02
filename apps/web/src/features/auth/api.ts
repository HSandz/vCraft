import { useQuery } from '@tanstack/react-query';
import { safeReturn } from '../../lib/format';
import { apiFetch } from '../../lib/api';
export interface User {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  fullName: string;
  phone: string;
  role:
    | 'buyer'
    | 'artisan'
    | 'artisan_staff'
    | 'admin'
    | 'moderator'
    | 'coordinator'
    | 'finance_admin'
    | 'super_admin'
    | 'shipper';
  status: 'active' | 'pending' | 'rejected' | 'suspended';
  organization: string | null;
  statusReason: string | null;
}
export const sessionKey = ['session'];
export const getSession = () => apiFetch<{ user: User | null }>('/api/auth/me');
export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: getSession, staleTime: 30_000, retry: false });
}
export const roleLabel = {
  buyer: 'Khách mua',
  artisan: 'Nhà vườn',
  artisan_staff: 'Nhân viên vườn',
  admin: 'Ban quản lý',
  super_admin: 'Quản trị hệ thống',
  moderator: 'Kiểm duyệt viên',
  coordinator: 'Điều phối viên',
  finance_admin: 'Quản trị tài chính',
  shipper: 'Người giao hàng',
};
export const FINANCE_ROLES = ['admin', 'super_admin', 'finance_admin'] as const;
export const COORDINATOR_ROLES = ['admin', 'super_admin', 'coordinator'] as const;
export const MODERATOR_ROLES = ['admin', 'super_admin', 'moderator'] as const;
export const ORDER_ADMIN_ROLES = ['admin', 'super_admin', 'coordinator', 'finance_admin'] as const;
/** Người giao hàng và Ban quản lý chỉ làm việc trong khu quản trị nên dùng header gọn. */
export const WORKSPACE_ONLY_ROLES: readonly string[] = [
  ...new Set([...MODERATOR_ROLES, ...ORDER_ADMIN_ROLES, 'shipper']),
];
export const roleHome = (user: User) => {
  if (user.role === 'artisan') return user.status === 'active' ? '/quan-ly' : '/quan-ly/ho-so';
  if (user.role === 'artisan_staff') return '/quan-ly';
  if (user.role === 'shipper') return '/giao-hang';
  if (user.role === 'coordinator') return '/quan-tri/dieu-phoi';
  if (user.role === 'moderator') return '/quan-tri/duyet-nha-vuon';
  if (user.role === 'finance_admin') return '/quan-tri/tai-chinh';
  return user.role === 'admin' || user.role === 'super_admin' ? '/quan-tri' : '/khach-hang';
};

export function loginDestination(user: User, params: URLSearchParams) {
  if (params.has('tiep-tuc')) return safeReturn(params.get('tiep-tuc'));
  if (user.role === 'buyer' && params.has('tu')) return safeReturn(params.get('tu'));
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
