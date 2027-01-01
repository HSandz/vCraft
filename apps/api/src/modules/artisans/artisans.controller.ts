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
import { CurrentUser, FarmAccess, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ReasonDto } from '../auth/auth.dto.js';
import { imageUpload } from '../media/media.controller.js';
import type { UploadedFile } from '../media/media.service.js';
import { ArtisansService } from './artisans.service.js';
import {
  AdminChangeRequestQuery,
  ApplyArtisanDto,
  AdminListQuery,
  CertificateDto,
  CreateFarmStaffDto,
  PublicListQuery,
  ArtisanOptionsQuery,
  RejectDto,
  UpdateBankDto,
  UpdatePublicProfileDto,
  UpdateRegistrationDto,
  VersionDto,
} from './artisans.dto.js';

@Controller('artisans')
export class ArtisansController {
  constructor(private readonly artisans: ArtisansService) {}

  /** Thành viên mở nhà vườn kèm 1–5 ảnh minh chứng trong một lần (QĐ-09, plans/003). */
  @Roles('member')
  @RateLimited({ scope: 'artisan-apply', limit: 5, windowMs: HOUR, by: 'account' })
  @Post('apply')
  @UseInterceptors(imageUpload())
  apply(
    @CurrentUser() user: AuthUser,
    @Body() dto: ApplyArtisanDto,
    @UploadedFiles() files: UploadedFile[] = [],
  ) {
    return this.artisans.apply(user, dto, files);
  }

  @Public()
  @Get()
  list(@Query() query: PublicListQuery) {
    return this.artisans.listPublic({
      q: query.q,
      category: query.category,
      month: query.month,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 12,
    });
  }

  @Public()
  @Get('options')
  options(@Query() query: ArtisanOptionsQuery) {
    return this.artisans.options(query.q);
  }

  // Nhóm endpoint "phần đăng ký" mở cho mọi trạng thái nhà vườn của chủ (KT-04).
  @Roles('member')
  @FarmAccess({ owner: true, statuses: ['pending', 'rejected', 'active', 'suspended'] })
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.artisans.getMine(user);
  }

  @Roles('member')
  @FarmAccess({ owner: true, statuses: ['pending', 'rejected'] })
  @Put('me/registration')
  updateRegistration(@CurrentUser() user: AuthUser, @Body() dto: UpdateRegistrationDto) {
    return this.artisans.updateRegistration(user, dto);
  }

  @Roles('member')
  @FarmAccess({ owner: true, statuses: ['rejected'] })
  @Post('me/resubmit')
  @HttpCode(200)
  resubmit(@CurrentUser() user: AuthUser) {
    return this.artisans.resubmit(user);
  }

  // Phần công khai & nhạy cảm: chỉ chủ hộ của nhà vườn đang Hoạt động; nhân viên vườn bị chặn 403.
  @Roles('member')
  @FarmAccess({ owner: true })
  @Put('me/public')
  updatePublic(@CurrentUser() user: AuthUser, @Body() dto: UpdatePublicProfileDto) {
    return this.artisans.updatePublic(user, dto);
  }

  @Roles('member')
  @FarmAccess({ owner: true })
  @Put('me/bank')
  updateBank(@CurrentUser() user: AuthUser, @Body() dto: UpdateBankDto) {
    return this.artisans.updateBank(user, dto);
  }

  @Roles('member')
  @FarmAccess({ owner: true })
  @Get('me/staff')
  listStaff(@CurrentUser() user: AuthUser) {
    return this.artisans.listStaff(user);
  }

  @Roles('member')
  @FarmAccess({ owner: true })
  @Post('me/staff')
  addStaff(@CurrentUser() user: AuthUser, @Body() dto: CreateFarmStaffDto) {
    return this.artisans.addStaff(user, dto);
  }

  @Roles('member')
  @FarmAccess({ owner: true })
  @Delete('me/staff/:staffId')
  @HttpCode(204)
  async revokeStaff(
    @CurrentUser() user: AuthUser,
    @Param('staffId', ParseUUIDPipe) staffId: string,
  ) {
    await this.artisans.revokeStaff(user, staffId);
  }

  @Roles('member')
  @FarmAccess({ owner: true })
  @Post('me/certificates')
  addCertificate(@CurrentUser() user: AuthUser, @Body() dto: CertificateDto) {
    return this.artisans.addCertificate(user, dto);
  }

  @Roles('member')
  @FarmAccess({ owner: true })
  @Put('me/certificates/:id')
  updateCertificate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CertificateDto,
  ) {
    return this.artisans.updateCertificate(user, id, dto);
  }

  @Roles('member')
  @FarmAccess({ owner: true })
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

  @Post(':id/suspend')
  @HttpCode(200)
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.artisans.suspendFarm(id, admin.id, dto.reason);
  }

  @Post(':id/unsuspend')
  @HttpCode(200)
  unsuspend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser) {
    return this.artisans.unsuspendFarm(id, admin.id);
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
