import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { EmptyToNull, IsDay, Trim } from '../../common/dto.js';
import { GATEWAY_PROVIDERS, type GatewayProvider } from '../payments/gateways.js';
import {
  TOUR_EXPERIENCE_STATUSES,
  TOUR_SLOT_STATUSES,
  TOUR_TYPES,
  type TourExperienceStatus,
  type TourSlotStatus,
  type TourType,
} from './tourism-rules.js';

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const VND_POSITIVE = /^[1-9][0-9]{0,14}$/;

export class TourExperienceQuery {
  @IsOptional()
  @Trim()
  @IsString()
  artisan?: string;

  @IsOptional()
  @IsIn(TOUR_TYPES)
  type?: TourType;
}

export class CreateExperienceDto {
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên trải nghiệm.' })
  @Length(4, 160, { message: 'Tên trải nghiệm từ 4 đến 160 ký tự.' })
  title!: string;

  @IsIn(TOUR_TYPES, { message: 'Loại trải nghiệm không hợp lệ.' })
  type!: TourType;

  @Trim()
  @IsString({ message: 'Vui lòng nhập mô tả trải nghiệm.' })
  @Length(10, 4000, { message: 'Mô tả từ 10 đến 4.000 ký tự.' })
  description!: string;

  @Type(() => Number)
  @IsInt()
  @Min(15, { message: 'Thời lượng tối thiểu 15 phút.' })
  @Max(720, { message: 'Thời lượng tối đa 720 phút.' })
  durationMinutes!: number;

  @Matches(VND_POSITIVE, { message: 'Giá mỗi khách phải là số nguyên dương.' })
  pricePerGuestVnd!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2, { message: 'Số khách tối thiểu để giảm giá nhóm từ 2.' })
  @Max(500)
  groupDiscountMinGuests?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(5000, { message: 'Mức giảm giá nhóm tối đa 50%.' })
  groupDiscountBps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(168)
  freeCancelHours?: number;
}

export class UpdateExperienceDto extends CreateExperienceDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @IsIn(TOUR_EXPERIENCE_STATUSES)
  status!: TourExperienceStatus;
}

export class CreateSlotDto {
  @IsDay({ message: 'Ngày tham quan không hợp lệ (YYYY-MM-DD).' })
  visitDate!: string;

  @Matches(TIME_PATTERN, { message: 'Giờ bắt đầu phải có dạng HH:MM.' })
  startTime!: string;

  @Matches(TIME_PATTERN, { message: 'Giờ kết thúc phải có dạng HH:MM.' })
  endTime!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Sức chứa tối thiểu 1 khách.' })
  @Max(500, { message: 'Sức chứa tối đa 500 khách.' })
  maxGuests!: number;

  @IsOptional()
  @ValidateIf((_o, value) => value !== null && value !== undefined && value !== '')
  @Matches(VND_POSITIVE, { message: 'Giá riêng của khung giờ phải là số nguyên dương.' })
  priceOverrideVnd?: string | null;
}

export class UpdateSlotDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  maxGuests!: number;

  @IsOptional()
  @ValidateIf((_o, value) => value !== null && value !== undefined && value !== '')
  @Matches(VND_POSITIVE, { message: 'Giá riêng của khung giờ phải là số nguyên dương.' })
  priceOverrideVnd?: string | null;

  @IsIn(TOUR_SLOT_STATUSES)
  status!: TourSlotStatus;
}

export class BookTourDto {
  @IsOptional()
  @Matches(/^[1-9][0-9]{0,17}$/, { message: 'Tổng tiền vé phải là số nguyên dương.' })
  expectedTotalVnd?: string;

  @Type(() => Number)
  @IsInt({ message: 'Số lượng khách phải là số nguyên.' })
  @Min(1, { message: 'Cần ít nhất 1 khách.' })
  @Max(200, { message: 'Tối đa 200 khách mỗi lượt đặt.' })
  guests!: number;

  @IsIn(GATEWAY_PROVIDERS, {
    message: 'Chọn phương thức thanh toán SePay, VietQR, VNPay hoặc MoMo.',
  })
  paymentMethod!: GatewayProvider;
}

export class CancelTourDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @Length(3, 400, { message: 'Lý do hủy từ 3 đến 400 ký tự.' })
  reason?: string | null;
}

export class CancelSlotDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @Trim()
  @IsString({ message: 'Vui lòng nhập lý do hủy buổi.' })
  @Length(5, 300, { message: 'Lý do hủy buổi từ 5 đến 300 ký tự.' })
  reason!: string;
}

export class ReportTourDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @Trim()
  @IsString({ message: 'Vui lòng kể lại việc vườn không đón.' })
  @Length(5, 400, { message: 'Nội dung báo từ 5 đến 400 ký tự.' })
  reason!: string;
}

export class ResolveTourReportDto {
  @IsIn(['refund', 'release'], { message: 'Chọn hoàn tiền cho khách hoặc trả tiền cho vườn.' })
  decision!: 'refund' | 'release';

  @Trim()
  @IsString({ message: 'Vui lòng ghi căn cứ quyết định.' })
  @Length(5, 400, { message: 'Ghi chú từ 5 đến 400 ký tự.' })
  note!: string;
}

export class TourReportQuery {
  @IsOptional()
  @IsIn(['open', 'resolved'])
  status?: 'open' | 'resolved';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class CheckInTourDto {
  @Matches(/^[A-F0-9]{16}$/) proof!: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}
