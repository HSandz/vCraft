import { MODERATOR_ROLES } from '../auth/admin-roles.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { IsIn, IsOptional, IsInt, Min, Max, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';
import { Trim } from '../../common/dto.js';
import { CurrentUser, FarmAccess, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ReasonDto } from '../auth/auth.dto.js';
import { imageUpload } from '../media/media.controller.js';
import type { UploadedFile } from '../media/media.service.js';
import { TraceabilityService } from './traceability.service.js';
import {
  BatchDto,
  CreateBatchDto,
  CreateMilestoneDto,
  MilestoneDto,
  MyBatchQuery,
  STAGE_SUGGESTIONS,
} from './traceability.dto.js';

class QrQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(128)
  @Max(2048)
  size?: number;

  @IsOptional()
  @IsIn(['1'])
  download?: string;

  @IsOptional()
  @Trim()
  @MaxLength(16)
  t?: string;
}

class AdminBatchQuery {
  @IsOptional()
  @IsIn(['draft', 'published', 'closed', 'revoked'])
  status?: string;

  @IsOptional()
  @Trim()
  @MaxLength(60)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

@Controller('trace')
export class TracePublicController {
  constructor(private readonly trace: TraceabilityService) {}

  /** Trang truy xuất của đúng lô trong địa chỉ; không cần đăng nhập (QT-TX-07). */
  @Public()
  @Get(':code')
  get(@Param('code') code: string) {
    return this.trace.publicTrace(code);
  }
}

@FarmAccess()
@Controller('my/batches')
export class MyBatchesController {
  constructor(private readonly trace: TraceabilityService) {}

  @Get('stage-suggestions')
  suggestions() {
    return STAGE_SUGGESTIONS;
  }

  @Get('board')
  board(@CurrentUser() user: AuthUser, @Query() query: MyBatchQuery) {
    return this.trace.boardMine(user, query);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: MyBatchQuery) {
    return this.trace.listMine(user, { ...query, page: query.page ?? 1 });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBatchDto) {
    return this.trace.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.trace.getMine(user, id);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BatchDto,
  ) {
    return this.trace.update(user, id, dto);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.trace.publish(user, id);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.trace.close(user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.trace.remove(user, id);
  }

  @Get(':id/qr.png')
  async qr(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QrQuery,
    @Res() res: Response,
  ) {
    const { png, code } = await this.trace.qrFor(user, id, query.size ?? 512);
    res.type('image/png');
    res.setHeader('Cache-Control', 'private, max-age=300');
    if (query.download)
      res.setHeader('Content-Disposition', `attachment; filename="qr-${code}.png"`);
    res.send(png);
  }

  @Post(':id/milestones')
  @UseInterceptors(imageUpload())
  addMilestone(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateMilestoneDto,
    @UploadedFiles() files: UploadedFile[] = [],
  ) {
    return this.trace.addMilestone(user, id, dto, files);
  }

  @Put(':id/milestones/:milestoneId')
  updateMilestone(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: MilestoneDto,
  ) {
    return this.trace.updateMilestone(user, id, milestoneId, dto);
  }

  @Delete(':id/milestones/:milestoneId')
  @HttpCode(204)
  async removeMilestone(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
  ) {
    await this.trace.removeMilestone(user, id, milestoneId);
  }
}

@Roles(...MODERATOR_ROLES)
@Controller('admin/batches')
export class AdminBatchesController {
  constructor(private readonly trace: TraceabilityService) {}

  @Get()
  list(@Query() query: AdminBatchQuery) {
    return this.trace.listForAdmin({ ...query, page: query.page ?? 1 });
  }

  @Post(':id/revoke')
  @HttpCode(200)
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.trace.revoke(id, admin.id, dto.reason);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser) {
    return this.trace.restore(id, admin.id);
  }
}
