import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { COORDINATOR_ROLES, FINANCE_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, FarmAccess, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import {
  RetailClaimDto,
  RetailClaimResponseDto,
  RetailClaimVerdictDto,
} from './retail-disputes.dto.js';
import { RetailDisputeService } from './retail-disputes.service.js';
import { RetailVersionDto } from './retail.dto.js';

const actors = ['member', ...new Set([...COORDINATOR_ROLES, ...FINANCE_ROLES])] as const;
@Controller()
export class RetailDisputesController {
  constructor(private readonly disputes: RetailDisputeService) {}

  @Roles('member')
  @Idempotent(true)
  @Post('retail-orders/:id/disputes')
  draft(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailClaimDto,
  ) {
    return this.disputes.draft(user, id, dto);
  }

  @Roles(...actors)
  @Get('retail-disputes')
  list(@CurrentUser() user: AuthUser, @Query('as') side?: string) {
    return this.disputes.list(user, side);
  }

  @Roles(...actors)
  @Get('retail-disputes/:id')
  view(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.disputes.detail(user, id);
  }

  @Roles('member')
  @Idempotent(true)
  @Post('retail-disputes/:id/submit')
  @HttpCode(200)
  submit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailVersionDto,
  ) {
    return this.disputes.submit(user, id, dto.version);
  }

  // Chấp nhận hoàn tiền là quyết định về tiền: chỉ chủ vườn, như khiếu nại đơn sỉ.
  @FarmAccess({ owner: true })
  @Idempotent(true)
  @Post('retail-disputes/:id/respond')
  @HttpCode(200)
  respond(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailClaimResponseDto,
  ) {
    return this.disputes.respond(user, id, dto);
  }

  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  @Post('retail-disputes/:id/verdict')
  @HttpCode(200)
  verdict(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailClaimVerdictDto,
  ) {
    return this.disputes.verdict(user, id, dto);
  }

  @Roles(...FINANCE_ROLES)
  @Idempotent(true)
  @Post('retail-disputes/:id/settle')
  @HttpCode(200)
  settle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetailVersionDto,
  ) {
    return this.disputes.settle(user, id, dto.version);
  }
}
