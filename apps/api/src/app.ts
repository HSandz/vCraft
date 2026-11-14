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
import { HealthController } from './infrastructure/health.controller.js';

@Module({})
class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({ ...databaseOptions(config.databaseUrl), retryAttempts: 1 }),
        TypeOrmModule.forFeature([ApplicationMetadata]),
      ],
      controllers: [HealthController],
    };
  }
}

export async function createApp(config: AppConfig) {
  const app = await NestFactory.create(AppModule.register(config), {
    logger: config.nodeEnv === 'test' ? false : ['log', 'warn', 'error'],
  });
  app.setGlobalPrefix('api');
  app.use(helmet());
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
    // Exclude API paths so Nest handles their routes and JSON errors.
    app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) return next();
      return express.static(webRoot, { index: false })(req, res, () => {
        if (req.method === 'GET' && req.accepts('html') && !req.path.startsWith('/assets/')) {
          res.sendFile(index);
        } else {
          next();
        }
      });
    });
  }
  await app.init();
  return app;
}
