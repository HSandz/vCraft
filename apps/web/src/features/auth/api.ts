import { useQuery } from '@tanstack/react-query';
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
export const roleHome = (user: User) =>
  user.role === 'artisan' ? '/quan-ly/ho-so' : user.role === 'admin' ? '/quan-tri' : '/tai-khoan';
