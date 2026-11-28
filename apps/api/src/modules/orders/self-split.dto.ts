import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

class SplitLineDto {
  @IsUUID()
  bidId!: string;

  @IsInt()
  @Min(1)
  bidVersion!: number;

  @IsUUID()
  rfqLineItemId!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  quantity!: number;
}

export class AcceptSplitDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(400)
  @ValidateNested({ each: true })
  @Type(() => SplitLineDto)
  allocations!: SplitLineDto[];

  @IsOptional()
  @IsBoolean()
  confirmPartial?: boolean;

  @IsOptional()
  @IsBoolean()
  payUpfront?: boolean;
}
