import { Mailer } from '../modules/auth/mailer.js';
import { ObservabilityService } from '../infrastructure/observability.service.js';
import { RateLimiter } from '../modules/auth/rate-limit.js';
import { Global, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { AppConfig } from '../config.js';
import { Clock, SystemClock } from './clock.js';
import { HistoryService, StatusHistory } from './history.js';
import { createTransport } from 'nodemailer';
import { APP_CONFIG, BACKGROUND_AUTOSTART, MAIL_TRANSPORT } from './tokens.js';
import type { MailTransport } from '../modules/auth/mailer.js';

@Global()
@Module({})
export class CommonModule {
  static register(config: AppConfig, clock?: Clock, mailTransport?: MailTransport): DynamicModule {
    // Kiểm thử đưa vào bộ gửi thư giả; còn lại chỉ tạo kết nối SMTP khi đã cấu hình, nếu không là null.
    const transport: MailTransport | null =
      mailTransport ??
      (config.smtp
        ? createTransport({
            host: config.smtp.host,
            port: config.smtp.port,
            secure: config.smtp.secure,
            auth: config.smtp.user
              ? { user: config.smtp.user, pass: config.smtp.password }
              : undefined,
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 20_000,
          })
        : null);
    return {
      module: CommonModule,
      imports: [TypeOrmModule.forFeature([StatusHistory])],
      providers: [
        { provide: BACKGROUND_AUTOSTART, useValue: !clock && config.nodeEnv !== 'test' },
        { provide: APP_CONFIG, useValue: config },
        { provide: Clock, useValue: clock ?? new SystemClock() },
        { provide: MAIL_TRANSPORT, useValue: transport },
        HistoryService,
        Mailer,
        ObservabilityService,
        RateLimiter,
      ],
      exports: [
        APP_CONFIG,
        BACKGROUND_AUTOSTART,
        Clock,
        HistoryService,
        MAIL_TRANSPORT,
        Mailer,
        ObservabilityService,
        RateLimiter,
      ],
    };
  }
}
