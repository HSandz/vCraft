import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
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
import { EmptyToNull, ToInt, Trim } from '../../common/dto.js';

export const FORMS = ['cut', 'pot', 'seedling', 'arrangement'] as const;
import { PRODUCT_UNITS } from './catalog.entities.js';

export const UNITS = PRODUCT_UNITS;

export class WholesaleTierDto {
  @ToInt()
  @IsInt({ message: 'Số lượng tối thiểu phải là số nguyên.' })
  @Min(1, { message: 'Số lượng tối thiểu từ 1.' })
  @Max(1_000_000)
  minQty!: number;

  @ToInt()
  @IsInt({ message: 'Đơn giá bậc sỉ phải là số nguyên dương.' })
  @Min(1, { message: 'Đơn giá bậc sỉ phải lớn hơn 0.' })
  @Max(100_000_000)
  unitPrice!: number;
}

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

  @IsOptional()
  @IsBoolean()
  wholesaleEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  retailEnabled?: boolean;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Giá bán lẻ phải là số nguyên dương.' })
  @Min(1, { message: 'Giá bán lẻ phải lớn hơn 0.' })
  @Max(100_000_000)
  retailPrice?: number | null;

  @IsOptional()
  @IsBoolean()
  isSampleBox?: boolean;

  @IsOptional()
  @IsArray({ message: 'Bảng giá sỉ không hợp lệ.' })
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => WholesaleTierDto)
  wholesaleTiers?: WholesaleTierDto[] | null;
}

export class ProductVariantDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập mã SKU.' })
  @Length(2, 64, { message: 'SKU từ 2 đến 64 ký tự.' })
  sku!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập nhãn quy cách.' })
  @Length(2, 140, { message: 'Nhãn quy cách từ 2 đến 140 ký tự.' })
  label!: string;

  @IsIn(UNITS, { message: 'Đơn vị tính không hợp lệ.' })
  unit!: (typeof UNITS)[number];

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Số cành mỗi bó phải là số nguyên.' })
  @Min(1)
  @Max(1000)
  bundleSize?: number | null;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Giá sỉ phải là số nguyên dương.' })
  @Min(1)
  @Max(100_000_000)
  wholesalePrice?: number | null;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Giá bán lẻ phải là số nguyên dương.' })
  @Min(1)
  @Max(100_000_000)
  retailPrice?: number | null;

  @ToInt()
  @IsInt({ message: 'Tồn kho phải là số nguyên không âm.' })
  @Min(0)
  @Max(10_000_000)
  stockQty!: number;
  @IsOptional() @IsBoolean() isSample?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(0)
  @Max(1000)
  position?: number;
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
  @MaxLength(80)
  loai?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  thang?: number;

  @IsOptional()
  @IsIn(['growing', 'harvest-soon'])
  harvest?: 'growing' | 'harvest-soon';

  @IsOptional()
  @Trim()
  @MaxLength(100)
  artisan?: string;

  @IsOptional()
  @IsIn(FORMS)
  form?: (typeof FORMS)[number];

  @IsOptional()
  @IsIn(['wholesale', 'retail', 'sample'])
  channel?: 'wholesale' | 'retail' | 'sample';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Đánh giá tối thiểu không hợp lệ.' })
  @Min(1)
  @Max(5)
  minRating?: number;

  @IsOptional()
  @IsIn(['1'])
  inStockOnly?: '1';

  @IsOptional()
  @IsIn(['newest', 'price_asc', 'price_desc', 'best_selling', 'top_rated'])
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'best_selling' | 'top_rated';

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
  @IsIn(['name', 'price', 'stock', 'status', 'updated'])
  sort?: 'name' | 'price' | 'stock' | 'status' | 'updated';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  dir?: 'asc' | 'desc';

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
