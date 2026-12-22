import { Module } from '@nestjs/common';
import { AdminWorkController } from './admin-work.controller.js';
import { AdminWorkService } from './admin-work.service.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';

@Module({
  controllers: [AdminWorkController, AnalyticsController],
  providers: [AdminWorkService, AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
