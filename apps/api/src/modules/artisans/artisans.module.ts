import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../auth/account.entity.js';
import { AuthModule } from '../auth/auth.module.js';
import { MediaFile } from '../media/media.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { Batch, Milestone } from '../traceability/traceability.entities.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { Certificate } from './certificate.entity.js';
import { FarmChangeRequest } from './farm-change-request.entity.js';
import { FarmStaff } from './farm-staff.entity.js';
import { ArtisansAdminController, ArtisansController } from './artisans.controller.js';
import { ArtisansService } from './artisans.service.js';

@Module({
  imports: [
    AuthModule,
    ReviewsModule,
    TypeOrmModule.forFeature([
      ArtisanProfile,
      Certificate,
      FarmChangeRequest,
      FarmStaff,
      FlowerCategory,
      MediaFile,
      Product,
      Batch,
      Milestone,
      Account,
    ]),
  ],
  providers: [ArtisansService],
  controllers: [ArtisansController, ArtisansAdminController],
  exports: [ArtisansService, TypeOrmModule],
})
export class ArtisansModule {}
