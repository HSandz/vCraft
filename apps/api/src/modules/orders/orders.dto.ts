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

  @IsOptional()
  @IsUUID()
  rfqLineItemId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  bidVersion?: number;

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

  @IsOptional()
  @IsBoolean()
  payUpfront?: boolean;
}

export class AcceptBidDto {
  @IsUUID('all')
  bidId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  bidVersion!: number;

  @IsOptional()
  @IsBoolean()
  payUpfront?: boolean;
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

export class LinkBatchItemDto {
  @IsUUID('all', { message: 'Lô hoa không hợp lệ.' })
  batchId!: string;

  @ToInt()
  @IsInt({ message: 'Số lượng giữ chỗ phải là số nguyên.' })
  @Min(0, { message: 'Số lượng giữ chỗ không được âm.' })
  @Max(1_000_000)
  allocatedQty!: number;
}

export class SourceDto {
  @IsUUID() rfqLineItemId!: string;
  @IsUUID() batchId!: string;
}

export class LinkBatchesDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SourceDto)
  lineSources?: SourceDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true, message: 'Lô hoa không hợp lệ.' })
  batchIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LinkBatchItemDto)
  items?: LinkBatchItemDto[];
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
  /** Tìm theo mã yêu cầu, tiêu đề hoặc tên khách mua, không phân biệt dấu và hoa thường. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(80)
  q?: string;

  /** Góc nhìn: `buyer` (mặc định) là đơn mình mua; `farm` là phần việc của nhà vườn mình thuộc về. */
  @IsOptional()
  @IsIn(['buyer', 'farm'])
  as?: 'buyer' | 'farm';

  @IsOptional()
  @IsIn([
    'accepted',
    'awaiting_deposit',
    'in_production',
    'delivered',
    'disputed',
    'completed',
    'cancelled',
  ])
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

/** Phản ánh của khách mua gửi BQL (QT-PB-17): bắt buộc, 10–1.000 ký tự sau khi cắt khoảng trắng. */
export class ComplaintDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập nội dung phản ánh.' })
  @Length(10, 1000, { message: 'Nội dung phản ánh từ 10 đến 1.000 ký tự.' })
  content!: string;
}

export class CloseComplaintDto extends VersionOnlyDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập phản hồi cho khách mua.' })
  @Length(3, 1000, { message: 'Phản hồi từ 3 đến 1.000 ký tự.' })
  reply!: string;
}

export class ComplaintListQuery {
  @IsOptional()
  @IsIn(['open', 'closed'])
  status?: 'open' | 'closed';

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

/** BQL lập đề nghị điều phối lại (QT-PB-18): chào giá của nhà vườn nhận, số lượng chuyển và lý do bắt buộc. */
export class ProposeReallocationDto {
  @IsUUID('all', { message: 'Hãy chọn nhà vườn nhận.' })
  bidId!: string;

  @ToInt()
  @IsInt({ message: 'Số lượng chuyển phải là số nguyên.' })
  @Min(1, { message: 'Số lượng chuyển từ 1.' })
  @Max(1_000_000)
  quantity!: number;

  @Trim()
  @IsString({ message: 'Vui lòng nhập lý do điều phối lại.' })
  @Length(3, 500, { message: 'Lý do từ 3 đến 500 ký tự.' })
  reason!: string;
}

export class DeclineReallocationDto extends VersionOnlyDto {
  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự.' })
  reason?: string | null;
}
