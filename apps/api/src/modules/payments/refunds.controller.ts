import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { EmptyToNull, Trim } from '../../common/dto.js';
import { FINANCE_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import type { RefundMethod } from './payments.entities.js';
import { RefundsService } from './refunds.service.js';

const PAGE_SIZE = 20;

/** Cùng quy tắc với tài khoản ngân hàng nhà vườn (`UpdateBankDto`). */
class RefundAccountDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập mã ngân hàng.' })
  @Length(2, 32, { message: 'Mã ngân hàng từ 2 đến 32 ký tự.' })
  bankCode!: string;

  @Trim()
  @Matches(/^[A-Za-z0-9]{4,40}$/, { message: 'Số tài khoản từ 4 đến 40 ký tự chữ/số.' })
  accountNumber!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập tên chủ tài khoản.' })
  @Length(2, 120, { message: 'Tên chủ tài khoản từ 2 đến 120 ký tự.' })
  accountHolder!: string;
}

class PageQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

class RefundListQuery extends PageQuery {
  @IsOptional()
  @IsIn(['pending', 'paid'])
  status?: 'pending' | 'paid';
}

class CompleteRefundDto {
  @IsIn(['bank_transfer', 'gateway'])
  method!: RefundMethod;

  @Trim()
  @Matches(/^[a-z0-9][a-z0-9 ._/-]{0,119}$/i, { message: 'Nhập mã giao dịch hoàn tiền.' })
  bankReference!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  accountNumber?: string;
}

@Controller()
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Get('my/refund-account')
  @Header('Cache-Control', 'private, no-store')
  @Roles('member')
  account(@CurrentUser() user: AuthUser) {
    return this.refunds.account(user);
  }

  @Put('my/refund-account')
  @Roles('member')
  saveAccount(@CurrentUser() user: AuthUser, @Body() dto: RefundAccountDto) {
    return this.refunds.saveAccount(user, dto);
  }

  @Get('my/refunds')
  @Header('Cache-Control', 'private, no-store')
  @Roles('member')
  mine(@CurrentUser() user: AuthUser, @Query() query: PageQuery) {
    return this.refunds.mine(user, query.page ?? 1, PAGE_SIZE);
  }

  @Get('admin/refunds')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...FINANCE_ROLES)
  list(@Query() query: RefundListQuery) {
    return this.refunds.list(query.status ?? 'pending', query.page ?? 1, PAGE_SIZE);
  }

  @Post('admin/refunds/:id/complete')
  @Roles(...FINANCE_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteRefundDto,
  ) {
    return this.refunds.complete(user, id, dto);
  }

  @Post('admin/refunds/:id/request-account')
  @Roles(...FINANCE_ROLES)
  @HttpCode(204)
  requestAccount(@Param('id', ParseUUIDPipe) id: string) {
    return this.refunds.requestAccount(id);
  }
}
