import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { EmptyToNull, PASSWORD_MESSAGE, PASSWORD_RULE, Trim, VnPhone } from '../../common/dto.js';

export class RegisterBuyerDto {
  @Trim()
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254, { message: 'Email quá dài.' })
  email!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password!: string;

  @Trim()
  @IsString({ message: 'Vui lòng nhập họ tên.' })
  @Length(2, 120, { message: 'Họ tên từ 2 đến 120 ký tự.' })
  fullName!: string;

  @VnPhone()
  phone!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160, { message: 'Tên đơn vị tối đa 160 ký tự.' })
  organization?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'Giá trị đồng ý chính sách bảo mật không hợp lệ.' })
  privacyConsent?: boolean;
}

export class LoginDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập email.' })
  @Length(1, 254, { message: 'Vui lòng nhập email.' })
  email!: string;

  @IsString({ message: 'Vui lòng nhập mật khẩu.' })
  @Length(1, 128, { message: 'Vui lòng nhập mật khẩu.' })
  password!: string;
}

export class ChangePasswordDto {
  @IsString({ message: 'Vui lòng nhập mật khẩu hiện tại.' })
  @Length(1, 128, { message: 'Vui lòng nhập mật khẩu hiện tại.' })
  currentPassword!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}

export class ReasonDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập lý do.' })
  @Length(3, 500, { message: 'Lý do từ 3 đến 500 ký tự.' })
  reason!: string;
}

export class PasswordResetRequestDto {
  @Trim()
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254, { message: 'Email quá dài.' })
  email!: string;
}

export class PasswordResetConfirmDto {
  @IsString({ message: 'Thiếu mã đặt lại mật khẩu.' })
  @Length(20, 200, { message: 'Mã đặt lại mật khẩu không hợp lệ.' })
  token!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}

export class AnonymizeAccountDto {
  @IsString({ message: 'Vui lòng nhập mật khẩu hiện tại.' })
  @Length(1, 128, { message: 'Vui lòng nhập mật khẩu hiện tại.' })
  currentPassword!: string;

  @IsBoolean({ message: 'Vui lòng xác nhận ẩn danh tài khoản.' })
  confirm!: boolean;
}
