import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
  Length,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToNull, Trim } from '../../common/dto.js';

export class CreateReviewDto {
  @ValidateIf(
    (dto: CreateReviewDto) =>
      (!dto.retailOrderId && !dto.tourBookingId) || dto.allocationId !== undefined,
  )
  @IsUUID('all', { message: 'Phần phân bổ không hợp lệ.' })
  allocationId?: string;

  @IsOptional()
  @IsUUID()
  retailOrderId?: string;

  @IsOptional()
  @IsUUID()
  tourBookingId?: string;

  @Type(() => Number)
  @IsInt({ message: 'Điểm đánh giá chung phải là số nguyên từ 1 đến 5.' })
  @Min(1, { message: 'Điểm đánh giá từ 1 đến 5 sao.' })
  @Max(5, { message: 'Điểm đánh giá từ 1 đến 5 sao.' })
  overallRating!: number;

  @Type(() => Number)
  @IsInt({ message: 'Điểm độ tươi phải là số nguyên từ 1 đến 5.' })
  @Min(1, { message: 'Điểm từ 1 đến 5 sao.' })
  @Max(5, { message: 'Điểm từ 1 đến 5 sao.' })
  freshnessRating!: number;

  @Type(() => Number)
  @IsInt({ message: 'Điểm đóng gói phải là số nguyên từ 1 đến 5.' })
  @Min(1, { message: 'Điểm từ 1 đến 5 sao.' })
  @Max(5, { message: 'Điểm từ 1 đến 5 sao.' })
  packagingRating!: number;

  @Type(() => Number)
  @IsInt({ message: 'Điểm đúng hẹn phải là số nguyên từ 1 đến 5.' })
  @Min(1, { message: 'Điểm từ 1 đến 5 sao.' })
  @Max(5, { message: 'Điểm từ 1 đến 5 sao.' })
  timelinessRating!: number;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @Length(10, 2000, { message: 'Nhận xét từ 10 đến 2.000 ký tự.' })
  comment?: string | null;
}

export class ReviewReplyDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập nội dung phản hồi.' })
  @Length(3, 1000, { message: 'Phản hồi từ 3 đến 1.000 ký tự.' })
  reply!: string;
}

export class ModerateReviewDto {
  @IsIn(['hidden', 'published'], { message: 'Trạng thái kiểm duyệt không hợp lệ.' })
  status!: 'hidden' | 'published';

  @Trim()
  @IsString({ message: 'Vui lòng nhập lý do kiểm duyệt.' })
  @Length(3, 500, { message: 'Lý do từ 3 đến 500 ký tự.' })
  reason!: string;
}

export class PublicReviewQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsIn(['1'])
  withPhotos?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  pageSize?: number;
}

export class FarmReviewQuery {
  @IsOptional()
  @IsIn(['unreplied', 'replied'])
  reply?: 'unreplied' | 'replied';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class AdminReviewQuery {
  @IsOptional()
  @IsIn(['published', 'hidden'])
  status?: 'published' | 'hidden';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}
