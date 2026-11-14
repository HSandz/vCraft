import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToNull, IsDay, Trim } from '../../common/dto.js';

export const VISIT_ACTIVITIES = [
  'tham-quan-vuon',
  'chup-anh',
  'tu-tay-cat-hoa',
  'hoc-bo-cam-hoa',
  'mua-hoa-tai-vuon',
] as const;

export class LocationDto {
  @Type(() => Number)
  @IsNumber({}, { message: 'Vĩ độ phải là số.' })
  @Min(-90, { message: 'Vĩ độ nằm trong khoảng −90 đến 90.' })
  @Max(90, { message: 'Vĩ độ nằm trong khoảng −90 đến 90.' })
  lat!: number;

  @Type(() => Number)
  @IsNumber({}, { message: 'Kinh độ phải là số.' })
  @Min(-180, { message: 'Kinh độ nằm trong khoảng −180 đến 180.' })
  @Max(180, { message: 'Kinh độ nằm trong khoảng −180 đến 180.' })
  lng!: number;

  /** Xác nhận lại khi vị trí nằm ngoài khu vực làng hoa (QT-BD-02). */
  @IsOptional()
  @IsBoolean()
  confirmOutside?: boolean;
}

export class VisitDto {
  @IsBoolean({ message: 'Giá trị không hợp lệ.' })
  enabled!: boolean;

  /** 7 phần tử theo thứ trong tuần (0 = Chủ nhật); null là nghỉ. Giờ được kiểm tra ở service. */
  @IsArray({ message: 'Lịch mở cửa không hợp lệ.' })
  @ArrayMinSize(7, { message: 'Lịch cần đủ 7 ngày.' })
  @ArrayMaxSize(7, { message: 'Lịch cần đủ 7 ngày.' })
  schedule!: ({ open: string; close: string } | null)[];

  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(VISIT_ACTIVITIES, { each: true, message: 'Hoạt động trải nghiệm không hợp lệ.' })
  activities!: string[];

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Phí tham khảo tối đa 200 ký tự.' })
  fee?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Lưu ý tối đa 1.000 ký tự.' })
  notes?: string | null;

  @IsBoolean({ message: 'Giá trị không hợp lệ.' })
  paused!: boolean;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Lý do tối đa 200 ký tự.' })
  pausedReason?: string | null;

  @EmptyToNull()
  @IsOptional()
  @IsDay({ message: 'Ngày mở lại không hợp lệ.' })
  reopenOn?: string | null;
}
