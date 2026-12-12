import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { EmptyToNull, Trim, VnPhone } from '../../common/dto.js';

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
  @Length(5, 255)
  address!: string;

  @Trim()
  @IsString()
  @Length(1, 100)
  ward!: string;

  @Trim()
  @IsString()
  @Length(1, 100)
  district!: string;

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
