import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Response } from 'express';
import type { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { unprocessable } from '../../common/http.js';
import {
  CHANGE_FEED,
  type ChangeFeed,
  type ChangeSubscription,
} from '../../database/dialect/database-dialect.js';
import { Account } from '../auth/account.entity.js';
import { SESSION_IDLE_MS, type AuthUser } from '../auth/auth.types.js';
import { Session } from '../auth/session.entity.js';
import { Notification } from './notification.entity.js';
import { NOTIFICATION_CHANNEL } from './notification-outbox.service.js';

@Injectable()
export class NotificationStreamService implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationStreamService.name);
  private readonly subscriptions = new Map<string, Set<() => void>>();
  private readonly closeStreams = new Set<() => void>();
  private listener?: ChangeSubscription;
  private connecting?: Promise<void>;
  private reconnect?: ReturnType<typeof setTimeout>;
  private stopped = false;

  constructor(
    @Inject(CHANGE_FEED) private readonly feed: ChangeFeed,
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
  ) {}

  private connect(): Promise<void> {
    return (this.connecting ??= this.listen().finally(() => {
      this.connecting = undefined;
    }));
  }

  private async listen() {
    if (this.stopped || this.listener) return;
    let listener: ChangeSubscription | undefined;
    try {
      listener = await this.feed.subscribe(NOTIFICATION_CHANNEL, {
        onEvent: (accountId) => {
          this.dispatchAccount(accountId);
        },
        onError: () => {
          if (this.listener === listener) {
            this.listener = undefined;
            void listener?.close();
            this.retry();
          }
        },
      });
      if (this.stopped) {
        await listener.close();
        return;
      }
      this.listener = listener;
      for (const streams of this.subscriptions.values()) for (const refresh of streams) refresh();
    } catch {
      await listener?.close();
      this.retry();
    }
  }

  dispatchAccount(accountId: string) {
    const streams = this.subscriptions.get(accountId);
    if (!streams) return;
    for (const refresh of streams) refresh();
  }

  private retry() {
    if (this.stopped || this.reconnect) return;
    this.reconnect = setTimeout(() => {
      this.reconnect = undefined;
      void this.connect();
    }, 1000);
    this.reconnect.unref();
  }

  private async unreadCount(user: AuthUser): Promise<number | null> {
    const session = await this.database
      .createQueryBuilder(Session, 's')
      .innerJoin(Account, 'a', 'a.id = s.accountId')
      .select('a.id', 'accountId')
      .addSelect(
        (unread) =>
          unread
            .select('COUNT(*)')
            .from(Notification, 'n')
            .where('n.accountId = a.id AND n.readAt IS NULL'),
        'unread',
      )
      .where("s.id = :sessionId AND a.id = :accountId AND a.status <> 'suspended'", {
        sessionId: user.sessionId,
        accountId: user.id,
      })
      .andWhere('s.lastActiveAt >= :since', {
        since: new Date(this.clock.now().getTime() - SESSION_IDLE_MS),
      })
      .getRawOne<{ unread: string }>();
    return session ? Number(session.unread) : null;
  }

  open(user: AuthUser, response: Response) {
    const streams = this.subscriptions.get(user.id) ?? new Set<() => void>();
    if (streams.size >= 10) {
      throw unprocessable('Bạn đang mở thông báo ở quá nhiều thẻ.', 'TOO_MANY_STREAMS');
    }
    this.subscriptions.set(user.id, streams);
    response.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    response.write('retry: 1000\n\n');

    let queued = false;
    let active = false;
    const close = () => {
      response.end();
    };
    const emit = async () => {
      const unread = await this.unreadCount(user);
      if (unread === null) return close();
      if (!response.destroyed) {
        if (!response.write(`event: notifications\ndata: ${JSON.stringify({ unread })}\n\n`)) {
          close();
        }
      }
    };
    const drain = async () => {
      active = true;
      try {
        while (queued) {
          queued = false;
          if (response.destroyed || response.writableEnded) break;
          await emit();
        }
      } catch (error) {
        this.logger.warn('Không thể đẩy thông báo SSE.', error);
        close();
      } finally {
        active = false;
      }
    };
    const refresh = () => {
      queued = true;
      if (!active) void drain();
    };
    const heartbeat = setInterval(() => {
      if (!response.write(': nhịp thông báo\n\n')) close();
      else refresh();
    }, 25_000);
    heartbeat.unref();

    this.closeStreams.add(close);
    response.once('close', () => {
      clearInterval(heartbeat);
      streams.delete(refresh);
      this.closeStreams.delete(close);
      if (!streams.size) this.subscriptions.delete(user.id);
    });
    streams.add(refresh);
    if (this.listener) refresh();
    else void this.connect();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.reconnect);
    for (const close of this.closeStreams) close();
    await this.connecting;
    await this.listener?.close();
  }
}
