import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import type { User } from '../auth/api';
import { useWorkspaceQuery } from '../workspace/data';

export const inboxRoles = [
  'buyer',
  'artisan',
  'artisan_staff',
  'admin',
  'super_admin',
  'coordinator',
  'moderator',
] as const;

export interface ThreadContext {
  contextType: 'farm_inquiry' | 'rfq_thread' | 'order_thread' | 'dispute_thread';
  contextId: string;
  artisanId?: string;
}
export interface Thread extends ThreadContext {
  id: string;
  buyerId: string;
  buyerName: string;
  farmName: string;
  unread: number;
}

export const inboxPath = '/api/inbox';
export const openThread = (context: ThreadContext) =>
  apiFetch<Thread>(inboxPath, { method: 'POST', body: JSON.stringify(context) });

export function useInbox(user: User | null | undefined) {
  const queryClient = useQueryClient();
  const enabled = Boolean(
    user && user.status === 'active' && inboxRoles.some((role) => role === user.role),
  );
  const userId = user?.id;
  const query = useWorkspaceQuery<{ items: Thread[]; unread: number }>(inboxPath, enabled);
  useEffect(() => {
    if (!enabled || !userId) return;
    const events = new EventSource(inboxPath + '/stream');
    const refresh = (event: MessageEvent<string>) => {
      const { conversationId } = JSON.parse(event.data) as { conversationId: string | null };
      void queryClient.invalidateQueries({
        predicate: ({ queryKey: key }) =>
          key[0] === 'workspace' &&
          key[1] === userId &&
          typeof key[2] === 'string' &&
          (key[2] === inboxPath ||
            key[2] === inboxPath + '/' + conversationId ||
            (!conversationId && key[2].startsWith(inboxPath + '/'))),
      });
    };
    events.addEventListener('inbox', refresh);
    return () => events.close();
  }, [enabled, userId, queryClient]);
  return query.data?.unread ?? 0;
}
