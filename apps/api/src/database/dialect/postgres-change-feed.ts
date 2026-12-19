import { Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import type {
  ChangeFeed,
  ChangeSubscribeOptions,
  ChangeSubscription,
  TransactionalExecutor,
} from './database-dialect.js';

/** Tên kênh được nối thẳng vào `LISTEN`, nên chỉ nhận định danh an toàn do mã tự đặt. */
const CHANNEL_NAME = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * Cài đặt PostgreSQL của {@link ChangeFeed} bằng `LISTEN`/`NOTIFY`. Mỗi lần `subscribe` mở một kết nối `pg.Client`
 * riêng ngoài pool TypeORM, vì kết nối đang LISTEN phải sống lâu và không được trả về pool.
 */
@Injectable()
export class PostgresChangeFeed implements ChangeFeed {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async publish(executor: TransactionalExecutor, channel: string, payload: string): Promise<void> {
    await executor.query('SELECT pg_notify($1, $2)', [channel, payload]);
  }

  async subscribe(channel: string, options: ChangeSubscribeOptions): Promise<ChangeSubscription> {
    if (!CHANNEL_NAME.test(channel)) throw new Error(`Tên kênh không hợp lệ: ${channel}`);
    const client = new pg.Client({
      connectionString: this.config.databaseUrl,
      connectionTimeoutMillis: 5000,
    });
    let closed = false;
    const close = async () => {
      if (closed) return;
      closed = true;
      await client.end().catch(() => undefined);
    };
    client.on('notification', (event) => {
      if (event.channel === channel && event.payload) options.onEvent(event.payload);
    });
    client.on('error', (error) => {
      if (!closed) options.onError(error);
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${channel}`);
    } catch (error) {
      await close();
      throw error;
    }
    return { close };
  }
}
