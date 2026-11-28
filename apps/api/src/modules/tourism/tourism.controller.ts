import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import {
  BookTourDto,
  CancelTourDto,
  CheckInTourDto,
  CreateExperienceDto,
  CreateSlotDto,
  TourExperienceQuery,
  UpdateExperienceDto,
  UpdateSlotDto,
} from './tourism.dto.js';
import { TourismService } from './tourism.service.js';

@Controller()
export class TourismController {
  constructor(private readonly tourism: TourismService) {}

  @Public()
  @Get('tour-experiences')
  listPublic(@Query() query: TourExperienceQuery) {
    return this.tourism.listPublic(query);
  }

  @Public()
  @Get('tour-experiences/:id')
  detailPublic(@Param('id') id: string) {
    return this.tourism.detailPublic(id);
  }

  @Roles('artisan', 'artisan_staff')
  @Get('my/tour-experiences')
  listMine(@CurrentUser() user: AuthUser) {
    return this.tourism.listMine(user);
  }

  @Roles('artisan')
  @Post('my/tour-experiences')
  createExperience(@CurrentUser() user: AuthUser, @Body() dto: CreateExperienceDto) {
    return this.tourism.createExperience(user, dto);
  }

  @Roles('artisan')
  @Put('my/tour-experiences/:id')
  updateExperience(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExperienceDto,
  ) {
    return this.tourism.updateExperience(user, id, dto);
  }

  @Roles('artisan')
  @Post('my/tour-experiences/:id/slots')
  createSlot(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSlotDto,
  ) {
    return this.tourism.createSlot(user, id, dto);
  }

  @Roles('artisan')
  @Put('my/tour-slots/:slotId')
  updateSlot(
    @CurrentUser() user: AuthUser,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: UpdateSlotDto,
  ) {
    return this.tourism.updateSlot(user, slotId, dto);
  }

  @Roles('buyer')
  @Idempotent(true)
  @Post('tour-slots/:slotId/bookings')
  book(
    @CurrentUser() user: AuthUser,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: BookTourDto,
    @Ip() ip: string,
  ) {
    return this.tourism.book(user, slotId, dto, ip);
  }

  @Roles('buyer')
  @Get('tour-bookings')
  listMineBookings(@CurrentUser() user: AuthUser) {
    return this.tourism.listMineBookings(user);
  }

  @Roles('buyer', 'artisan', 'artisan_staff')
  @Get('tour-bookings/:code')
  detail(@CurrentUser() user: AuthUser, @Param('code') code: string) {
    return this.tourism.detail(user, code.toUpperCase());
  }

  @Roles('buyer')
  @Idempotent(true)
  @Post('tour-bookings/:code/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: CancelTourDto) {
    return this.tourism.cancel(user, code.toUpperCase(), dto);
  }

  @Roles('artisan', 'artisan_staff')
  @Idempotent(true)
  @Post('tour-bookings/:code/check-in')
  @HttpCode(200)
  checkIn(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: CheckInTourDto) {
    return this.tourism.checkIn(user, code.toUpperCase(), dto);
  }
}
