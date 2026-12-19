import { Global, Module } from '@nestjs/common';
import { CHANGE_FEED, DATABASE_DIALECT } from './database-dialect.js';
import { PostgresChangeFeed } from './postgres-change-feed.js';
import { PostgresDialect } from './postgres-dialect.js';

/**
 * Cung cấp lớp cách ly CSDL cho toàn ứng dụng. Đổi hệ quản trị = đổi hai `useClass` dưới đây
 * (và `type` trong `database/options.ts`).
 */
@Global()
@Module({
  providers: [
    { provide: DATABASE_DIALECT, useClass: PostgresDialect },
    { provide: CHANGE_FEED, useClass: PostgresChangeFeed },
  ],
  exports: [DATABASE_DIALECT, CHANGE_FEED],
})
export class DatabaseDialectModule {}
