import {
  IsBoolean,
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
import { Transform, Type } from 'class-transformer';
import {
  EmptyToNull,
  IsDay,
  PASSWORD_MESSAGE,
  PASSWORD_RULE,
  Trim,
  VnPhone,
} from '../../common/dto.js';
import { IsEmail } from 'class-validator';

const name = (label: string, min: number, max: number) =>
  Length(min, max, { message: `${label} từ ${min} đến ${max} ký tự.` });

export class RegisterArtisanDto {
  @Trim()
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254)
  email!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập họ tên chủ hộ.' })
  @name('Họ tên chủ hộ', 2, 120)
  ownerName!: string;

  @VnPhone()
  phone!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập tên nhà vườn.' })
  @name('Tên nhà vườn', 3, 80)
  name!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập địa chỉ vườn.' })
  @name('Địa chỉ vườn', 5, 255)
  address!: string;

  @IsUUID('all', { message: 'Vui lòng chọn loại hoa chính.' })
  mainCategoryId!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Ghi chú tối đa 1.000 ký tự.' })
  note?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(32, { message: 'Mã ngân hàng tối đa 32 ký tự.' })
  bankCode?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{4,40}$/, { message: 'Số tài khoản từ 4 đến 40 ký tự chữ/số.' })
  bankAccountNumber?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Tên chủ tài khoản tối đa 120 ký tự.' })
  bankAccountHolder?: string | null;

  @IsOptional()
  @Transform(({ value }) =>
    value === true || value === 'true'
      ? true
      : value === false || value === 'false'
        ? false
        : value,
  )
  @IsBoolean({ message: 'Giá trị đồng ý chính sách bảo mật không hợp lệ.' })
  privacyConsent?: boolean;
}

/** Sửa phần đăng ký khi tài khoản Chờ duyệt hoặc Bị từ chối (QĐ-22). */
export class UpdateRegistrationDto {
  @Trim()
  @IsString()
  @name('Họ tên chủ hộ', 2, 120)
  ownerName!: string;

  @VnPhone()
  phone!: string;

  @Trim()
  @IsString()
  @name('Tên nhà vườn', 3, 80)
  name!: string;

  @Trim()
  @IsString()
  @name('Địa chỉ vườn', 5, 255)
  address!: string;

  @IsUUID('all', { message: 'Vui lòng chọn loại hoa chính.' })
  mainCategoryId!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Ghi chú tối đa 1.000 ký tự.' })
  note?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  bankCode?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{4,40}$/, { message: 'Số tài khoản từ 4 đến 40 ký tự chữ/số.' })
  bankAccountNumber?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankAccountHolder?: string | null;
}

export class UpdatePublicProfileDto {
  @Trim()
  @IsString()
  @name('Tên nhà vườn', 3, 80)
  name!: string;

  @Trim()
  @IsString()
  @name('Địa chỉ vườn', 5, 255)
  address!: string;

  @IsUUID('all', { message: 'Vui lòng chọn loại hoa chính.' })
  mainCategoryId!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000, { message: 'Câu chuyện tối đa 5.000 ký tự.' })
  story?: string | null;

  @EmptyToNull()
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Năm bắt đầu phải là số nguyên.' })
  @Min(1900, { message: 'Năm bắt đầu từ 1900.' })
  @Max(2100, { message: 'Năm bắt đầu không hợp lệ.' })
  foundedYear?: number | null;

  @EmptyToNull()
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Số thế hệ phải là số nguyên.' })
  @Min(1, { message: 'Số thế hệ từ 1.' })
  @Max(20, { message: 'Số thế hệ tối đa 20.' })
  generations?: number | null;

  @IsBoolean({ message: 'Giá trị không hợp lệ.' })
  showPhone!: boolean;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  bankCode?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{4,40}$/, { message: 'Số tài khoản từ 4 đến 40 ký tự chữ/số.' })
  bankAccountNumber?: string | null;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankAccountHolder?: string | null;
}

export class UpdateBankDto {
  @Trim()
  @IsString({ message: 'Vui lòng chọn hoặc nhập mã ngân hàng.' })
  @Length(2, 32, { message: 'Mã ngân hàng từ 2 đến 32 ký tự.' })
  bankCode!: string;

  @Trim()
  @Matches(/^[A-Za-z0-9]{4,40}$/, { message: 'Số tài khoản từ 4 đến 40 ký tự chữ/số.' })
  bankAccountNumber!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập tên chủ tài khoản.' })
  @Length(2, 120, { message: 'Tên chủ tài khoản từ 2 đến 120 ký tự.' })
  bankAccountHolder!: string;
}

export class CreateFarmStaffDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập họ tên nhân viên.' })
  @name('Họ tên nhân viên', 2, 120)
  fullName!: string;

  @Trim()
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254)
  email!: string;

  @VnPhone()
  phone!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Chức danh tối đa 80 ký tự.' })
  title?: string | null;
}

export class AdminChangeRequestQuery {
  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected'])
  status?: 'pending' | 'approved' | 'rejected';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class VersionDto {
  @Type(() => Number)
  @IsInt({ message: 'Thiếu phiên bản hồ sơ.' })
  @Min(1)
  version!: number;
}

export class RejectDto extends VersionDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập lý do từ chối.' })
  @Length(3, 500, { message: 'Lý do từ 3 đến 500 ký tự.' })
  reason!: string;
}

export class CertificateDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên chứng nhận.' })
  @name('Tên chứng nhận', 3, 160)
  name!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập đơn vị cấp.' })
  @name('Đơn vị cấp', 2, 160)
  issuer!: string;

  @IsDay()
  issuedOn!: string;

  @EmptyToNull()
  @IsOptional()
  @IsDay()
  expiresOn?: string | null;
}

export class PublicListQuery {
  @IsOptional()
  @Trim()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Trim()
  @MaxLength(80)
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
  @Max(48)
  pageSize?: number;
}

export class AdminListQuery {
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsString()
  status?: string;

  @IsOptional()
  @Trim()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class ArtisanOptionsQuery {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  q?: string;
}
