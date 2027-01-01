import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Query,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  ValidateNested,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsDay, Trim } from '../../common/dto.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { CurrentUser, FarmAccess, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Idempotent } from '../operations/idempotency.js';
import { FulfillmentService } from '../orders/fulfillment.service.js';
import {
  DELIVERY_MODES,
  DELIVERY_SLOTS,
  ShipmentsService,
  type DeliveryInput,
  type Mode,
  type TimeSlot,
} from './shipments.service.js';

class TripFilter {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) historyPage?: number;
  @IsOptional() @IsUUID() tripId?: string;
  @IsOptional() @IsUUID() manifestCode?: string;
  @IsOptional() @IsUUID() assignedTo?: string;
  @IsOptional() @IsDay() scheduledOn?: string;
  @IsOptional() @IsIn(['planned', 'in_transit', 'delivered', 'cancelled']) status?: string;
}

class DeliveryItemDto {
  @IsUUID() refId!: string;
  @IsInt() @Min(1) @Max(1_000_000) quantity!: number;
}

class SlotDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(8)
  @MaxLength(300)
  agreedAddress?: string;
  @IsOptional() @IsDay() scheduledOn?: string;
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  changeNote?: string;
  @IsIn(DELIVERY_SLOTS)
  timeSlot!: TimeSlot;
}
class ShipmentDto extends SlotDto {
  @IsOptional()
  @IsBoolean()
  packBeforePlanning?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DeliveryItemDto)
  items?: DeliveryItemDto[];
  @IsIn(DELIVERY_MODES)
  mode!: Mode;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  plannedQty!: number;

  @IsOptional()
  @IsUUID()
  shipperId?: string;
}
class ManifestDto extends SlotDto {
  @IsUUID('4', { each: true })
  @ArrayMinSize(2)
  @ArrayMaxSize(100)
  @ArrayUnique()
  allocationIds!: string[];

  @IsUUID()
  shipperId!: string;
}
class DeliveryDto implements DeliveryInput {
  @Matches(/^\d{4}$/)
  otp!: string;

  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  podNotes?: string;
}

class ReasonDto {
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
}

class ReconcileItemsDto extends ReasonDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => DeliveryItemDto)
  items!: DeliveryItemDto[];
}

@Controller()
export class ShipmentsController {
  constructor(
    private readonly shipments: ShipmentsService,
    private readonly fulfillment: FulfillmentService,
  ) {}

  @Get('orders/:id/shipments')
  @Header('Cache-Control', 'private, no-store')
  @Roles('member', 'shipper', ...COORDINATOR_ROLES)
  order(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shipments.list(user, id);
  }

  @Get('my/shipments')
  @Roles('shipper', ...COORDINATOR_ROLES)
  @FarmAccess()
  async list(@CurrentUser() user: AuthUser, @Query() filter: TripFilter) {
    const feed = await this.shipments.feed(user, undefined, filter);
    return filter.historyPage ? feed : feed.items;
  }

  @Get('admin/shippers')
  @Roles(...COORDINATOR_ROLES)
  shippers() {
    return this.shipments.shippers();
  }

  @Post('allocations/:id/pack')
  @FarmAccess()
  @HttpCode(200)
  pack(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shipments.pack(user, id);
  }

  @Post('allocations/:id/shipments')
  @Roles(...COORDINATOR_ROLES)
  @FarmAccess()
  @Idempotent(true)
  plan(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ShipmentDto,
  ) {
    return this.shipments.plan(
      user,
      id,
      dto.mode,
      dto.timeSlot,
      dto.plannedQty,
      dto.shipperId,
      dto,
    );
  }

  @Post('orders/:id/manifests')
  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  manifest(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManifestDto,
  ) {
    return this.shipments.manifest(user, id, dto.allocationIds, dto.timeSlot, dto.shipperId, dto);
  }

  @Post('shipments/:id/dispatch')
  @Roles('shipper')
  @FarmAccess()
  @Idempotent(true)
  @HttpCode(200)
  dispatch(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shipments.dispatch(user, id);
  }

  @Post('shipments/:id/deliver')
  @Roles('shipper')
  @FarmAccess()
  @Idempotent(true)
  @HttpCode(200)
  deliver(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeliveryDto,
  ) {
    return this.shipments.deliver(user, id, dto);
  }

  @Post('shipments/:id/fail')
  @Roles('shipper', ...COORDINATOR_ROLES)
  @FarmAccess()
  @Idempotent(true)
  @HttpCode(200)
  fail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.shipments.fail(user, id, dto.reason);
  }

  @Post('shipments/:id/cancel')
  @Roles(...COORDINATOR_ROLES)
  @FarmAccess()
  @Idempotent(true)
  @HttpCode(200)
  cancelShipment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.shipments.cancel(user, id, dto.reason);
  }

  @Post('admin/shipments/:id/reconcile-items')
  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  reconcileItems(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReconcileItemsDto,
  ) {
    return this.shipments.reconcileItems(user, id, dto.items, dto.reason);
  }

  @Post('admin/allocations/:id/close-short')
  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  @HttpCode(200)
  closeShort(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.shipments.closeShort(user, id, dto.reason);
  }

  @Post('orders/:orderId/allocations/:allocationId/confirm')
  @Roles('member')
  @Idempotent(true)
  @HttpCode(200)
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
  ) {
    return this.fulfillment.confirm(user, orderId, allocationId);
  }

  @Post('orders/:id/cancel')
  @Roles('member')
  @Idempotent(true)
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.fulfillment.cancelBuyer(user, id);
  }
}
