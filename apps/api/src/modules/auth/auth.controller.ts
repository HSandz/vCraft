import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { AllowStatuses, CurrentUser, Public, Roles } from './auth.decorators.js';
import type { AuthUser } from './auth.types.js';
import { SESSION_COOKIE } from './auth.types.js';
import { AuthService, toPublicUser } from './auth.service.js';
import {
  ChangePasswordDto,
  LoginDto,
  PasswordResetConfirmDto,
  PasswordResetRequestDto,
  ReasonDto,
  RegisterBuyerDto,
} from './auth.dto.js';
import { PasswordResetService } from './password-reset.service.js';
import type { AccountStatus, Role } from './account.entity.js';
import { Trim } from '../../common/dto.js';

/** Quên mật khẩu qua email (QT-TK-08): công khai vì người dùng chưa đăng nhập được. */
@Controller('auth/password-reset')
export class PasswordResetController {
  constructor(private readonly reset: PasswordResetService) {}

  /** Cho giao diện biết có hiện form email hay chỉ hiện hướng dẫn nhờ BQL cấp mật khẩu tạm. */
  @Public()
  @Get('status')
  status() {
    return this.reset.status();
  }

  @Public()
  @Post('request')
  @HttpCode(202)
  async request(@Body() dto: PasswordResetRequestDto, @Req() req: Request) {
    await this.reset.request(dto.email, req.ip ?? 'unknown');
    return {
      message:
        'Nếu email này có tài khoản, chúng tôi đã gửi liên kết đặt lại mật khẩu. Liên kết dùng được một lần và hết hạn sau 30 phút.',
    };
  }

  @Public()
  @Post('confirm')
  @HttpCode(204)
  async confirm(@Body() dto: PasswordResetConfirmDto) {
    await this.reset.confirm(dto.token, dto.newPassword);
  }
}

const ALL_SIGNED_IN = ['pending', 'rejected', 'active'] as const;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Khách mua tự đăng ký, Hoạt động ngay (QĐ-10) và đăng nhập luôn. */
  @Public()
  @Post('register')
  async register(@Body() dto: RegisterBuyerDto, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.registerBuyer(dto);
    const session = await this.auth.login(dto.email, dto.password);
    this.setCookie(res, session.token);
    return { user };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { token, user } = await this.auth.login(dto.email, dto.password);
    this.setCookie(res, token);
    return { user };
  }

  @AllowStatuses(...ALL_SIGNED_IN)
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user.sessionId);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  /** Trả `user: null` thay vì 401 để giao diện khởi động mà không sinh lỗi mạng giả. */
  @Public()
  @Get('me')
  me(@CurrentUser() user?: AuthUser) {
    return { user: user ? toPublicUser(user) : null };
  }

  @AllowStatuses(...ALL_SIGNED_IN)
  @Post('change-password')
  @HttpCode(204)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = await this.auth.changePassword(user, dto.currentPassword, dto.newPassword);
    this.setCookie(res, token);
  }

  private setCookie(res: Response, token: string): void {
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.publicBaseUrl.startsWith('https://'),
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
}

class AccountQuery {
  @IsOptional()
  @IsIn(['buyer', 'artisan'])
  role?: Role;

  @IsOptional()
  @IsIn(['pending', 'rejected', 'active', 'suspended'])
  status?: AccountStatus;

  @IsOptional()
  @Trim()
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

@Roles('admin')
@Controller('admin/accounts')
export class AccountsAdminController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  list(@Query() query: AccountQuery) {
    return this.auth.listAccounts({
      role: query.role,
      status: query.status,
      q: query.q,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Post(':id/suspend')
  @HttpCode(200)
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.auth.suspend(id, admin.id, dto.reason);
  }

  @Post(':id/unsuspend')
  @HttpCode(200)
  unsuspend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser) {
    return this.auth.unsuspend(id, admin.id);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  async reset(@Param('id', ParseUUIDPipe) id: string) {
    return { temporaryPassword: await this.auth.resetPassword(id) };
  }
}
