import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { TourismModule } from './modules/tourism/tourism.module.js';
import { RetailModule } from './modules/retail/retail.module.js';
import { MessagingModule } from './modules/messaging/messaging.module.js';
import { BackgroundModule } from './modules/operations/background.module.js';
import { IdempotencyInterceptor } from './modules/operations/idempotency.js';
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { webStatic } from './infrastructure/web-static.js';
import type { AppConfig } from './config.js';
import { ApiExceptionFilter, validationPipe } from './common/http.js';
import { ApplicationMetadata } from './database/metadata.entity.js';
import { databaseOptions } from './database/options.js';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { HealthController } from './infrastructure/health.controller.js';
import { MetricsController } from './infrastructure/metrics.controller.js';
import { ObservabilityService } from './infrastructure/observability.service.js';
import { OpenApiController } from './infrastructure/openapi.js';
import { createRequestContextMiddleware } from './infrastructure/request-context.middleware.js';
import { CommonModule } from './common/common.module.js';
import { DatabaseDialectModule } from './database/dialect/dialect.module.js';
import type { Clock } from './common/clock.js';
import type { MailTransport } from './modules/auth/mailer.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AuthGuard } from './modules/auth/auth.guard.js';
import { MediaModule } from './modules/media/media.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { ArtisansModule } from './modules/artisans/artisans.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { TraceabilityModule } from './modules/traceability/traceability.module.js';
import { QuotationsModule } from './modules/quotations/quotations.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { VillageMapModule } from './modules/village-map/village-map.module.js';
import { CommunityModule } from './modules/community/community.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';

export interface AppOptions {
  /** Đồng hồ thay thế, dùng trong kiểm thử trạng thái phụ thuộc thời gian (KT-08). */
  clock?: Clock;
  /** Bộ gửi thư thay thế, dùng trong kiểm thử để đọc thư đặt lại mật khẩu mà không cần máy chủ SMTP. */
  mailTransport?: MailTransport;
}

@Module({})
class AppModule {
  static register(config: AppConfig, options: AppOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({ ...databaseOptions(config.databaseUrl), retryAttempts: 1 }),
        TypeOrmModule.forFeature([ApplicationMetadata]),
        DatabaseDialectModule,
        CommonModule.register(config, options.clock, options.mailTransport),
        AuthModule,
        MediaModule,
        NotificationsModule,
        ArtisansModule,
        CatalogModule,
        TraceabilityModule,
        QuotationsModule,
        OrdersModule,
        VillageMapModule,
        CommunityModule,
        ReviewsModule,
        MessagingModule,
        RetailModule,
        TourismModule,
        AnalyticsModule,
        BackgroundModule,
      ],
      controllers: [HealthController, MetricsController, OpenApiController],
      // Mọi endpoint yêu cầu đăng nhập trừ khi đánh dấu @Public() (KT-04).
      providers: [
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
      ],
    };
  }
}

export async function createApp(config: AppConfig, options: AppOptions = {}) {
  const app = await NestFactory.create(AppModule.register(config, options), {
    logger: config.nodeEnv === 'test' ? false : ['log', 'warn', 'error'],
  });
  app.use(createRequestContextMiddleware(config, app.get(ObservabilityService)));
  app.setGlobalPrefix('api');
  // Phía sau proxy (Render, Cloudflare) `req.ip` chỉ đúng khi biết số lớp proxy tin cậy; không đoán mặc định.
  if (config.trustProxyHops > 0) {
    app.getHttpAdapter().getInstance().set('trust proxy', config.trustProxyHops);
  }
  // CSP mặc định của Helmet, chỉ mở thêm nguồn ảnh nền bản đồ OpenStreetMap (MAP-01) và ảnh QR chuyển khoản của SePay.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://tile.openstreetmap.org',
            'https://qr.sepay.vn',
          ],
        },
      },
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalPipes(validationPipe());
  app.enableShutdownHooks();
  if (config.nodeEnv === 'production') {
    const webRoot = fileURLToPath(new URL('../../web/dist/', import.meta.url));
    const index = `${webRoot}index.html`;
    if (!existsSync(index)) {
      await app.close();
      throw new Error('Thiếu bản build web. Chạy npm run build trước khi khởi động.');
    }
    app.use(webStatic(webRoot));
  }
  await app.init();
  return app;
}
