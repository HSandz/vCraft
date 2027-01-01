import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsEmail,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EmptyToNull, Trim, VnPhone } from '../../common/dto.js';

export class ContactRequestDto {
  @IsIn(['privacy', 'suspended_farm'])
  topic!: 'privacy' | 'suspended_farm';
}

export class ProfileDto {
  @Trim()
  @IsString()
  @Length(2, 120, { message: 'Họ tên từ 2 đến 120 ký tự.' })
  fullName!: string;

  @EmptyToNull()
  @IsOptional()
  @VnPhone()
  phone?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  organization?: string | null;
}

export class AddressDto {
  @Trim()
  @IsString()
  @Length(1, 80, { message: 'Nhập tên gợi nhớ cho địa chỉ (tối đa 80 ký tự).' })
  label!: string;

  @Trim()
  @IsString()
  @Length(2, 120, { message: 'Tên người nhận từ 2 đến 120 ký tự.' })
  recipientName!: string;

  @VnPhone()
  recipientPhone!: string;

  @Trim()
  @IsString()
  @Length(5, 255, { message: 'Nhập địa chỉ chi tiết từ 5 đến 255 ký tự.' })
  address!: string;

  @Trim()
  @IsString()
  @Length(1, 100, { message: 'Vui lòng chọn Phường / Xã.' })
  ward!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  district?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100, { message: 'Tỉnh / Thành phố tối đa 100 ký tự.' })
  province?: string;

  @EmptyToNull()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 }, { message: 'Vĩ độ không hợp lệ.' })
  @Min(-90, { message: 'Vĩ độ phải từ -90 đến 90.' })
  @Max(90, { message: 'Vĩ độ phải từ -90 đến 90.' })
  lat?: number | null;

  @EmptyToNull()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 }, { message: 'Kinh độ không hợp lệ.' })
  @Min(-180, { message: 'Kinh độ phải từ -180 đến 180.' })
  @Max(180, { message: 'Kinh độ phải từ -180 đến 180.' })
  lng?: number | null;

  @IsBoolean()
  isDefault!: boolean;
}

export class BusinessProfileDto {
  @Trim()
  @IsString()
  @Length(2, 160)
  companyName!: string;

  @Trim()
  @Matches(/^\d{10}(\d{3})?$/, { message: 'Mã số thuế phải có 10 hoặc 13 chữ số.' })
  taxCode!: string;

  @Trim()
  @IsString()
  @Length(5, 255)
  billingAddress!: string;

  @Trim()
  @IsEmail({}, { message: 'Email nhận hóa đơn không hợp lệ.' })
  @MaxLength(254)
  invoiceEmail!: string;
}

export class VerifyEmailDto {
  @Matches(/^[\w-]{43}$/, { message: 'Mã xác minh email không hợp lệ.' })
  token!: string;
}
