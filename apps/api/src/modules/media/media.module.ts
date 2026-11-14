import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaFile } from './media.entity.js';
import { DiskImageStore, ImageStore } from './image-store.js';
import { ImageProcessor } from './image-processor.js';
import { MediaService } from './media.service.js';
import { MediaController } from './media.controller.js';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([MediaFile])],
  providers: [ImageProcessor, { provide: ImageStore, useClass: DiskImageStore }, MediaService],
  controllers: [MediaController],
  exports: [MediaService, ImageProcessor, ImageStore],
})
export class MediaModule {}
