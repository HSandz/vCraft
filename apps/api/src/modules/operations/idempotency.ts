import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { HttpException, Inject, Injectable, SetMetadata } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { defer, lastValueFrom } from 'rxjs';
import type { DataSource, EntityManager, ObjectLiteral, Repository } from 'typeorm';
import type { Response } from 'express';
import { Clock } from '../../common/clock.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { conflict, invalid } from '../../common/http.js';
import type { AuthedRequest } from '../auth/auth.decorators.js';
import { HOUR, RATE_LIMIT, RateLimiter, type RateLimitRule } from '../auth/rate-limit.js';

export const IDEMPOTENCY = Symbol('idempotency');
type AfterCommitHandler<T = unknown> = (body: T) => Promise<T>;
type WriteManagers = {
  inner: EntityManager;
  outer: EntityManager;
  afterCommit?: AfterCommitHandler;
};
const scope = new AsyncLocalStorage<WriteManagers>();
const committedSideEffects = new WeakSet<HttpException>();
export const Idempotent = (required = false, requireForFields: string[] = []) =>
  SetMetadata(IDEMPOTENCY, { required, requireForFields });
export const writeManager = () => scope.getStore()?.inner;
export const outerWriteManager = () => scope.getStore()?.outer;
export function registerAfterCommit<T>(fn: AfterCommitHandler<T>): void {
  const store = scope.getStore();
  if (!store) throw new Error('registerAfterCommit phải chạy trong phạm vi idempotency.');
  const previous = store.afterCommit;
  store.afterCommit = previous
    ? async (body) => fn((await previous(body)) as T)
    : (fn as AfterCommitHandler);
}
export function commitSideEffect<T extends HttpException>(error: T): T {
  committedSideEffects.add(error);
  return error;
}
export function transactionRepository<T extends ObjectLiteral>(repository: Repository<T>) {
  return writeManager()?.getRepository<T>(repository.target) ?? repository;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a === b ? 0 : 1))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly reflector: Reflector,
    private readonly clock: Clock,
    private readonly rateLimiter: RateLimiter,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const config = this.reflector.get<{ required: boolean; requireForFields: string[] }>(
      IDEMPOTENCY,
      context.getHandler(),
    );
    if (!config) return next.handle();
    const http = context.switchToHttp();
    const request = http.getRequest<AuthedRequest>();
    const response = http.getResponse<Response>();
    const key = request.get('Idempotency-Key')?.toLowerCase();
    const required =
      config.required ||
      config.requireForFields.some((field) => Object.hasOwn(request.body ?? {}, field));
    if (!key && !required) return next.handle();
    if (!key || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key)) {
      throw invalid({ 'Idempotency-Key': ['Vui lòng gửi mã UUID v4 hợp lệ cho thao tác này.'] });
    }
    // Dùng đường dẫn thực tế để mỗi tài nguyên có phạm vi khóa riêng.
    const route = `${request.method} ${request.baseUrl}${request.path}`;
    const accountId = request.user!.id;
    const requestHash = createHash('sha256').update(canonicalJson(request.body)).digest('hex');
    const rate = this.reflector.get<RateLimitRule>(RATE_LIMIT, context.getHandler());
    return defer(async () => {
      const result = await this.database.transaction(async (manager) => {
        // Cùng khóa đợi commit trên mọi tiến trình API; rollback tự giải phóng khóa.
        await this.dialect.acquireTransactionLock(manager, JSON.stringify([accountId, route, key]));
        const now = this.clock.now();
        const [saved] = await manager.query(
          `SELECT "requestHash", "statusCode", "responseBody" FROM idempotency_keys
           WHERE "accountId" = $1 AND route = $2 AND key = $3 AND "expiresAt" > $4`,
          [accountId, route, key, now],
        );
        if (saved) {
          if (saved.requestHash !== requestHash) {
            throw conflict('Mã thao tác đã được dùng với dữ liệu khác.', 'IDEMPOTENCY_KEY_REUSED');
          }
          response.status(saved.statusCode);
          return { body: saved.responseBody };
        }
        if (rate) {
          await this.rateLimiter.hit(
            manager,
            `${rate.scope}:${rate.by === 'ip' ? (request.ip ?? 'unknown') : accountId}`,
            rate.limit,
            rate.windowMs,
            now,
          );
        }
        let body: unknown;
        let committedError: HttpException | undefined;
        let afterCommit: AfterCommitHandler | undefined;
        const store: WriteManagers = { inner: manager, outer: manager };
        try {
          body = await manager.transaction(async (innerManager) => {
            store.inner = innerManager;
            try {
              return await scope.run(store, () => lastValueFrom(next.handle()));
            } catch (error) {
              if (error instanceof HttpException && committedSideEffects.has(error)) {
                committedError = error;
                return null;
              }
              throw error;
            }
          });
          afterCommit = store.afterCommit;
        } catch (error) {
          // Savepoint hoàn tác lệnh lỗi của bất kỳ handler nào; cập nhật hạn và giới hạn
          // đã thực hiện bên ngoài savepoint vẫn được commit trước khi trả lỗi nghiệp vụ.
          if (error instanceof HttpException) return { error };
          throw error;
        }
        if (committedError) return { error: committedError };
        await manager.query(
          `INSERT INTO idempotency_keys (key, "accountId", route, "requestHash", "statusCode", "responseBody", "expiresAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT ("accountId", route, key) DO UPDATE SET "requestHash" = EXCLUDED."requestHash",
             "statusCode" = EXCLUDED."statusCode", "responseBody" = EXCLUDED."responseBody",
             "expiresAt" = EXCLUDED."expiresAt"`,
          [
            key,
            accountId,
            route,
            requestHash,
            response.statusCode,
            JSON.stringify(body ?? null),
            new Date(this.clock.now().getTime() + 24 * HOUR),
          ],
        );
        return { body, afterCommit };
      });
      if (result.error) throw result.error;
      if (!result.afterCommit) return result.body;
      try {
        const finalized = await result.afterCommit(result.body);
        await this.database.query(
          `UPDATE idempotency_keys SET "responseBody" = $4 WHERE "accountId" = $1 AND route = $2 AND key = $3`,
          [accountId, route, key, JSON.stringify(finalized ?? null)],
        );
        return finalized;
      } catch (error) {
        await this.database.query(
          `DELETE FROM idempotency_keys WHERE "accountId" = $1 AND route = $2 AND key = $3`,
          [accountId, route, key],
        );
        throw error;
      }
    });
  }
}
