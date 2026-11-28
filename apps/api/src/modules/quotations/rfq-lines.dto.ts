import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsDay, ToInt, Trim } from '../../common/dto.js';
import { PRODUCT_UNITS, type ProductUnit } from '../catalog/catalog.entities.js';

export const deliveryTimeSlots = [
  '04:00-07:00',
  '08:00-11:00',
  '14:00-17:00',
  '18:00-21:00',
] as const;
export const receiveMethods = [
  'pickup',
  'delivery',
  'farm_delivery',
  'cooperative_cold_truck',
  '3pl',
] as const;
export type DeliveryTimeSlot = (typeof deliveryTimeSlots)[number];
export type ReceiveMethod = (typeof receiveMethods)[number];

export class RfqLineDto {
  @IsUUID()
  categoryId!: string;

  @IsOptional()
  @IsUUID()
  productId?: string | null;

  @IsOptional()
  @IsUUID()
  variantId?: string | null;

  @Trim()
  @IsString()
  @Length(1, 150)
  title!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  quantity!: number;

  @IsIn(PRODUCT_UNITS)
  unit!: ProductUnit;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  specNote?: string | null;
}

export class BidLineDto {
  @IsUUID()
  rfqLineItemId!: string;

  @ToInt()
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  unitPrice!: number;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxQuantity!: number;

  @IsOptional()
  @IsUUID()
  batchId?: string | null;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

class RevisionPriceDto {
  @IsUUID()
  rfqLineItemId!: string;

  @ToInt()
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  targetUnitPrice!: number;
}

export class BidRevisionDto {
  @IsInt()
  @Min(1)
  bidVersion!: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RevisionPriceDto)
  prices?: RevisionPriceDto[];

  @IsOptional()
  @IsDay()
  targetDeliverableOn?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class BidRevisionResponseDto {
  @IsInt()
  @Min(1)
  bidVersion!: number;

  @IsIn(['accept', 'decline'])
  action!: 'accept' | 'decline';

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
