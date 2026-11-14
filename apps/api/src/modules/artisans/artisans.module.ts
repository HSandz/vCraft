import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { MediaFile } from '../media/media.entity.js';
import { FlowerCategory } from '../catalog/catalog.entities.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { Certificate } from './certificate.entity.js';
import { ArtisansAdminController, ArtisansController } from './artisans.controller.js';
import { ArtisansService } from './artisans.service.js';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([ArtisanProfile, Certificate, FlowerCategory, MediaFile]),
  ],
  providers: [ArtisansService],
  controllers: [ArtisansController, ArtisansAdminController],
  exports: [ArtisansService, TypeOrmModule],
})
export class ArtisansModule {}
