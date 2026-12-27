import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Trim } from '../../common/dto.js';
import { COORDINATOR_ROLES, FINANCE_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, FarmAccess, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import { VND_PATTERN } from '../payments/payments.controller.js';
import {
  DisputesService,
  REASONS,
  REMEDIES,
  VERDICTS,
  type ClaimInput,
} from './disputes.service.js';

class ClaimDto implements ClaimInput {
  @IsIn(REASONS)
  reason!: ClaimInput['reason'];

  @IsIn(REMEDIES)
  requestedRemedy!: ClaimInput['requestedRemedy'];

  @IsOptional()
  @Matches(VND_PATTERN)
  requestedRefundVnd?: string;

  @Trim()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;
}
class VersionDto {
  @IsInt()
  @Min(1)
  version!: number;
}
class RespondDto extends VersionDto {
  @IsIn(['accept', 'contest'])
  action!: 'accept' | 'contest';

  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  response!: string;
}
class VerdictDto extends VersionDto {
  @IsIn(VERDICTS)
  verdict!: (typeof VERDICTS)[number];

  @IsOptional()
  @Matches(VND_PATTERN)
  refundVnd?: string;

  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  note!: string;
}

@Controller()
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Get('disputes')
  @Roles('member', ...COORDINATOR_ROLES, ...FINANCE_ROLES)
  list(@CurrentUser() user: AuthUser, @Query('as') side?: string) {
    return this.disputes.list(user, side);
  }

  @Get('disputes/:id')
  @Roles('member', ...COORDINATOR_ROLES, ...FINANCE_ROLES)
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.disputes.detail(user, id);
  }

  @Post('orders/:orderId/allocations/:allocationId/disputes')
  @Roles('member')
  @Idempotent(true)
  draft(
    @CurrentUser() user: AuthUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
    @Body() dto: ClaimDto,
  ) {
    return this.disputes.draft(user, orderId, allocationId, dto);
  }

  @Post('disputes/:id/submit')
  @Roles('member')
  @Idempotent(true)
  @HttpCode(200)
  submit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return this.disputes.submit(user, id, dto.version);
  }

  @Post('disputes/:id/respond')
  @FarmAccess({ owner: true })
  @Idempotent(true)
  @HttpCode(200)
  respond(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondDto,
  ) {
    return this.disputes.respond(user, id, dto.version, dto.action, dto.response);
  }

  @Post('disputes/:id/verdict')
  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  verdict(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerdictDto,
  ) {
    return this.disputes.mediate(user, id, dto.version, dto.verdict, dto.refundVnd, dto.note);
  }

  @Post('disputes/:id/settle')
  @Roles(...FINANCE_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  settle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return this.disputes.execute(user, id, dto.version);
  }
}
