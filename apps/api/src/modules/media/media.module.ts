import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaFile } from './media.entity.js';
import { DiskImageStore, ImageStore } from './image-store.js';
import { ImageProcessor } from './image-processor.js';
import { MediaService } from './media.service.js';
import { MediaController } from './media.controller.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { S3ImageStore } from './s3-image-store.js';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([MediaFile])],
  providers: [
    ImageProcessor,
    {
      provide: ImageStore,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.objectStorage ? new S3ImageStore(config.objectStorage) : new DiskImageStore(config),
    },
    MediaService,
  ],
  controllers: [MediaController],
  exports: [MediaService, ImageProcessor, ImageStore],
})
export class MediaModule {}
