import {
  ArrayMaxSize,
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
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToNull, ToInt, Trim } from '../../common/dto.js';

export const FORMS = ['cut', 'pot', 'seedling', 'arrangement'] as const;
export const UNITS = ['canh', 'bo', 'chau', 'lang'] as const;

export class ProductDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên sản phẩm.' })
  @Length(3, 120, { message: 'Tên sản phẩm từ 3 đến 120 ký tự.' })
  name!: string;

  @IsUUID('all', { message: 'Vui lòng chọn phân loại hoa.' })
  categoryId!: string;

  @IsIn(FORMS, { message: 'Dạng sản phẩm không hợp lệ.' })
  form!: (typeof FORMS)[number];

  @Trim()
  @IsString({ message: 'Vui lòng nhập mô tả.' })
  @Length(10, 3000, { message: 'Mô tả từ 10 đến 3.000 ký tự.' })
  description!: string;

  @IsIn(UNITS, { message: 'Đơn vị tính không hợp lệ.' })
  unit!: (typeof UNITS)[number];

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Số cành mỗi bó phải là số nguyên.' })
  @Min(1, { message: 'Số cành mỗi bó từ 1.' })
  @Max(1000, { message: 'Số cành mỗi bó tối đa 1.000.' })
  bundleSize?: number | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Quy cách tối đa 200 ký tự.' })
  specNote?: string | null;

  @ToInt()
  @IsInt({ message: 'Giá phải là số nguyên dương (đồng).' })
  @Min(1, { message: 'Giá phải lớn hơn 0.' })
  @Max(100_000_000, { message: 'Giá tối đa 100.000.000 đồng.' })
  referencePrice!: number;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Số lượng tối thiểu phải là số nguyên.' })
  @Min(1, { message: 'Số lượng tối thiểu từ 1.' })
  @Max(1_000_000)
  minWholesaleQty?: number | null;

  @IsOptional()
  @IsArray({ message: 'Tháng có hàng không hợp lệ.' })
  @ArrayMaxSize(12)
  @IsInt({ each: true, message: 'Tháng có hàng không hợp lệ.' })
  @Min(1, { each: true, message: 'Tháng từ 1 đến 12.' })
  @Max(12, { each: true, message: 'Tháng từ 1 đến 12.' })
  seasonMonths?: number[] | null;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;
}

export class CategoryDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên phân loại.' })
  @Length(2, 80, { message: 'Tên phân loại từ 2 đến 80 ký tự.' })
  name!: string;
}

export class ProductQuery {
  @IsOptional()
  @Trim()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Trim()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @Trim()
  @MaxLength(100)
  artisan?: string;

  @IsOptional()
  @IsIn(FORMS)
  form?: (typeof FORMS)[number];

  @IsOptional()
  @IsIn(['newest', 'price_asc', 'price_desc'])
  sort?: 'newest' | 'price_asc' | 'price_desc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  pageSize?: number;
}

export class MyProductQuery {
  @IsOptional()
  @IsIn(['draft', 'visible', 'hidden'])
  status?: 'draft' | 'visible' | 'hidden';

  @IsOptional()
  @Trim()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}
