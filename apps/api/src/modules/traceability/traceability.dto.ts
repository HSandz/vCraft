import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToNull, IsDay, ToInt, Trim } from '../../common/dto.js';
import { PRODUCT_UNITS } from '../catalog/catalog.entities.js';

export const STAGE_SUGGESTIONS = [
  'Làm đất, lên luống',
  'Xuống giống',
  'Chăm sóc: tưới, bón phân, làm cỏ',
  'Điều khiển sinh trưởng: thắp đèn, bấm ngọn, tỉa nụ',
  'Phòng trừ sâu bệnh',
  'Thu hoạch (cắt cành)',
  'Phân loại, bó, đóng gói',
  'Xuất vườn',
];

export class BatchDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên lứa.' })
  @Length(3, 120, { message: 'Tên lứa từ 3 đến 120 ký tự.' })
  name!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160, { message: 'Giống hoa tối đa 160 ký tự.' })
  variety?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Khu trồng tối đa 120 ký tự.' })
  area?: string | null;

  @IsDay({ message: 'Ngày bắt đầu không hợp lệ.' })
  startDate!: string;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Sản lượng dự kiến phải là số nguyên.' })
  @Min(1, { message: 'Sản lượng dự kiến từ 1.' })
  @Max(10_000_000)
  expectedQty?: number | null;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Sản lượng thu hoạch thực tế phải là số nguyên.' })
  @Min(0, { message: 'Sản lượng thu hoạch không được âm.' })
  @Max(10_000_000)
  harvestedQty?: number | null;

  @EmptyToNull()
  @IsOptional()
  @IsIn(PRODUCT_UNITS, { message: 'Đơn vị không hợp lệ.' })
  expectedUnit?: string | null;

  @EmptyToNull()
  @IsOptional()
  @IsDay()
  expectedHarvestOn?: string | null;

  @EmptyToNull()
  @IsOptional()
  @IsDay({ message: 'Ngày cuối nhận đơn không hợp lệ.' })
  saleEndsOn?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000, { message: 'Câu chuyện tối đa 5.000 ký tự.' })
  story?: string | null;
}

export class CreateBatchDto extends BatchDto {
  @IsUUID('all', { message: 'Vui lòng chọn sản phẩm.' })
  productId!: string;
}

export class MilestoneDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên công đoạn.' })
  @Length(2, 120, { message: 'Tên công đoạn từ 2 đến 120 ký tự.' })
  stage!: string;

  @IsDay({ message: 'Ngày thực hiện không hợp lệ.' })
  doneOn!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Mô tả tối đa 1.000 ký tự.' })
  description?: string | null;
}

export class CreateMilestoneDto extends MilestoneDto {
  /** Khóa do client sinh để gửi lại không tạo mốc trùng khi mất mạng. */
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/, { message: 'Khóa yêu cầu không hợp lệ.' })
  requestKey?: string;
}

export class MyBatchQuery {
  @IsOptional()
  @IsIn(['recent', 'name', 'harvest', 'sale'])
  sort?: 'recent' | 'name' | 'harvest' | 'sale';

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsIn(PRODUCT_UNITS)
  unit?: string;

  @IsOptional()
  @IsDay()
  deliverOn?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsIn(['draft', 'published', 'closed', 'revoked', 'public', 'available'])
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}
