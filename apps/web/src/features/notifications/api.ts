import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiError, json } from '../../lib/api';
import { safeReturn } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { NotificationCategory } from './grouping';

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
  /** Ngữ cảnh bổ sung từ máy chủ (tên vườn, mã đơn/hồ sơ) để phân biệt trước khi mở. */
  contextLabel?: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  unread: number;
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  capabilities?: {
    serverFilter?: boolean;
  };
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
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let initialized = false;
    let lastUnread: number | null = null;
    const seenIds = new Set<string>();
    const controller = new AbortController();

    const seedSeen = async () => {
      try {
        const page = await apiFetch<NotificationPage>('/api/notifications?page=1&pageSize=5', {
          signal: controller.signal,
        });
        for (const item of page.items) seenIds.add(item.id);
      } catch {
        // Bỏ qua lỗi mạng khi khởi tạo danh sách đã biết.
      }
    };

    const announceNew = async () => {
      try {
        const page = await apiFetch<NotificationPage>(
          '/api/notifications?page=1&pageSize=5&unread=1',
          { signal: controller.signal },
        );
        if (!active) return;
        const fresh = page.items.filter((item) => !seenIds.has(item.id));
        for (const item of page.items) seenIds.add(item.id);
        if (!fresh.length) return;
        // Không hiện toast khi người dùng đang xem trang thông báo.
        const onNotificationsPage = /^\/thong-bao(?:\/|$)/.test(window.location.pathname);
        if (onNotificationsPage) return;
        for (const item of fresh.slice(0, 3)) {
          const target = item.link ? safeReturn(item.link) : '/thong-bao';
          notify.info(item.title, {
            id: `notification-${item.id}`,
            description: item.body ?? undefined,
            action: {
              label: 'Xem',
              onClick: () => {
                void navigateRef.current(target);
              },
            },
          });
        }
      } catch {
        // Bỏ qua lỗi mạng khi tải chi tiết thông báo mới.
      }
    };

    const events = new EventSource('/api/notifications/stream');
    const refresh = (event: MessageEvent) => {
      void client.invalidateQueries({ queryKey: notificationsKey });
      let unread: number | null = null;
      try {
        const parsed = JSON.parse(String(event.data)) as { unread?: unknown };
        if (typeof parsed.unread === 'number') unread = parsed.unread;
      } catch {
        // Dữ liệu SSE không phải JSON hợp lệ.
      }
      if (!initialized) {
        initialized = true;
        lastUnread = unread;
        void seedSeen();
        return;
      }
      const increased = unread !== null && (lastUnread === null || unread > lastUnread);
      if (unread !== null) lastUnread = unread;
      if (increased) {
        void announceNew();
      }
    };
    events.addEventListener('notifications', refresh as EventListener);
    return () => {
      active = false;
      controller.abort();
      events.close();
    };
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

/** Các thông báo mới nhất cho bảng chuông trên header; chỉ tải khi chuông đang mở. */
export function useLatestNotifications(
  userId: string,
  pageSize: number,
  enabled: boolean,
  options?: { unreadOnly?: boolean; reviewOnly?: boolean; serverFilter?: boolean },
) {
  const unreadOnly = Boolean(options?.unreadOnly || options?.reviewOnly);
  const useServerReview = Boolean(options?.serverFilter && options?.reviewOnly);
  return useQuery({
    queryKey: [
      ...notificationsKey,
      'latest',
      userId,
      pageSize,
      unreadOnly ? 'unread' : 'all',
      useServerReview ? 'review' : 'any',
    ],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        page: '1',
        pageSize: String(pageSize),
      });
      if (unreadOnly) params.set('unread', '1');
      if (useServerReview) params.set('review', '1');
      return apiFetch<NotificationPage>(`/api/notifications?${params.toString()}`, { signal });
    },
    enabled,
    staleTime: 20_000,
  });
}

export interface NotificationFeedOptions {
  unreadOnly?: boolean;
  reviewOnly?: boolean;
  category?: NotificationCategory;
  /** Bật khi máy chủ báo `capabilities.serverFilter: true` để lọc trước khi chia trang. */
  serverFilter?: boolean;
}

export function useNotificationFeed(
  userId?: string,
  options: boolean | NotificationFeedOptions = false,
) {
  const opts: NotificationFeedOptions =
    typeof options === 'boolean' ? { unreadOnly: options } : options;
  const unreadOnly = Boolean(opts.unreadOnly || opts.reviewOnly);
  const useServerReview = Boolean(opts.serverFilter && opts.reviewOnly);
  const useServerCategory = opts.serverFilter && opts.category ? opts.category : undefined;

  return useInfiniteQuery({
    queryKey: [
      ...notificationsKey,
      'feed',
      userId,
      unreadOnly ? 'unread' : 'all',
      useServerReview ? 'review' : 'any',
      useServerCategory ?? 'all-types',
    ],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({
        page: String(pageParam),
        pageSize: '20',
      });
      if (unreadOnly) params.set('unread', '1');
      if (useServerReview) params.set('review', '1');
      if (useServerCategory) params.set('category', useServerCategory);
      return apiFetch<NotificationPage>(`/api/notifications?${params.toString()}`, { signal });
    },
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    enabled: Boolean(userId),
    staleTime: 20_000,
  });
}

export type MarkReadInput = string | string[] | null;

export function useMarkNotificationsRead() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: notificationsKey });
  return useMutation({
    mutationFn: (target: MarkReadInput) => {
      const ids = target === null ? undefined : Array.isArray(target) ? target : [target];
      return apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify(ids ? { ids } : {}),
      });
    },
    onSuccess: refresh,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) return refresh();
    },
  });
}
