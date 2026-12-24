import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Trim } from '../../common/dto.js';
import { deliveryTimeSlots, type DeliveryTimeSlot } from '../quotations/rfq-lines.dto.js';
import { GATEWAY_PROVIDERS, type GatewayProvider } from '../payments/gateways.js';

export class CartItemDto {
  @IsUUID()
  variantId!: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  quantity!: number;

  @IsOptional()
  @IsBoolean()
  add?: boolean;
}

export class CheckoutDto {
  @IsString() @Length(1, 128) revision!: string;
  @IsString() @Length(1, 2000) addressSnapshot!: string;
  @IsUUID()
  addressId!: string;

  @IsIn(deliveryTimeSlots)
  timeSlot!: DeliveryTimeSlot;

  @IsIn([...GATEWAY_PROVIDERS, 'cod'])
  paymentMethod!: GatewayProvider | 'cod';
}

export class RetailVersionDto {
  @IsInt()
  @Min(1)
  version!: number;
}

export class RetailReasonDto extends RetailVersionDto {
  @IsString()
  @Trim()
  @Length(5, 300)
  reason!: string;
}

export class RetailDeliveryDto extends RetailVersionDto {
  @IsString()
  @Trim()
  @Length(2, 120)
  recipientName!: string;

  @Matches(/^\d{4}$/)
  otp!: string;
}

export class CodPreferenceDto {
  @IsBoolean()
  enabled!: boolean;
}
