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
} from '@nestjs/common';
import { IsOptional, MaxLength } from 'class-validator';
import { Trim } from '../../common/dto.js';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import {
  LandmarkDto,
  LandmarkVersionDto,
  LocationDto,
  UpdateLandmarkDto,
  VisitDto,
} from './village-map.dto.js';
import { LandmarksService } from './landmarks.service.js';
import { VillageMapService } from './village-map.service.js';

class PinQuery {
  @IsOptional()
  @Trim()
  @MaxLength(80)
  category?: string;
}

@Controller()
export class VillageMapController {
  constructor(
    private readonly map: VillageMapService,
    private readonly landmarks: LandmarksService,
  ) {}

  @Public()
  @Get('map/artisans')
  pins(@Query() query: PinQuery) {
    return this.map.pins(query.category);
  }

  /** Điểm chung của làng đang Hiển thị (QT-BD-10). */
  @Public()
  @Get('map/landmarks')
  publicLandmarks() {
    return this.landmarks.publicList();
  }

  @Roles('admin')
  @Get('admin/landmarks')
  adminLandmarks() {
    return this.landmarks.adminList();
  }

  @Roles('admin')
  @Post('admin/landmarks')
  createLandmark(@CurrentUser() user: AuthUser, @Body() dto: LandmarkDto) {
    return this.landmarks.create(user, dto);
  }

  @Roles('admin')
  @Put('admin/landmarks/:id')
  updateLandmark(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLandmarkDto,
  ) {
    return this.landmarks.update(user, id, dto);
  }

  @Roles('admin')
  @Post('admin/landmarks/:id/hide')
  @HttpCode(200)
  hideLandmark(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LandmarkVersionDto,
  ) {
    return this.landmarks.setStatus(user, id, dto.version, 'hidden');
  }

  @Roles('admin')
  @Post('admin/landmarks/:id/show')
  @HttpCode(200)
  showLandmark(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LandmarkVersionDto,
  ) {
    return this.landmarks.setStatus(user, id, dto.version, 'visible');
  }

  @Roles('admin')
  @Delete('admin/landmarks/:id')
  @HttpCode(204)
  async removeLandmark(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LandmarkVersionDto) {
    await this.landmarks.remove(id, dto.version);
  }

  @Roles('artisan')
  @Put('artisans/me/location')
  location(@CurrentUser() user: AuthUser, @Body() dto: LocationDto) {
    return this.map.setLocation(user, dto);
  }

  @Roles('artisan')
  @Put('artisans/me/visit')
  visit(@CurrentUser() user: AuthUser, @Body() dto: VisitDto) {
    return this.map.setVisit(user, dto);
  }
}
