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

  async hit(
    manager: EntityManager,
    identity: string,
    limit: number,
    windowMs: number,
    now: Date,
  ): Promise<void> {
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
    await repo.save(bucket);
  }
}
