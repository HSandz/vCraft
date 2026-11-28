import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NewsPost } from './news.entity.js';
import { AdminNewsController, NewsController } from './community.controller.js';
import { CommunityService } from './community.service.js';
import { AdminPriceBoardController, PriceBoardController } from './price-board.controller.js';
import { PriceBoardService } from './price-board.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([NewsPost])],
  providers: [CommunityService, PriceBoardService],
  controllers: [
    NewsController,
    AdminNewsController,
    PriceBoardController,
    AdminPriceBoardController,
  ],
})
export class CommunityModule {}
