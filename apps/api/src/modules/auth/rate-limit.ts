import { HttpException, Injectable, SetMetadata } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { RateLimitBucket } from './password-reset.entity.js';
import { hashToken } from './password.js';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const RATE_LIMIT = Symbol('rate-limit');

export interface RateLimitRule {
  scope: string;
  limit: number;
  windowMs: number;
  by: 'ip' | 'account';
}

export const RateLimited = (rule: RateLimitRule) => SetMetadata(RATE_LIMIT, rule);

@Injectable()
export class RateLimiter {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
  ) {}

  consume(rule: RateLimitRule, identity: string): Promise<void> {
    return this.database.transaction((manager) =>
      this.hit(manager, `${rule.scope}:${identity}`, rule.limit, rule.windowMs, this.clock.now()),
    );
  }

  /** Chèn (nếu chưa có) rồi khóa dòng bộ đếm; cửa sổ hết hạn thì đặt lại về 0. */
  private async lockBucket(
    manager: EntityManager,
    identity: string,
    windowMs: number,
    now: Date,
  ): Promise<RateLimitBucket> {
    const repo = manager.getRepository(RateLimitBucket);
    const key = hashToken(identity);
    await repo
      .createQueryBuilder()
      .insert()
      .values({ key, windowStart: now, count: 0 })
      .orIgnore()
      .execute();
    const bucket = await repo.findOneOrFail({
      where: { key },
      lock: { mode: 'pessimistic_write' },
    });
    if (now.getTime() - bucket.windowStart.getTime() >= windowMs) {
      bucket.windowStart = now;
      bucket.count = 0;
    }
    return bucket;
  }

  async hit(
    manager: EntityManager,
    identity: string,
    limit: number,
    windowMs: number,
    now: Date,
  ): Promise<void> {
    const bucket = await this.lockBucket(manager, identity, windowMs, now);
    if (bucket.count >= limit) {
      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.',
        },
        429,
      );
    }
    bucket.count += 1;
    await manager.getRepository(RateLimitBucket).save(bucket);
  }

  /** Đã đủ `limit` lần ghi nhận trong cửa sổ hiện tại chưa. Chỉ đọc, không tăng bộ đếm. */
  async isExhausted(identity: string, limit: number, windowMs: number): Promise<boolean> {
    const bucket = await this.database.getRepository(RateLimitBucket).findOneBy({
      key: hashToken(identity),
    });
    return (
      !!bucket &&
      this.clock.now().getTime() - bucket.windowStart.getTime() < windowMs &&
      bucket.count >= limit
    );
  }

  /** Ghi nhận thêm một lần (ví dụ đăng nhập sai) mà không ném lỗi; cửa sổ cố định tính từ lần đầu. */
  async record(identity: string, windowMs: number, manager?: EntityManager): Promise<void> {
    const run = async (em: EntityManager) => {
      const bucket = await this.lockBucket(em, identity, windowMs, this.clock.now());
      bucket.count += 1;
      await em.getRepository(RateLimitBucket).save(bucket);
    };
    if (manager) await run(manager);
    else await this.database.transaction(run);
  }

  /** Xóa bộ đếm của một định danh (đăng nhập thành công hoặc đặt lại mật khẩu bằng email). */
  async clear(identity: string, manager?: EntityManager): Promise<void> {
    await (manager ?? this.database.manager)
      .getRepository(RateLimitBucket)
      .delete({ key: hashToken(identity) });
  }
}
