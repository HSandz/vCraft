import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../../common/dto.js';
import { COORDINATOR_ROLES, ORDER_ADMIN_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import { RetailAdminService } from './retail-admin.service.js';
import { RetailReasonDto, RetailVersionDto } from './retail.dto.js';
import { RETAIL_ORDER_STATUSES, type RetailOrderStatus } from './retail.entities.js';
import { RetailService } from './retail.service.js';

class AdminRetailOrderQuery {
  @IsOptional()
  @IsIn(RETAIL_ORDER_STATUSES)
  status?: RetailOrderStatus;

  @IsOptional()
  @IsIn(['missing', 'overdue', 'suspended', 'revoked'])
  issue?: 'missing' | 'overdue' | 'suspended' | 'revoked';

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(80)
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

/** BQL theo dõi đơn lẻ; điều phối được hủy đơn chưa giao xong. */
@Roles(...ORDER_ADMIN_ROLES)
@Controller('admin/retail-orders')
export class RetailAdminController {
  constructor(
    private readonly retail: RetailAdminService,
    private readonly orders: RetailService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: AdminRetailOrderQuery) {
    return this.retail.list(user, {
      status: query.status,
      q: query.q,
      issue: query.issue,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  @Post(':id/acknowledge')
  @HttpCode(200)
  acknowledge(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailVersionDto,
  ) {
    return this.orders.acknowledgeMissing(user, id, dto.version);
  }

  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailReasonDto,
  ) {
    return this.orders.cancelByAdmin(user, id, dto.version, dto.reason);
  }
}
