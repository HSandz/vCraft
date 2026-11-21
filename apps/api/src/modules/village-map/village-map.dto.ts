import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Length,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToNull, IsDay, Trim } from '../../common/dto.js';
import { LANDMARK_KINDS } from './landmark.entity.js';
import type { LandmarkKind } from './landmark.entity.js';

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

/** Điểm chung của làng (QT-BD-10). Tọa độ cùng quy tắc với vị trí vườn (QT-BD-02). */
export class LandmarkDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên điểm.' })
  @Length(2, 120, { message: 'Tên điểm từ 2 đến 120 ký tự.' })
  name!: string;

  @IsIn(LANDMARK_KINDS, { message: 'Loại điểm không hợp lệ.' })
  kind!: LandmarkKind;

  @Trim()
  @IsString({ message: 'Vui lòng nhập mô tả ngắn.' })
  @Length(5, 500, { message: 'Mô tả từ 5 đến 500 ký tự.' })
  description!: string;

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

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Giờ hoạt động tối đa 200 ký tự.' })
  hours?: string | null;
}

export class UpdateLandmarkDto extends LandmarkDto {
  /** BQL đã kiểm chứng điểm minh họa với thực tế: bỏ nhãn "dữ liệu minh họa" (QĐ-15). */
  @IsOptional()
  @IsBoolean()
  verified?: boolean;

  @Type(() => Number)
  @IsInt({ message: 'Thiếu phiên bản.' })
  @Min(1)
  version!: number;
}

export class LandmarkVersionDto {
  @Type(() => Number)
  @IsInt({ message: 'Thiếu phiên bản.' })
  @Min(1)
  version!: number;
}
