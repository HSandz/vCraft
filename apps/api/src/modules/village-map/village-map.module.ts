import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { ArtisansModule } from '../artisans/artisans.module.js';
import { FlowerCategory } from '../catalog/catalog.entities.js';
import { LandmarksService } from './landmarks.service.js';
import { VillageLandmark } from './landmark.entity.js';
import { VillageMapController } from './village-map.controller.js';
import { VillageMapService } from './village-map.service.js';

@Module({
  imports: [
    ArtisansModule,
    TypeOrmModule.forFeature([ArtisanProfile, FlowerCategory, VillageLandmark]),
  ],
  providers: [VillageMapService, LandmarksService],
  controllers: [VillageMapController],
})
export class VillageMapModule {}
