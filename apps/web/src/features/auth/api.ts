import { useQuery } from '@tanstack/react-query';
import { safeReturn } from '../../lib/format';
import { apiFetch, json } from '../../lib/api';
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

export type AuthMode = 'login' | 'register';
/** Đăng nhập hoặc đăng ký; `body` đã chuẩn hóa email và đồng ý quyền riêng tư (đăng ký). */
export const authenticate = (mode: AuthMode, body: Record<string, unknown>) =>
  apiFetch<{ user: User }>(`/api/auth/${mode}`, json('POST', body));
export const logout = () => apiFetch('/api/auth/logout', { method: 'POST' });
export const changePassword = (body: Record<string, string>) =>
  apiFetch('/api/auth/change-password', json('POST', body));

export const updateProfile = (body: Record<string, unknown>) =>
  apiFetch<{ user: User }>('/api/auth/profile', json('PUT', body));
export const deleteAddress = (id: string) =>
  apiFetch(`/api/auth/addresses/${id}`, { method: 'DELETE' });
export const saveAddress = (id: string | undefined, body: Record<string, unknown>) =>
  apiFetch<SavedAddress>(
    id ? `/api/auth/addresses/${id}` : '/api/auth/addresses',
    json(id ? 'PUT' : 'POST', body),
  );

export type BusinessProfile = Record<
  'companyName' | 'taxCode' | 'billingAddress' | 'invoiceEmail',
  string
>;
export const getBusinessProfile = ({ signal }: { signal?: AbortSignal } = {}) =>
  apiFetch<{ profile: BusinessProfile | null }>('/api/auth/business-profile', { signal });
export const saveBusinessProfile = (body: Record<string, unknown>) =>
  apiFetch('/api/auth/business-profile', json('PUT', body));
export const deleteBusinessProfile = () =>
  apiFetch('/api/auth/business-profile', { method: 'DELETE' });

export type AccountSession = {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  current: boolean;
};
export const getSessions = ({ signal }: { signal?: AbortSignal } = {}) =>
  apiFetch<AccountSession[]>('/api/auth/sessions', { signal });
export const revokeOtherSessions = () =>
  apiFetch('/api/auth/sessions/others', { method: 'DELETE' });

export const exportPrivacyData = () =>
  apiFetch<Record<string, unknown>>('/api/auth/me/privacy-export');
/** Ẩn danh tài khoản: khóa idempotency mới cho mỗi lần xác nhận (đã bao gồm trong `criticalWrite`). */
export const anonymizeAccount = (currentPassword: string) =>
  apiFetch('/api/auth/me/anonymize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ currentPassword, confirm: true }),
  });

export const confirmEmailVerification = (token: string | null) =>
  apiFetch('/api/auth/verify-email/confirm', json('POST', { token }));
export const resendEmailVerification = () =>
  apiFetch('/api/auth/verify-email/resend', json('POST'));

export const getPasswordResetStatus = ({ signal }: { signal?: AbortSignal } = {}) =>
  apiFetch<{ emailEnabled: boolean }>('/api/auth/password-reset/status', { signal });
export const requestPasswordReset = (email: string) =>
  apiFetch<{ message: string }>('/api/auth/password-reset/request', json('POST', { email }));
export const confirmPasswordReset = (token: string | null, newPassword: string) =>
  apiFetch('/api/auth/password-reset/confirm', json('POST', { token, newPassword }));

/** Ban quản lý cấp mật khẩu tạm cho tài khoản (khu quản trị). */
export const resetAccountPassword = (id: string) =>
  apiFetch<{ temporaryPassword: string }>(`/api/admin/accounts/${id}/reset-password`, json('POST'));

export interface TwoFactorStatus {
  enabled: boolean;
  required: boolean;
  verified: boolean;
}
export interface TwoFactorSetup {
  secret: string;
  qrImage: string;
}
export const twoFactorPath = '/api/auth/2fa';
export const setupTwoFactor = (password: string) =>
  apiFetch<TwoFactorSetup>(`${twoFactorPath}/setup`, json('POST', { password }));
/** Yêu cầu gửi mã 6 số qua email thay cho ứng dụng xác thực (hiệu lực 5 phút). */
export const sendTwoFactorEmail = () => apiFetch(`${twoFactorPath}/email`, json('POST'));
/** `enable` bật lần đầu, `verify` xác thực phiên, `disable` tắt (không áp dụng cho vai trò bắt buộc). */
export const submitTwoFactorCode = (
  action: 'enable' | 'verify' | 'disable',
  code: string,
  method: 'totp' | 'email',
) => apiFetch(`${twoFactorPath}/${action}`, json('POST', { code, method }));
