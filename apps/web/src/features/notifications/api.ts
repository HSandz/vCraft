import { useEffect } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiError, json } from '../../lib/api';

export interface NotificationPreferences {
  emailOrders: boolean;
  emailDisputes: boolean;
  emailPayouts: boolean;
  emailMarketing: boolean;
  zaloOrders: boolean;
  zaloUrgent: boolean;
}

export interface NotificationItem {
  id: string;
  type?: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  unread: number;
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  items: NotificationItem[];
}

export const notificationsKey = ['notifications'] as const;

export function useNotifications(userId?: string) {
  return useQuery({
    queryKey: [...notificationsKey, 'summary', userId],
    queryFn: ({ signal }) =>
      apiFetch<NotificationPage>('/api/notifications?page=1&pageSize=1', { signal }),
    enabled: Boolean(userId),
    staleTime: 20_000,
  });
}

export function useNotificationStream(userId?: string) {
  const client = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const events = new EventSource('/api/notifications/stream');
    const refresh = () => {
      void client.invalidateQueries({ queryKey: notificationsKey });
    };
    events.addEventListener('notifications', refresh);
    return () => events.close();
  }, [userId, client]);
}

export const saveNotificationPreferences = (body: Record<string, boolean>) =>
  apiFetch<NotificationPreferences>('/api/notifications/preferences', json('PUT', body));

export function useNotificationPreferences(userId?: string) {
  return useQuery({
    queryKey: [...notificationsKey, 'preferences', userId],
    queryFn: ({ signal }) =>
      apiFetch<NotificationPreferences>('/api/notifications/preferences', { signal }),
    enabled: Boolean(userId),
  });
}

/** Vài thông báo mới nhất cho chuông trên header; chỉ tải khi chuông đang mở. */
export function useLatestNotifications(userId: string, pageSize: number, enabled: boolean) {
  return useQuery({
    queryKey: [...notificationsKey, 'latest', userId, pageSize],
    queryFn: ({ signal }) =>
      apiFetch<NotificationPage>(`/api/notifications?page=1&pageSize=${pageSize}`, { signal }),
    enabled,
    staleTime: 20_000,
  });
}

export function useNotificationFeed(userId?: string, unreadOnly = false) {
  return useInfiniteQuery({
    queryKey: [...notificationsKey, 'feed', userId, unreadOnly ? 'unread' : 'all'],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      apiFetch<NotificationPage>(
        `/api/notifications?page=${pageParam}&pageSize=20${unreadOnly ? '&unread=1' : ''}`,
        { signal },
      ),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    enabled: Boolean(userId),
    staleTime: 20_000,
  });
}

export function useMarkNotificationsRead() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: notificationsKey });
  return useMutation({
    mutationFn: (id: string | null) =>
      apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify(id ? { ids: [id] } : {}),
      }),
    onSuccess: refresh,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) return refresh();
    },
  });
}
