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
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, FarmAccess, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import {
  BookTourDto,
  CancelSlotDto,
  CancelTourDto,
  CheckInTourDto,
  CreateExperienceDto,
  CreateSlotDto,
  ReportTourDto,
  ResolveTourReportDto,
  TourExperienceQuery,
  TourReportQuery,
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

  @FarmAccess()
  @Get('my/tour-experiences')
  listMine(@CurrentUser() user: AuthUser) {
    return this.tourism.listMine(user);
  }

  @FarmAccess({ owner: true })
  @Post('my/tour-experiences')
  createExperience(@CurrentUser() user: AuthUser, @Body() dto: CreateExperienceDto) {
    return this.tourism.createExperience(user, dto);
  }

  @FarmAccess({ owner: true })
  @Put('my/tour-experiences/:id')
  updateExperience(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExperienceDto,
  ) {
    return this.tourism.updateExperience(user, id, dto);
  }

  @FarmAccess({ owner: true })
  @Post('my/tour-experiences/:id/slots')
  createSlot(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSlotDto,
  ) {
    return this.tourism.createSlot(user, id, dto);
  }

  @FarmAccess({ owner: true })
  @Put('my/tour-slots/:slotId')
  updateSlot(
    @CurrentUser() user: AuthUser,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: UpdateSlotDto,
  ) {
    return this.tourism.updateSlot(user, slotId, dto);
  }

  @FarmAccess({ owner: true })
  @Idempotent(true)
  @Post('tour-slots/:slotId/cancel')
  @HttpCode(200)
  cancelSlot(
    @CurrentUser() user: AuthUser,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: CancelSlotDto,
  ) {
    return this.tourism.cancelSlot(user, slotId, dto);
  }

  @Roles('member')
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

  @Roles('member')
  @Get('tour-bookings')
  listMineBookings(@CurrentUser() user: AuthUser) {
    return this.tourism.listMineBookings(user);
  }

  @Roles('member')
  @Get('tour-bookings/:code')
  detail(@CurrentUser() user: AuthUser, @Param('code') code: string) {
    return this.tourism.detail(user, code.toUpperCase());
  }

  @Roles('member')
  @Idempotent(true)
  @Post('tour-bookings/:code/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: CancelTourDto) {
    return this.tourism.cancel(user, code.toUpperCase(), dto);
  }

  @Roles('member')
  @Idempotent(true)
  @Post('tour-bookings/:code/report')
  @HttpCode(200)
  report(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: ReportTourDto) {
    return this.tourism.report(user, code.toUpperCase(), dto);
  }

  @Roles(...COORDINATOR_ROLES)
  @Get('admin/tour-bookings/reports')
  listReports(@Query() query: TourReportQuery) {
    return this.tourism.listReports(query.status ?? 'open', query.page ?? 1);
  }

  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  @Post('admin/tour-bookings/:id/resolve')
  @HttpCode(200)
  resolveReport(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveTourReportDto,
  ) {
    return this.tourism.resolveReport(user, id, dto);
  }

  @FarmAccess()
  @Idempotent(true)
  @Post('tour-bookings/:code/check-in')
  @HttpCode(200)
  checkIn(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: CheckInTourDto) {
    return this.tourism.checkIn(user, code.toUpperCase(), dto);
  }
}
