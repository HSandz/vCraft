import { MODERATOR_ROLES } from '../auth/admin-roles.js';
import { HOUR, RateLimited } from '../auth/rate-limit.js';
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
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AllowStatuses, CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { imageUpload } from '../media/media.controller.js';
import type { UploadedFile } from '../media/media.service.js';
import { ArtisansService } from './artisans.service.js';
import {
  AdminChangeRequestQuery,
  AdminListQuery,
  CertificateDto,
  CreateFarmStaffDto,
  PublicListQuery,
  ArtisanOptionsQuery,
  RegisterArtisanDto,
  RejectDto,
  UpdateBankDto,
  UpdatePublicProfileDto,
  UpdateRegistrationDto,
  VersionDto,
} from './artisans.dto.js';

@Controller('artisans')
export class ArtisansController {
  constructor(private readonly artisans: ArtisansService) {}

  /** Đăng ký nhà vườn kèm 1–5 ảnh minh chứng trong một lần (QĐ-09). */
  @Public()
  @RateLimited({ scope: 'artisan-register', limit: 5, windowMs: HOUR, by: 'ip' })
  @Post('register')
  @UseInterceptors(imageUpload())
  register(@Body() dto: RegisterArtisanDto, @UploadedFiles() files: UploadedFile[] = []) {
    return this.artisans.register(dto, files);
  }

  @Public()
  @Get()
  list(@Query() query: PublicListQuery) {
    return this.artisans.listPublic({
      q: query.q,
      category: query.category,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 12,
    });
  }

  @Public()
  @Get('options')
  options(@Query() query: ArtisanOptionsQuery) {
    return this.artisans.options(query.q);
  }

  // Nhóm endpoint "phần đăng ký" mở cho Chờ duyệt và Bị từ chối (KT-04).
  @Roles('artisan')
  @AllowStatuses('pending', 'rejected', 'active')
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.artisans.getMine(user);
  }

  @Roles('artisan')
  @AllowStatuses('pending', 'rejected')
  @Put('me/registration')
  updateRegistration(@CurrentUser() user: AuthUser, @Body() dto: UpdateRegistrationDto) {
    return this.artisans.updateRegistration(user, dto);
  }

  @Roles('artisan')
  @AllowStatuses('rejected')
  @Post('me/resubmit')
  @HttpCode(200)
  resubmit(@CurrentUser() user: AuthUser) {
    return this.artisans.resubmit(user);
  }

  // Phần công khai & nhạy cảm: chỉ chủ hộ (artisan) đang Hoạt động; nhân viên vườn bị chặn 403.
  @Roles('artisan')
  @Put('me/public')
  updatePublic(@CurrentUser() user: AuthUser, @Body() dto: UpdatePublicProfileDto) {
    return this.artisans.updatePublic(user, dto);
  }

  @Roles('artisan')
  @Put('me/bank')
  updateBank(@CurrentUser() user: AuthUser, @Body() dto: UpdateBankDto) {
    return this.artisans.updateBank(user, dto);
  }

  @Roles('artisan')
  @Get('me/staff')
  listStaff(@CurrentUser() user: AuthUser) {
    return this.artisans.listStaff(user);
  }

  @Roles('artisan')
  @Post('me/staff')
  addStaff(@CurrentUser() user: AuthUser, @Body() dto: CreateFarmStaffDto) {
    return this.artisans.addStaff(user, dto);
  }

  @Roles('artisan')
  @Delete('me/staff/:staffId')
  @HttpCode(204)
  async revokeStaff(
    @CurrentUser() user: AuthUser,
    @Param('staffId', ParseUUIDPipe) staffId: string,
  ) {
    await this.artisans.revokeStaff(user, staffId);
  }

  @Roles('artisan')
  @Post('me/certificates')
  addCertificate(@CurrentUser() user: AuthUser, @Body() dto: CertificateDto) {
    return this.artisans.addCertificate(user, dto);
  }

  @Roles('artisan')
  @Put('me/certificates/:id')
  updateCertificate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CertificateDto,
  ) {
    return this.artisans.updateCertificate(user, id, dto);
  }

  @Roles('artisan')
  @Delete('me/certificates/:id')
  @HttpCode(204)
  async removeCertificate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.artisans.removeCertificate(user, id);
  }

  @Public()
  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.artisans.detailPublic(slug);
  }
}

@Roles(...MODERATOR_ROLES)
@Controller('admin/artisans')
export class ArtisansAdminController {
  constructor(private readonly artisans: ArtisansService) {}

  @Get()
  list(@Query() query: AdminListQuery) {
    return this.artisans.listForAdmin({
      status: query.status,
      q: query.q,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Get('change-requests')
  listChangeRequests(@Query() query: AdminChangeRequestQuery) {
    return this.artisans.listChangeRequests({
      status: query.status ?? 'pending',
      page: query.page ?? 1,
    });
  }

  @Post('change-requests/:id/approve')
  @HttpCode(200)
  approveChangeRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.artisans.decideChangeRequest(id, admin.id, dto.version, { approve: true });
  }

  @Post('change-requests/:id/reject')
  @HttpCode(200)
  rejectChangeRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.artisans.decideChangeRequest(id, admin.id, dto.version, { reason: dto.reason });
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.artisans.detailForAdmin(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.artisans.decide(id, admin.id, dto.version, { approve: true });
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.artisans.decide(id, admin.id, dto.version, { reason: dto.reason });
  }

  @Patch('certificates/:id/verify')
  verify(@Param('id', ParseUUIDPipe) id: string) {
    return this.artisans.verifyCertificate(id, true);
  }
}
