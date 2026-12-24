import { NotificationOutboxService } from '../notifications/notification-outbox.service.js';
import { TourismModule } from '../tourism/tourism.module.js';
import { TourismService } from '../tourism/tourism.service.js';
import { RetailDisputeService } from '../retail/retail-disputes.service.js';
import { RetailService } from '../retail/retail.service.js';
import { RetailModule } from '../retail/retail.module.js';
import { DisputesModule } from '../disputes/disputes.module.js';
import { DisputesService } from '../disputes/disputes.service.js';
import { LogisticsModule } from '../logistics/logistics.module.js';
import { FulfillmentService } from '../orders/fulfillment.service.js';
import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { LessThan, LessThanOrEqual, type DataSource } from 'typeorm';
import { BACKGROUND_AUTOSTART } from '../../common/tokens.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { Clock } from '../../common/clock.js';
import { ObservabilityService } from '../../infrastructure/observability.service.js';
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS } from '../auth/auth.types.js';
import { EmailVerificationToken } from '../auth/auth-extras.entities.js';
import { PasswordResetToken, RateLimitBucket } from '../auth/password-reset.entity.js';
import { HOUR, MINUTE } from '../auth/rate-limit.js';
import { Session } from '../auth/session.entity.js';
import { IdempotencyKey } from './idempotency.entity.js';
import { MediaModule } from '../media/media.module.js';
import { MediaService } from '../media/media.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ReallocationsService } from '../orders/reallocations.service.js';
import { QuotationsModule } from '../quotations/quotations.module.js';
import { RequestLocker } from '../quotations/request-locker.js';

/** Khóa logic của các lượt quét nền (xem `DatabaseDialect.tryAcquireTransactionLock`). */
const BACKGROUND_LOCK_KEY = 'vbloom:background-jobs';
const MEDIA_GC_INTERVAL = HOUR;

@Injectable()
export class BackgroundJobs implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BackgroundJobs.name);
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<void>;
  private delivering?: Promise<void>;
  private lastMaintenance: number | null = null;
  private lastMediaGc: number | null = null;

  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
    private readonly requests: RequestLocker,
    private readonly reallocations: ReallocationsService,
    private readonly media: MediaService,
    private readonly disputes: DisputesService,
    private readonly fulfillment: FulfillmentService,
    private readonly retail: RetailService,
    private readonly retailDisputes: RetailDisputeService,
    private readonly tourism: TourismService,
    private readonly outbox: NotificationOutboxService,
    private readonly observability: ObservabilityService,
    @Inject(BACKGROUND_AUTOSTART) private readonly autostart: boolean,
  ) {}

  private async trackJob(job: string, task: () => Promise<unknown>): Promise<void> {
    try {
      await task();
    } catch (error) {
      this.observability.recordJobFailure(job);
      this.logger.error(`Tác vụ nền "${job}" thất bại.`, error);
    }
  }

  onApplicationBootstrap(): void {
    if (!this.autostart) return;
    // Gửi thông báo chạy riêng: SMTP hay webhook chậm không được hoãn các tác vụ hết hạn.
    this.timer = setInterval(() => {
      this.active ??= this.sweep()
        .catch((error: unknown) => {
          this.logger.error('Tác vụ nền thất bại.', error);
        })
        .finally(() => {
          this.active = undefined;
        });
      this.delivering ??= this.deliver().finally(() => {
        this.delivering = undefined;
      });
    }, 5_000);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await Promise.all([this.active, this.delivering]);
  }

  async runOnce(options: { maintenance?: boolean } = {}): Promise<void> {
    await this.sweep(options);
    await this.deliver();
  }

  /** `processDue` tự giữ việc bằng `SKIP LOCKED` và lease nên không cần khóa tư vấn. */
  private deliver(): Promise<void> {
    return this.trackJob('outbox', () => this.outbox.processDue());
  }

  private async sweep({ maintenance = false } = {}): Promise<void> {
    const runner = this.database.createQueryRunner();
    await runner.connect();
    try {
      await runner.startTransaction();
      // Chỉ một tiến trình API chạy các lượt quét mỗi nhịp; khóa tự nhả khi giao dịch này kết thúc.
      if (await this.dialect.tryAcquireTransactionLock(runner, BACKGROUND_LOCK_KEY)) {
        await this.trackJob('requests', () => this.requests.sweep());
        await this.trackJob('reallocations', () => this.reallocations.sweep());
        await this.trackJob('disputes', () => this.disputes.sweep());
        await this.trackJob('fulfillment', () => this.fulfillment.sweep());
        await this.trackJob('retail', () => this.retail.sweep());
        await this.trackJob('retail_disputes', () => this.retailDisputes.sweep());
        await this.trackJob('tourism', () => this.tourism.sweep());
        const now = this.clock.now();
        if (
          maintenance ||
          this.lastMaintenance === null ||
          now.getTime() - this.lastMaintenance >= MINUTE
        ) {
          await this.trackJob('prune', () => this.prune(now));
          this.lastMaintenance = now.getTime();
        }
        // Dọn ảnh phải duyệt cả kho ảnh nên chạy thưa hơn; ảnh mồ côi vốn chỉ bị xóa sau 24 giờ.
        if (
          maintenance ||
          this.lastMediaGc === null ||
          now.getTime() - this.lastMediaGc >= MEDIA_GC_INTERVAL
        ) {
          await this.trackJob('media_gc', () => this.media.collectGarbage());
          this.lastMediaGc = now.getTime();
        }
      }
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  }

  private async prune(now: Date): Promise<void> {
    await this.database.transaction(async (manager) => {
      await manager.delete(Session, {
        lastActiveAt: LessThan(new Date(now.getTime() - SESSION_IDLE_MS)),
      });
      await manager.delete(Session, {
        createdAt: LessThan(new Date(now.getTime() - SESSION_ABSOLUTE_MS)),
      });
      await manager.delete(PasswordResetToken, { expiresAt: LessThan(now) });
      await manager.delete(RateLimitBucket, {
        windowStart: LessThan(new Date(now.getTime() - 24 * HOUR)),
      });
      await manager.delete(EmailVerificationToken, { expiresAt: LessThanOrEqual(now) });
      await manager.delete(IdempotencyKey, { expiresAt: LessThanOrEqual(now) });
    });
  }
}

@Module({
  imports: [
    QuotationsModule,
    OrdersModule,
    MediaModule,
    LogisticsModule,
    DisputesModule,
    RetailModule,
    TourismModule,
  ],
  providers: [BackgroundJobs],
  exports: [BackgroundJobs],
})
export class BackgroundModule {}
