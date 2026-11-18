import 'reflect-metadata';
import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import type { AppConfig } from './config.js';
import { ApiExceptionFilter, validationPipe } from './common/http.js';
import { ApplicationMetadata } from './database/metadata.entity.js';
import { databaseOptions } from './database/options.js';
import { APP_GUARD } from '@nestjs/core';
import { HealthController } from './infrastructure/health.controller.js';
import { CommonModule } from './common/common.module.js';
import type { Clock } from './common/clock.js';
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

export interface AppOptions {
  /** Đồng hồ thay thế, dùng trong kiểm thử trạng thái phụ thuộc thời gian (KT-08). */
  clock?: Clock;
}

@Module({})
class AppModule {
  static register(config: AppConfig, options: AppOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({ ...databaseOptions(config.databaseUrl), retryAttempts: 1 }),
        TypeOrmModule.forFeature([ApplicationMetadata]),
        CommonModule.register(config, options.clock),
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
      ],
      controllers: [HealthController],
      // Mọi endpoint yêu cầu đăng nhập trừ khi đánh dấu @Public() (KT-04).
      providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
    };
  }
}

export async function createApp(config: AppConfig, options: AppOptions = {}) {
  const app = await NestFactory.create(AppModule.register(config, options), {
    logger: config.nodeEnv === 'test' ? false : ['log', 'warn', 'error'],
  });
  app.setGlobalPrefix('api');
  // CSP mặc định của Helmet, chỉ mở thêm nguồn ảnh nền bản đồ OpenStreetMap (MAP-01).
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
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
    const home = `${webRoot}home.html`;
    if (!existsSync(index)) {
      await app.close();
      throw new Error('Thiếu bản build web. Chạy npm run build trước khi khởi động.');
    }
    // Exclude API paths so Nest handles their routes and JSON errors.
    app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) return next();
      return express.static(webRoot, { index: false })(req, res, () => {
        if (req.method === 'GET' && req.accepts('html') && !req.path.startsWith('/assets/')) {
          res.sendFile(req.path === '/' && existsSync(home) ? home : index);
        } else {
          next();
        }
      });
    });
  }
  await app.init();
  return app;
}
