import { IMAGE_VARIANTS, type ImageVariant } from './image-store.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Trim } from '../../common/dto.js';
import { notFound } from '../../common/http.js';
import { AllowStatuses, CurrentUser, Public } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaService } from './media.service.js';
import type { UploadedFile } from './media.service.js';

class UploadDto {
  @IsString()
  @MaxLength(32)
  ownerType!: string;

  @IsUUID()
  ownerId!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  alt?: string;
}

class AltDto {
  @Trim()
  @IsString({ message: 'Mô tả ảnh phải là văn bản.' })
  @MaxLength(200, { message: 'Mô tả ảnh tối đa 200 ký tự.' })
  alt!: string;
}

class OrderDto {
  @IsString()
  @MaxLength(32)
  ownerType!: string;

  @IsUUID()
  ownerId!: string;

  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  ids!: string[];
}

/**
 * Giới hạn của multer đặt cao hơn mức 8 MB của nghiệp vụ để từng tệp quá lớn bị từ chối riêng
 * và báo theo tên (QT-ANH-05), thay vì làm hỏng cả lần tải.
 */
export const imageUpload = (field = 'files') =>
  FilesInterceptor(field, 10, { limits: { fileSize: 30 * 1024 * 1024, files: 10 } });

// Chính sách của từng loại ảnh tự kiểm tra trạng thái tài khoản (minh chứng cần Chờ duyệt/Bị từ chối).
@AllowStatuses('pending', 'rejected', 'active')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post()
  @UseInterceptors(imageUpload())
  upload(
    @CurrentUser() user: AuthUser,
    @Body() dto: UploadDto,
    @UploadedFiles() files: UploadedFile[] = [],
  ) {
    return this.media.upload(user, dto.ownerType, dto.ownerId, files, dto.alt);
  }

  @Put('order')
  reorder(@CurrentUser() user: AuthUser, @Body() dto: OrderDto) {
    return this.media.reorder(user, dto.ownerType, dto.ownerId, dto.ids);
  }

  @Patch(':id')
  updateAlt(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AltDto,
  ) {
    return this.media.updateAlt(user, id, dto.alt);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.media.remove(user, id);
  }

  @Public()
  @Get(':id/:variant')
  async serve(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variant') variant: string,
    @Res() res: Response,
    @CurrentUser() user?: AuthUser,
  ) {
    if (!IMAGE_VARIANTS.includes(variant as ImageVariant)) throw notFound('Không tìm thấy ảnh.');
    const file = await this.media.resolveForRead(id, user);
    const path = await this.media.pathOf(file, variant as ImageVariant).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw notFound('Không tìm thấy ảnh.');
      throw error;
    });
    res.setHeader(
      'Cache-Control',
      file.visibility === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store',
    );
    res.type('image/webp');
    await new Promise<void>((resolve, reject) =>
      res.sendFile(path, (error) => (error ? reject(notFound('Không tìm thấy ảnh.')) : resolve())),
    );
  }
}
