import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Response } from 'express';
import pg, { type Client } from 'pg';
import type { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { unprocessable } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { SESSION_IDLE_MS, type AuthUser } from '../auth/auth.types.js';
import { NOTIFICATION_CHANNEL } from './notification-outbox.service.js';

@Injectable()
export class NotificationStreamService implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationStreamService.name);
  private readonly subscriptions = new Map<string, Set<() => void>>();
  private readonly closeStreams = new Set<() => void>();
  private listener?: Client;
  private connecting?: Promise<void>;
  private reconnect?: ReturnType<typeof setTimeout>;
  private stopped = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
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
    const listener = new pg.Client({
      connectionString: this.config.databaseUrl,
      connectionTimeoutMillis: 5000,
    });
    listener.on('notification', (event) => {
      if (event.channel === NOTIFICATION_CHANNEL && event.payload) {
        this.dispatchAccount(event.payload);
      }
    });
    listener.on('error', () => {
      if (this.listener === listener) {
        this.listener = undefined;
        void listener.end().catch(() => undefined);
        this.retry();
      }
    });
    try {
      await listener.connect();
      await listener.query(`LISTEN ${NOTIFICATION_CHANNEL}`);
      if (this.stopped) {
        await listener.end();
        return;
      }
      this.listener = listener;
      for (const streams of this.subscriptions.values()) for (const refresh of streams) refresh();
    } catch {
      await listener.end().catch(() => undefined);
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
    const [session] = await this.database.query<{ unread: number }[]>(
      `SELECT (SELECT count(*)::int FROM notifications n WHERE n."accountId" = a.id AND n."readAt" IS NULL) AS unread
       FROM sessions s JOIN accounts a ON a.id = s."accountId"
       WHERE s.id = $1 AND a.id = $2 AND a.status <> 'suspended' AND s."lastActiveAt" >= $3`,
      [user.sessionId, user.id, new Date(this.clock.now().getTime() - SESSION_IDLE_MS)],
    );
    return session ? session.unread : null;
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
    await this.listener?.end();
  }
}
