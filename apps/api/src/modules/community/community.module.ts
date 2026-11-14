import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NewsPost } from './news.entity.js';
import { AdminNewsController, NewsController } from './community.controller.js';
import { CommunityService } from './community.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([NewsPost])],
  providers: [CommunityService],
  controllers: [NewsController, AdminNewsController],
})
export class CommunityModule {}
