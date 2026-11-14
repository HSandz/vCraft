import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToNull, Trim } from '../../common/dto.js';
import { NEWS_CATEGORIES } from './news.entity.js';

export class NewsDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tiêu đề.' })
  @Length(5, 150, { message: 'Tiêu đề từ 5 đến 150 ký tự.' })
  title!: string;

  @IsIn(NEWS_CATEGORIES, { message: 'Chuyên mục không hợp lệ.' })
  category!: (typeof NEWS_CATEGORIES)[number];

  @Trim()
  @IsString({ message: 'Vui lòng nhập nội dung.' })
  @Length(10, 20000, { message: 'Nội dung từ 10 đến 20.000 ký tự.' })
  body!: string;

  @IsIn(['internal', 'public'], { message: 'Phạm vi xem không hợp lệ.' })
  scope!: 'internal' | 'public';

  @EmptyToNull()
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Thời điểm bắt đầu áp dụng không hợp lệ.' })
  effectiveFrom?: string | null;

  @EmptyToNull()
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Thời điểm kết thúc áp dụng không hợp lệ.' })
  effectiveTo?: string | null;
}

export class PinDto {
  @IsBoolean()
  pinned!: boolean;
}

export class NewsQuery {
  @IsOptional()
  @IsIn(NEWS_CATEGORIES)
  category?: string;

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

export class AdminNewsQuery extends NewsQuery {
  @IsOptional()
  @IsIn(['draft', 'published', 'removed'])
  status?: string;

  @IsOptional()
  @Trim()
  @MaxLength(80)
  q?: string;
}
