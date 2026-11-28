import { Module } from '@nestjs/common';
import { InboxStreamService } from './inbox-stream.service.js';
import { MessagingController } from './messaging.controller.js';
import { MessagingService } from './messaging.service.js';

@Module({
  controllers: [MessagingController],
  providers: [MessagingService, InboxStreamService],
})
export class MessagingModule {}
