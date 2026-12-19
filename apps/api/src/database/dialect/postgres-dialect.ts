import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import type { DatabaseDialect, TransactionalExecutor } from './database-dialect.js';

/** SQLSTATE của PostgreSQL cho `unique_violation`. */
const PG_UNIQUE_VIOLATION = '23505';
/** Mã lỗi và errno của MySQL/MariaDB cho `ER_DUP_ENTRY`. */
const MYSQL_DUP_ENTRY_CODE = 'ER_DUP_ENTRY';
const MYSQL_DUP_ENTRY_ERRNO = 1062;

interface DriverErrorShape {
  code?: unknown;
  errno?: unknown;
  driverError?: DriverErrorShape;
}

/**
 * Nhận dạng vi phạm duy nhất của cả hai họ CSDL ở dạng hàm thuần để kiểm thử và dùng ngoài DI.
 * `QueryFailedError` của TypeORM sao chép thuộc tính của lỗi driver lên chính nó và giữ bản gốc ở `driverError`.
 */
export function isUniqueViolation(error: unknown): boolean {
  let current = error as DriverErrorShape | null | undefined;
  for (let depth = 0; current && typeof current === 'object' && depth < 3; depth += 1) {
    if (
      current.code === PG_UNIQUE_VIOLATION ||
      current.code === MYSQL_DUP_ENTRY_CODE ||
      current.errno === MYSQL_DUP_ENTRY_ERRNO
    ) {
      return true;
    }
    current = current.driverError;
  }
  return false;
}

/** Cài đặt PostgreSQL 18 của {@link DatabaseDialect}. */
@Injectable()
export class PostgresDialect implements DatabaseDialect {
  readonly name = 'postgres' as const;

  constructor(@InjectDataSource() private readonly database: DataSource) {}

  isUniqueViolation(error: unknown): boolean {
    return isUniqueViolation(error);
  }

  async acquireTransactionLock(executor: TransactionalExecutor, key: string): Promise<void> {
    await executor.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
  }

  async tryAcquireTransactionLock(executor: TransactionalExecutor, key: string): Promise<boolean> {
    const [row] = (await executor.query(
      'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired',
      [key],
    )) as { acquired: boolean }[];
    return row?.acquired === true;
  }

  accentInsensitiveLike(column: string, parameter: string): string {
    return `vbloom_search(${column}) LIKE vbloom_search(:${parameter}) ESCAPE '\\'`;
  }

  jsonArrayContains(column: string, parameter: string): string {
    return `CAST(${column} AS jsonb) @> jsonb_build_array(CAST(:${parameter} AS integer))`;
  }

  async ping(): Promise<void> {
    await this.database.query('SELECT 1');
  }
}
