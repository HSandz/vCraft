import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import type { ChangeFeed } from '../../database/dialect/database-dialect.js';
import type { AuthUser } from '../auth/auth.types.js';
import { InboxStreamService } from './inbox-stream.service.js';
import type { MessagingService } from './messaging.service.js';

function fakeUser(id: string, role: AuthUser['role'] = 'member'): AuthUser {
  return {
    id,
    role,
    status: 'active',
    email: `${id}@example.com`,
    emailVerifiedAt: new Date(),
    fullName: id,
    phone: '0912345678',
    organization: null,
    statusReason: null,
    sessionId: `sess-${id}`,
    farm: null,
  };
}

class FakeResponse extends EventEmitter {
  destroyed = false;
  writableEnded = false;
  chunks: string[] = [];
  headers: Record<string, string> = {};
  set(headers: Record<string, string>) {
    Object.assign(this.headers, headers);
  }
  flushHeaders() {}
  write(chunk: string) {
    this.chunks.push(chunk);
    return true;
  }
  end() {
    this.writableEnded = true;
    this.emit('close');
  }
}

describe('InboxStreamService participant-scoped dispatch', () => {
  it('chỉ gửi sự kiện SSE tới người tham gia hội thoại, không đánh thức người dùng khác', async () => {
    const buyerA = fakeUser('buyer-a', 'member');
    const farmB = fakeUser('farm-b', 'member');
    const unrelatedC = fakeUser('buyer-c', 'member');

    const streamSession = vi.fn(async (user: AuthUser) => user);
    const streamEvent = vi.fn(async (user: AuthUser, threadId?: string) => ({
      conversationId: threadId ?? null,
      unread: user.id === 'buyer-a' ? 1 : 2,
    }));
    const recipientAccountIds = vi.fn(async (threadId: string) =>
      threadId === 'thread-ab' ? [buyerA.id, farmB.id] : [],
    );

    const messages = {
      streamSession,
      streamEvent,
      recipientAccountIds,
    } as unknown as MessagingService;

    const service = new InboxStreamService(
      { subscribe: async () => ({ close: async () => undefined }) } as unknown as ChangeFeed,
      messages,
    );
    // Giả lập listener đã sẵn sàng để open() không tự connect tới Postgres thật trong unit test.
    (service as unknown as { listener: unknown }).listener = { close: async () => undefined };

    const resA = new FakeResponse();
    const resB = new FakeResponse();
    const resC = new FakeResponse();

    service.open(buyerA, resA as unknown as Response);
    service.open(farmB, resB as unknown as Response);
    service.open(unrelatedC, resC as unknown as Response);

    await new Promise((resolve) => setTimeout(resolve, 20));
    streamSession.mockClear();
    streamEvent.mockClear();
    resA.chunks.length = 0;
    resB.chunks.length = 0;
    resC.chunks.length = 0;

    await service.dispatchThread('thread-ab');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(recipientAccountIds).toHaveBeenCalledWith('thread-ab');
    expect(streamSession).toHaveBeenCalledTimes(2);
    expect(streamSession.mock.calls.map(([u]) => u.id).sort()).toEqual(['buyer-a', 'farm-b']);
    expect(streamEvent).toHaveBeenCalledTimes(2);
    expect(resA.chunks.some((c) => c.includes('thread-ab'))).toBe(true);
    expect(resB.chunks.some((c) => c.includes('thread-ab'))).toBe(true);
    expect(resC.chunks).toEqual([]);

    await service.onModuleDestroy();
  });
});
