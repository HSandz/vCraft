import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmStaff } from '../artisans/farm-staff.entity.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { FarmMetrics, Review } from './review.entities.js';
import { FarmMetricsService } from './farm-metrics.service.js';
import { ReviewsService } from './reviews.service.js';
import { ReviewsController } from './reviews.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FarmMetrics,
      Review,
      Allocation,
      Order,
      QuotationRequest,
      ArtisanProfile,
      FarmStaff,
      Account,
    ]),
  ],
  providers: [FarmMetricsService, ReviewsService],
  controllers: [ReviewsController],
  exports: [FarmMetricsService, ReviewsService, TypeOrmModule],
})
export class ReviewsModule {}
