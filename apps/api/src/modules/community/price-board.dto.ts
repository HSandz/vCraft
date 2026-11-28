import { IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { EmptyToNull, Trim } from '../../common/dto.js';

export const PRICE_UNITS = ['canh', 'bo', 'chau', 'lang', 'cay', 'hop'] as const;
export const PRICE_TRENDS = ['up', 'down', 'flat'] as const;
const VND_POSITIVE = /^[1-9][0-9]{0,14}$/;

export class PriceBoardQuery {
  @IsOptional()
  @Trim()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @Trim()
  @MaxLength(16)
  week?: string;
}

export class SavePriceEntryDto {
  @IsUUID('all', { message: 'Vui lòng chọn loại hoa.' })
  categoryId!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập tên hoa.' })
  @Length(2, 120, { message: 'Tên hoa từ 2 đến 120 ký tự.' })
  flowerLabel!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập phân hạng.' })
  @Length(1, 40, { message: 'Phân hạng từ 1 đến 40 ký tự.' })
  grade!: string;

  @IsIn(PRICE_UNITS, { message: 'Đơn vị tính không hợp lệ.' })
  unit!: (typeof PRICE_UNITS)[number];

  @Matches(VND_POSITIVE, { message: 'Giá tối thiểu phải là số nguyên dương.' })
  minPriceVnd!: string;

  @Matches(VND_POSITIVE, { message: 'Giá tối đa phải là số nguyên dương.' })
  maxPriceVnd!: string;

  @IsIn(PRICE_TRENDS, { message: 'Xu hướng giá không hợp lệ.' })
  trend!: (typeof PRICE_TRENDS)[number];

  @Trim()
  @IsString({ message: 'Vui lòng nhập tuần áp dụng.' })
  @Length(4, 16, { message: 'Tuần áp dụng từ 4 đến 16 ký tự (ví dụ 2026-W48).' })
  effectiveWeek!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(400, { message: 'Ghi chú tối đa 400 ký tự.' })
  note?: string | null;
}
