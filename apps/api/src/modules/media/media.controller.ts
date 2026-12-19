import { MINUTE, RateLimited } from '../auth/rate-limit.js';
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
import { CurrentUser, Public } from '../auth/auth.decorators.js';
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
 * Multer giữ cả tệp trong bộ nhớ nên giới hạn phải thấp. 10 MB cao hơn mức 8 MB của nghiệp vụ một chút để
 * tệp 8-10 MB vẫn bị từ chối riêng, báo theo tên (QT-ANH-05); tệp lớn hơn nữa bị multer cắt và trả 413.
 * Tối đa 10 tệp x 10 MB = 100 MB bộ nhớ cho một yêu cầu, và hạn mức 30 lần/10 phút/tài khoản vẫn áp dụng.
 */
export const MULTER_FILE_LIMIT = 10 * 1024 * 1024;
export const imageUpload = (field = 'files') =>
  FilesInterceptor(field, 10, { limits: { fileSize: MULTER_FILE_LIMIT, files: 10 } });

@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @RateLimited({ scope: 'media', limit: 30, windowMs: 10 * MINUTE, by: 'account' })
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
    res.setHeader('Cache-Control', 'private, no-store');
    if (!IMAGE_VARIANTS.includes(variant as ImageVariant)) throw notFound('Không tìm thấy ảnh.');
    const file = await this.media.resolveForRead(id, user);
    const image = await this.media.read(file, variant as ImageVariant);
    if (!image) throw notFound('Không tìm thấy ảnh.');
    res.setHeader(
      'Cache-Control',
      file.visibility === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store',
    );
    res.type('image/webp').send(image);
  }
}
