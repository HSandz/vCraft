import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import type { Response } from 'express';
import pg, { type Client } from 'pg';
import { APP_CONFIG } from '../../common/tokens.js';
import { unprocessable } from '../../common/http.js';
import type { AppConfig } from '../../config.js';
import type { AuthUser } from '../auth/auth.types.js';
import { INBOX_CHANNEL, MessagingService } from './messaging.service.js';

@Injectable()
export class InboxStreamService implements OnModuleDestroy {
  private readonly logger = new Logger(InboxStreamService.name);
  private readonly subscriptions = new Map<string, Set<(id?: string) => void>>();
  private readonly closeStreams = new Set<() => void>();
  private listener?: Client;
  private connecting?: Promise<void>;
  private reconnect?: ReturnType<typeof setTimeout>;
  private stopped = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly messages: MessagingService,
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
      if (event.channel === INBOX_CHANNEL && event.payload) {
        void this.dispatchThread(event.payload).catch((error) => {
          this.logger.warn('Không thể phân phối thông báo hộp thư.', error);
        });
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
      await listener.query(`LISTEN ${INBOX_CHANNEL}`);
      if (this.stopped) {
        await listener.end();
        return;
      }
      this.listener = listener;
      this.broadcast();
    } catch {
      await listener.end().catch(() => undefined);
      this.retry();
    }
  }

  private broadcast(id?: string) {
    for (const streams of this.subscriptions.values()) for (const refresh of streams) refresh(id);
  }

  async dispatchThread(threadId: string) {
    if (!this.subscriptions.size) return;
    const recipients = await this.messages.recipientAccountIds(threadId);
    for (const accountId of recipients) {
      const streams = this.subscriptions.get(accountId);
      if (!streams) continue;
      for (const refresh of streams) refresh(threadId);
    }
  }

  private retry() {
    if (this.stopped || this.reconnect) return;
    this.reconnect = setTimeout(() => {
      this.reconnect = undefined;
      void this.connect();
    }, 1000);
    this.reconnect.unref();
  }

  open(user: AuthUser, response: Response) {
    const streams = this.subscriptions.get(user.id) ?? new Set<(id?: string) => void>();
    if (streams.size >= 10)
      throw unprocessable('Bạn đang mở hộp thư ở quá nhiều thẻ.', 'TOO_MANY_STREAMS');
    this.subscriptions.set(user.id, streams);
    response.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    response.write('retry: 1000\n\n');
    const pending = new Set<string | undefined>();
    let active = false;
    const emit = async (id?: string) => {
      const current = await this.messages.streamSession(user);
      if (!current) return close();
      const data = await this.messages.streamEvent(current, id);
      if (data && !response.destroyed) {
        if (!response.write(`event: inbox\ndata: ${JSON.stringify(data)}\n\n`)) close();
      }
    };
    const drain = async () => {
      active = true;
      try {
        for (const id of pending) {
          pending.delete(id);
          if (response.destroyed || response.writableEnded) break;
          await emit(id);
        }
      } catch (error) {
        this.logger.warn('Không thể gửi cập nhật hộp thư.', error);
        close();
      } finally {
        active = false;
      }
    };
    const refresh = (id?: string) => {
      pending.add(id);
      if (pending.size > 100) return close();
      if (!active) void drain();
    };
    const heartbeat = setInterval(() => {
      if (!response.write(': nhịp kết nối\n\n')) close();
      else refresh();
    }, 25_000);
    heartbeat.unref();
    function disconnect() {
      pending.clear();
      clearInterval(heartbeat);
      streams.delete(refresh);
    }
    const close = () => {
      response.end();
    };
    this.closeStreams.add(close);
    response.once('close', () => {
      disconnect();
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
