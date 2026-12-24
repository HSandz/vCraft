import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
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
import { Trim } from '../../common/dto.js';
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

class SlotDto {
  @IsIn(DELIVERY_SLOTS)
  timeSlot!: TimeSlot;
}
class ShipmentDto extends SlotDto {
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
  list(@CurrentUser() user: AuthUser) {
    return this.shipments.list(user);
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
    return this.shipments.plan(user, id, dto.mode, dto.timeSlot, dto.plannedQty, dto.shipperId);
  }

  @Post('orders/:id/manifests')
  @Roles(...COORDINATOR_ROLES)
  @Idempotent(true)
  manifest(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManifestDto,
  ) {
    return this.shipments.manifest(user, id, dto.allocationIds, dto.timeSlot, dto.shipperId);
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
