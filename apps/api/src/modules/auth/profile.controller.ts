import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Idempotent } from '../operations/idempotency.js';
import { CurrentUser, Public, Roles } from './auth.decorators.js';
import { AnonymizeAccountDto } from './auth.dto.js';
import { SESSION_COOKIE, type AuthUser } from './auth.types.js';
import { EmailVerificationService } from './email-verification.service.js';
import {
  AddressDto,
  BusinessProfileDto,
  ContactRequestDto,
  ProfileDto,
  VerifyEmailDto,
} from './profile.dto.js';
import { PrivacyService } from './privacy.service.js';
import { ProfileService } from './profile.service.js';
import { HOUR, RateLimited } from './rate-limit.js';

@Controller('auth')
export class ProfileController {
  constructor(
    private readonly profile: ProfileService,
    private readonly verification: EmailVerificationService,
    private readonly privacy: PrivacyService,
  ) {}

  @Put('profile')
  update(@CurrentUser() user: AuthUser, @Body() dto: ProfileDto) {
    return this.profile.update(user, dto);
  }

  @Get('addresses')
  addresses(@CurrentUser() user: AuthUser) {
    return this.profile.addresses(user.id);
  }

  @Post('addresses')
  saveAddress(@CurrentUser() user: AuthUser, @Body() dto: AddressDto) {
    return this.profile.saveAddress(user.id, dto);
  }

  @Put('addresses/:id')
  updateAddress(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddressDto,
  ) {
    return this.profile.saveAddress(user.id, dto, id);
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  deleteAddress(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.profile.deleteAddress(user.id, id);
  }

  @Roles('member')
  @Get('business-profile')
  business(@CurrentUser() user: AuthUser) {
    return this.profile.business(user.id).then((profile) => ({ profile }));
  }

  @Roles('member')
  @Put('business-profile')
  saveBusiness(@CurrentUser() user: AuthUser, @Body() dto: BusinessProfileDto) {
    return this.profile.saveBusiness(user.id, dto);
  }

  @Roles('member')
  @Delete('business-profile')
  @HttpCode(204)
  deleteBusiness(@CurrentUser() user: AuthUser) {
    return this.profile.deleteBusiness(user.id);
  }

  @Get('sessions')
  sessions(@CurrentUser() user: AuthUser) {
    return this.profile.sessions(user);
  }

  @Delete('sessions/others')
  @HttpCode(204)
  revokeOthers(@CurrentUser() user: AuthUser) {
    return this.profile.revokeOthers(user);
  }

  @Roles('member')
  @RateLimited({ scope: 'verify-resend', by: 'account', limit: 3, windowMs: HOUR })
  @Post('verify-email/resend')
  @HttpCode(204)
  resend(@CurrentUser() user: AuthUser) {
    return this.verification.resend(user.id);
  }

  @Public()
  @RateLimited({ scope: 'verify-confirm', by: 'ip', limit: 20, windowMs: HOUR })
  @Post('verify-email/confirm')
  @HttpCode(204)
  confirm(@Body() dto: VerifyEmailDto) {
    return this.verification.confirm(dto.token);
  }

  @Roles('member')
  @RateLimited({ scope: 'contact-request', by: 'account', limit: 4, windowMs: HOUR })
  @Idempotent(true)
  @Post('me/contact-request')
  @HttpCode(200)
  contactRequest(@CurrentUser() user: AuthUser, @Body() dto: ContactRequestDto) {
    return this.profile.contactRequest(user, dto.topic);
  }

  @Get('me/privacy-export')
  @Header('Cache-Control', 'private, no-store')
  privacyExport(@CurrentUser() user: AuthUser) {
    return this.privacy.exportPersonalData(user.id);
  }

  @Idempotent(true)
  @Post('me/anonymize')
  @HttpCode(200)
  async anonymize(
    @CurrentUser() user: AuthUser,
    @Body() dto: AnonymizeAccountDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.privacy.anonymizeAccount(user, dto);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return result;
  }
}
