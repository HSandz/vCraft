import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Certificate } from '../artisans/certificate.entity.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { Product } from '../catalog/catalog.entities.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { Batch, Milestone } from './traceability.entities.js';
import { TraceabilityService } from './traceability.service.js';
import {
  AdminBatchesController,
  MyBatchesController,
  TracePublicController,
} from './traceability.controller.js';

@Module({
  imports: [
    CatalogModule,
    ReviewsModule,
    TypeOrmModule.forFeature([Batch, Milestone, Product, ArtisanProfile, Certificate, Account]),
  ],
  providers: [TraceabilityService],
  controllers: [TracePublicController, MyBatchesController, AdminBatchesController],
  exports: [TraceabilityService],
})
export class TraceabilityModule {}
