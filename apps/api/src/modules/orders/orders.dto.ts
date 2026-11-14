import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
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
import { EmptyToNull, IsDay, ToInt, Trim } from '../../common/dto.js';

export class PlanLineDto {
  @IsUUID('all', { message: 'Chào giá không hợp lệ.' })
  bidId!: string;

  @ToInt()
  @IsInt({ message: 'Số lượng phải là số nguyên.' })
  quantity!: number;
}

export class PlanDto {
  @IsArray({ message: 'Phương án cần có ít nhất một dòng.' })
  @ArrayMinSize(1, { message: 'Phương án cần có ít nhất một dòng.' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PlanLineDto)
  lines!: PlanLineDto[];

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Ghi chú tối đa 1.000 ký tự.' })
  note?: string | null;

  /** Phiên bản phương án đã xem khi sửa (QT-DT-03). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}

export class VersionOnlyDto {
  @Type(() => Number)
  @IsInt({ message: 'Thiếu phiên bản.' })
  @Min(1)
  version!: number;
}

export class AcceptPlanDto {
  @IsUUID('all')
  planId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  planVersion!: number;

  /** Với "Cung ứng một phần", khách phải xác nhận riêng rằng chấp nhận thiếu (QT-PB-04). */
  @IsOptional()
  @IsBoolean()
  confirmPartial?: boolean;
}

export class AcceptBidDto {
  @IsUUID('all')
  bidId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  bidVersion!: number;
}

export class RejectPlanDto extends VersionOnlyDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập lý do từ chối.' })
  @Length(3, 500, { message: 'Lý do từ 3 đến 500 ký tự.' })
  reason!: string;
}

export class ProgressDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập ghi chú tiến độ.' })
  @Length(3, 1000, { message: 'Ghi chú từ 3 đến 1.000 ký tự.' })
  note!: string;
}

export class LinkBatchesDto {
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true, message: 'Lô hoa không hợp lệ.' })
  batchIds!: string[];
}

export class DeliverDto {
  @IsDay({ message: 'Ngày giao thực tế không hợp lệ.' })
  deliveredOn!: string;

  @ToInt()
  @IsInt({ message: 'Số lượng thực giao phải là số nguyên.' })
  @Min(1, { message: 'Số lượng thực giao từ 1.' })
  @Max(1_000_000)
  deliveredQty!: number;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự.' })
  shortfallReason?: string | null;
}

export class OrderListQuery {
  @IsOptional()
  @IsIn(['accepted', 'in_production', 'delivered', 'cancelled'])
  status?: string;

  @IsOptional()
  @IsIn(['1'])
  late?: string;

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
