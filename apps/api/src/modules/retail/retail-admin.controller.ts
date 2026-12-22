import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../../common/dto.js';
import { ORDER_ADMIN_ROLES } from '../auth/admin-roles.js';
import { Roles } from '../auth/auth.decorators.js';
import { RetailAdminService } from './retail-admin.service.js';
import { RETAIL_ORDER_STATUSES, type RetailOrderStatus } from './retail.entities.js';

class AdminRetailOrderQuery {
  @IsOptional()
  @IsIn(RETAIL_ORDER_STATUSES)
  status?: RetailOrderStatus;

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

/** BQL theo dõi đơn lẻ, chỉ đọc. */
@Roles(...ORDER_ADMIN_ROLES)
@Controller('admin/retail-orders')
export class RetailAdminController {
  constructor(private readonly retail: RetailAdminService) {}

  @Get()
  list(@Query() query: AdminRetailOrderQuery) {
    return this.retail.list({
      status: query.status,
      q: query.q,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }
}
