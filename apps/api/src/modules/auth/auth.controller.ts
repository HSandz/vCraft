import { CartService, GUEST_CART_COOKIE } from '../retail/cart.service.js';
import { readCookie } from './auth.guard.js';
import { setSessionCookie } from './session-cookie.js';
import { HOUR, MINUTE, RateLimited } from './rate-limit.js';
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
import {
  IsEmail,
  IsUUID,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { CurrentUser, Public, Roles } from './auth.decorators.js';
import type { AuthUser } from './auth.types.js';
import { SESSION_COOKIE } from './auth.types.js';
import { AuthService, toPublicUser } from './auth.service.js';
import {
  ChangePasswordDto,
  LoginDto,
  PasswordResetConfirmDto,
  PasswordResetRequestDto,
  ReasonDto,
  RegisterDto,
} from './auth.dto.js';
import { PasswordResetService } from './password-reset.service.js';
import type { AccountStatus, Role } from './account.entity.js';
import { EmptyToNull, PASSWORD_MESSAGE, PASSWORD_RULE, Trim, VnPhone } from '../../common/dto.js';
import { COORDINATOR_ROLES } from './admin-roles.js';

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

  @RateLimited({ scope: 'password-reset-confirm', by: 'ip', limit: 20, windowMs: HOUR })
  @Public()
  @Post('confirm')
  @HttpCode(204)
  async confirm(@Body() dto: PasswordResetConfirmDto, @Req() req: Request) {
    await this.reset.confirm(dto.token, dto.newPassword, req.ip ?? 'unknown');
  }
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cart: CartService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Mọi người tự đăng ký thành thành viên, Hoạt động ngay và đăng nhập luôn (plans/003). */
  @Public()
  @RateLimited({ scope: 'register', limit: 5, windowMs: HOUR, by: 'ip' })
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, user } = await this.auth.register(dto);
    const cartToken = readCookie(req.headers.cookie, GUEST_CART_COOKIE);
    if (cartToken && user.role === 'member') {
      await this.cart.merge(user.id, cartToken);
      res.clearCookie(GUEST_CART_COOKIE, { path: '/' });
    }
    setSessionCookie(res, token, this.config.publicBaseUrl);
    return { user };
  }

  @Public()
  @RateLimited({ scope: 'login', limit: 30, windowMs: 15 * MINUTE, by: 'ip' })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, user } = await this.auth.login(dto.email, dto.password, req.ip ?? 'unknown');
    const cartToken = readCookie(req.headers.cookie, GUEST_CART_COOKIE);
    if (cartToken && user.role === 'member') {
      await this.cart.merge(user.id, cartToken);
      res.clearCookie(GUEST_CART_COOKIE, { path: '/' });
    }
    setSessionCookie(res, token, this.config.publicBaseUrl);
    return { user };
  }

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

  @RateLimited({ scope: 'change-password', limit: 10, windowMs: 15 * MINUTE, by: 'account' })
  @Post('change-password')
  @HttpCode(204)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = await this.auth.changePassword(user, dto.currentPassword, dto.newPassword);
    setSessionCookie(res, token, this.config.publicBaseUrl);
  }
}

class AccountQuery {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsOptional()
  @IsIn(['member'])
  role?: Role;

  @IsOptional()
  @IsIn(['active', 'suspended'])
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

class ProvisionDto {
  @Trim()
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254)
  email!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password!: string;

  @Trim()
  @IsString()
  @Length(2, 120, { message: 'Họ tên từ 2 đến 120 ký tự.' })
  fullName!: string;

  @VnPhone()
  phone!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  organization?: string | null;

  @IsIn(['moderator', 'coordinator', 'finance_admin', 'super_admin', 'shipper'])
  role!: 'moderator' | 'coordinator' | 'finance_admin' | 'super_admin' | 'shipper';
}

@Roles('admin')
@Controller('admin/accounts')
export class AccountsAdminController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  list(@Query() query: AccountQuery) {
    return this.auth.listAccounts({
      id: query.id,
      role: query.role,
      status: query.status,
      q: query.q,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Post('provision')
  @Roles(...COORDINATOR_ROLES)
  provision(@CurrentUser() user: AuthUser, @Body() dto: ProvisionDto) {
    return this.auth.provision(user, dto);
  }

  // Kiểm duyệt viên xử lý vi phạm của nhà vườn bằng tạm ngưng nhà vườn (/admin/artisans/:id/suspend);
  // khóa cả tài khoản thành viên chỉ dành cho BQL (admin/super_admin).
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
  async reset(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser) {
    return { temporaryPassword: await this.auth.resetPassword(admin, id) };
  }
}
