import { Body, Controller, Get, Header, HttpCode, Post } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { FINANCE_ROLES } from './admin-roles.js';
import { CurrentUser, FarmAccess, Roles } from './auth.decorators.js';
import type { AuthUser } from './auth.types.js';
import { MINUTE, RateLimited } from './rate-limit.js';
import { TwoFactorService } from './two-factor.service.js';

class SetupDto {
  @IsString()
  @MaxLength(128)
  password!: string;
}

class CodeDto {
  @Matches(/^\d{6}$/)
  code!: string;

  @IsOptional()
  @IsIn(['totp', 'email'])
  method?: 'totp' | 'email';
}

const codeLimit = {
  by: 'account',
  scope: 'factor.verify',
  limit: 8,
  windowMs: 5 * MINUTE,
} as const;

@Roles(...FINANCE_ROLES)
@FarmAccess({ owner: true })
@Controller('auth/2fa')
export class TwoFactorController {
  constructor(private readonly factor: TwoFactorService) {}

  @Get()
  status(@CurrentUser() user: AuthUser) {
    return this.factor.status(user);
  }

  @Post('setup')
  @Header('Cache-Control', 'no-store')
  @RateLimited({ by: 'account', scope: 'factor.setup', limit: 5, windowMs: 15 * MINUTE })
  setup(@CurrentUser() user: AuthUser, @Body() dto: SetupDto) {
    return this.factor.setup(user, dto.password);
  }

  @Post('email')
  @HttpCode(204)
  @RateLimited({ by: 'account', scope: 'factor.email', limit: 3, windowMs: 10 * MINUTE })
  email(@CurrentUser() user: AuthUser) {
    return this.factor.sendEmail(user);
  }

  @Post('enable')
  @RateLimited(codeLimit)
  enable(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    return this.factor.apply(user, dto.code, 'totp', 'enable');
  }

  @Post('verify')
  @RateLimited(codeLimit)
  verify(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    return this.factor.apply(user, dto.code, dto.method ?? 'totp', 'verify');
  }

  @Post('disable')
  @RateLimited(codeLimit)
  disable(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    return this.factor.apply(user, dto.code, dto.method ?? 'totp', 'disable');
  }
}
