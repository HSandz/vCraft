import { Controller, Get, Header } from '@nestjs/common';
import { BQL_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { AdminWorkService } from './admin-work.service.js';

@Controller('admin/work')
export class AdminWorkController {
  constructor(private readonly work: AdminWorkService) {}

  /** Một lượt gọi cho bảng việc và số đếm trên menu của BQL. */
  @Get()
  @Roles(...BQL_ROLES)
  @Header('Cache-Control', 'private, no-store')
  get(@CurrentUser() user: AuthUser) {
    return this.work.get(user.role);
  }
}
