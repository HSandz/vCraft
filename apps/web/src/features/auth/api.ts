import { useQuery } from '@tanstack/react-query';
import { safeReturn } from '../../lib/format';
import { apiFetch } from '../../lib/api';
export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: 'buyer' | 'artisan' | 'admin';
  status: 'active' | 'pending' | 'rejected' | 'suspended';
  organization: string | null;
  statusReason: string | null;
}
export const sessionKey = ['session'];
export const getSession = () => apiFetch<{ user: User | null }>('/api/auth/me');
export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: getSession, staleTime: 30_000, retry: false });
}
export const roleLabel = { buyer: 'Khách mua', artisan: 'Nhà vườn', admin: 'Ban quản lý' };
export const roleHome = (user: User) => {
  if (user.role === 'artisan') return user.status === 'active' ? '/quan-ly' : '/quan-ly/ho-so';
  return user.role === 'admin' ? '/quan-tri' : '/yeu-cau-bao-gia';
};

export function loginDestination(user: User, params: URLSearchParams) {
  if (params.has('tiep-tuc')) return safeReturn(params.get('tiep-tuc'));
  if (user.role === 'buyer' && params.has('tu')) return safeReturn(params.get('tu'));
  return roleHome(user);
}
