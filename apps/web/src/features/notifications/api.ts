import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

interface Notification {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export const notificationsKey = ['notifications'];
export function useNotifications(userId?: string) {
  return useQuery({
    queryKey: [...notificationsKey, userId],
    queryFn: ({ signal }) =>
      apiFetch<{ items: Notification[]; unread: number }>('/api/notifications', { signal }),
    enabled: Boolean(userId),
    staleTime: 20_000,
    refetchInterval: 60_000,
  });
}
