import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiUpload, json } from '../../lib/api';
import type { Media } from '../../lib/types';
import type { User } from '../auth/api';
import { useWorkspaceQuery } from '../workspace/data';

export const inboxRoles = ['member', 'admin', 'super_admin', 'coordinator', 'moderator'] as const;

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
  farmSlug?: string;
  retailOrder?: boolean;
  contextCode?: string | null;
  contextTitle?: string | null;
  retailDispute?: boolean;
  disputeStatus?: 'awaiting_vendor_response' | 'under_mediation' | 'resolved' | 'closed';
  unread: number;
  lastMessageAt?: string | null;
  /** Trích tin cuối; `null` khi tin đó đã thu hồi, chuỗi rỗng khi chỉ có ảnh hoặc thẻ. */
  lastMessage?: string | null;
}

export const inboxPath = '/api/inbox';
export const openThread = (context: ThreadContext) =>
  apiFetch<Thread>(inboxPath, json('POST', context));

export interface Message {
  id: string;
  senderId: string;
  senderRole?: string;
  senderName: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  recalledAt: string | null;
  cardJson: { type: string; title: string; link: string; note?: string } | null;
  version: number;
  images: Media[];
  canEdit: boolean;
  canRecall: boolean;
  revisions?: { version: number; body: string }[];
}
export interface Conversation {
  thread: Thread;
  messages: Message[];
  reads: { accountId: string; lastReadAt: string }[];
  before: string | null;
}

const conversationPath = (id: string) => `${inboxPath}/${id}`;
/** Trang tin cũ hơn mốc `before` của một hội thoại. */
export const getOlderMessages = (id: string, before: string) =>
  apiFetch<Conversation>(`${conversationPath(id)}?before=${before}`);
export const markConversationRead = (id: string, messageId: string) =>
  apiFetch(`${conversationPath(id)}/read`, json('POST', { messageId }));
export const sendMessage = (
  id: string,
  body: string,
  card?: { type: 'product' | 'batch' | 'bid'; id: string },
) =>
  apiFetch<{ id: string }>(
    `${conversationPath(id)}/messages`,
    json('POST', { body, ...(card ? { card } : {}) }),
  );
export const editMessage = (id: string, messageId: string, version: number, body: string) =>
  apiFetch(`${conversationPath(id)}/messages/${messageId}/edit`, json('POST', { version, body }));
export const recallMessage = (id: string, messageId: string, version: number) =>
  apiFetch(`${conversationPath(id)}/messages/${messageId}/recall`, json('POST', { version }));
/** Ảnh đính kèm của một tin: trả về các tệp lỗi để người dùng chọn lại. */
export function uploadMessageImages(messageId: string, files: File[]) {
  const body = new FormData();
  body.append('ownerType', 'message-image');
  body.append('ownerId', messageId);
  for (const file of files) body.append('files', file);
  return apiUpload<{ failed: { name: string; reason: string }[] }>(
    '/api/media',
    body,
    () => undefined,
  );
}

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
