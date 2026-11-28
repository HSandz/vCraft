import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notification } from './notification.entity.js';
import { NotificationOutboxService } from './notification-outbox.service.js';
import { NotificationStreamService } from './notification-stream.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { ZaloSmsAdapter } from './zalo-sms.adapter.js';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Notification])],
  providers: [
    NotificationsService,
    NotificationOutboxService,
    NotificationStreamService,
    ZaloSmsAdapter,
  ],
  controllers: [NotificationsController],
  exports: [NotificationsService, NotificationOutboxService, ZaloSmsAdapter],
})
export class NotificationsModule {}
