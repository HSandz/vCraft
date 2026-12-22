import {
  BidLineDto,
  deliveryTimeSlots,
  receiveMethods,
  RfqLineDto,
  type DeliveryTimeSlot,
  type ReceiveMethod,
} from './rfq-lines.dto.js';
import { PRODUCT_UNITS, type ProductUnit } from '../catalog/catalog.entities.js';
import {
  IsIn,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  ValidateNested,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  IsEmail,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToNull, IsDay, ToInt, Trim, VnPhone } from '../../common/dto.js';

export class RequestDto {
  @IsOptional()
  @IsIn(deliveryTimeSlots)
  deliveryTimeSlot?: DeliveryTimeSlot | null;

  @IsUUID('all', { message: 'Vui lòng chọn phân loại hoa.' })
  categoryId!: string;

  @EmptyToNull()
  @IsOptional()
  @IsUUID('all')
  referenceProductId?: string | null;

  @Trim()
  @IsString({ message: 'Vui lòng nhập tiêu đề.' })
  @Length(5, 150, { message: 'Tiêu đề từ 5 đến 150 ký tự.' })
  title!: string;

  @Trim()
  @IsString({ message: 'Vui lòng mô tả quy cách.' })
  @Length(10, 2000, { message: 'Mô tả quy cách từ 10 đến 2.000 ký tự.' })
  specification!: string;

  @ToInt()
  @IsInt({ message: 'Số lượng phải là số nguyên.' })
  @Min(1, { message: 'Số lượng từ 1.' })
  @Max(1_000_000, { message: 'Số lượng tối đa 1.000.000.' })
  quantity!: number;

  @IsIn(PRODUCT_UNITS, { message: 'Đơn vị tính không hợp lệ.' })
  unit!: ProductUnit;

  @IsDay({ message: 'Ngày cần giao không hợp lệ.' })
  neededOn!: string;

  /** Thời điểm ISO 8601; bỏ trống thì dùng mặc định theo QĐ-23. */
  @EmptyToNull()
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Hạn nhận chào giá không hợp lệ.' })
  bidDeadline?: string | null;

  @IsIn(receiveMethods, { message: 'Hình thức nhận hàng không hợp lệ.' })
  receiveMethod!: ReceiveMethod;

  @ValidateIf((o: RequestDto) => o.receiveMethod !== 'pickup')
  @Trim()
  @IsString({ message: 'Vui lòng nhập địa chỉ nhận hàng.' })
  @Length(5, 255, { message: 'Địa chỉ nhận hàng từ 5 đến 255 ký tự.' })
  deliveryAddress?: string | null;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Đơn giá mong muốn phải là số nguyên.' })
  @Min(1, { message: 'Đơn giá mong muốn phải lớn hơn 0.' })
  @Max(100_000_000)
  desiredUnitPrice?: number | null;

  @IsIn(['general', 'targeted'], { message: 'Phạm vi gửi không hợp lệ.' })
  scope!: 'general' | 'targeted';

  /** Định danh (slug) của nhà vườn khi gửi chỉ định. */
  @ValidateIf((o: RequestDto) => o.scope === 'targeted')
  @Trim()
  @IsString({ message: 'Vui lòng chọn nhà vườn nhận yêu cầu.' })
  @Length(1, 100, { message: 'Vui lòng chọn nhà vườn nhận yêu cầu.' })
  targetArtisanSlug?: string | null;

  @Trim()
  @IsString({ message: 'Vui lòng nhập tên người liên hệ.' })
  @Length(2, 120, { message: 'Tên người liên hệ từ 2 đến 120 ký tự.' })
  contactName!: string;

  @VnPhone()
  contactPhone!: string;

  @Trim()
  @IsEmail({}, { message: 'Email liên hệ không hợp lệ.' })
  contactEmail!: string;
}

/** Nháp nhận trường tùy chọn; khi gửi dùng RequestDto để kiểm tra đầy đủ. */
export class DraftRequestDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @Length(1, 100, { each: true })
  targetArtisanSlugs?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RfqLineDto)
  lineItems?: RfqLineDto[];

  @IsOptional()
  @IsIn(deliveryTimeSlots)
  deliveryTimeSlot?: DeliveryTimeSlot | null;

  @IsOptional()
  @IsUUID('all', { message: 'Vui lòng chọn phân loại hoa.' })
  categoryId?: string | null;

  @EmptyToNull()
  @IsOptional()
  @IsUUID('all')
  referenceProductId?: string | null;

  @IsOptional()
  @Trim()
  @IsString({ message: 'Vui lòng nhập tiêu đề.' })
  @Length(5, 150, { message: 'Tiêu đề từ 5 đến 150 ký tự.' })
  title?: string | null;

  @IsOptional()
  @Trim()
  @IsString({ message: 'Vui lòng mô tả quy cách.' })
  @Length(10, 2000, { message: 'Mô tả quy cách từ 10 đến 2.000 ký tự.' })
  specification?: string | null;

  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Số lượng phải là số nguyên.' })
  @Min(1, { message: 'Số lượng từ 1.' })
  @Max(1_000_000, { message: 'Số lượng tối đa 1.000.000.' })
  quantity?: number | null;

  @IsOptional()
  @IsIn(PRODUCT_UNITS, { message: 'Đơn vị tính không hợp lệ.' })
  unit?: ProductUnit | null;

  @IsOptional()
  @IsDay({ message: 'Ngày cần giao không hợp lệ.' })
  neededOn?: string | null;

  /** Thời điểm ISO 8601; bỏ trống thì dùng mặc định theo QĐ-23. */
  @EmptyToNull()
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Hạn nhận chào giá không hợp lệ.' })
  bidDeadline?: string | null;

  @IsOptional()
  @IsIn(receiveMethods, { message: 'Hình thức nhận hàng không hợp lệ.' })
  receiveMethod?: ReceiveMethod | null;

  @IsOptional()
  @Trim()
  @IsString({ message: 'Vui lòng nhập địa chỉ nhận hàng.' })
  @Length(5, 255, { message: 'Địa chỉ nhận hàng từ 5 đến 255 ký tự.' })
  deliveryAddress?: string | null;

  @EmptyToNull()
  @IsOptional()
  @ToInt()
  @IsInt({ message: 'Đơn giá mong muốn phải là số nguyên.' })
  @Min(1, { message: 'Đơn giá mong muốn phải lớn hơn 0.' })
  @Max(100_000_000)
  desiredUnitPrice?: number | null;

  @IsOptional()
  @IsIn(['general', 'targeted'], { message: 'Phạm vi gửi không hợp lệ.' })
  scope?: 'general' | 'targeted' | null;

  @IsOptional()

  /** Định danh (slug) của nhà vườn khi gửi chỉ định. */
  @Trim()
  @IsString({ message: 'Vui lòng chọn nhà vườn nhận yêu cầu.' })
  @Length(1, 100, { message: 'Vui lòng chọn nhà vườn nhận yêu cầu.' })
  targetArtisanSlug?: string | null;

  @IsOptional()
  @Trim()
  @IsString({ message: 'Vui lòng nhập tên người liên hệ.' })
  @Length(2, 120, { message: 'Tên người liên hệ từ 2 đến 120 ký tự.' })
  contactName?: string | null;

  @IsOptional()
  @VnPhone()
  contactPhone?: string | null;

  @IsOptional()
  @Trim()
  @IsEmail({}, { message: 'Email liên hệ không hợp lệ.' })
  contactEmail?: string | null;
}

export class BidDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => BidLineDto)
  lineItems?: BidLineDto[];

  @ValidateIf((dto: BidDto) => !dto.lineItems || dto.unitPrice !== undefined)
  @ToInt()
  @IsInt({ message: 'Đơn giá phải là số nguyên (đồng).' })
  @Min(1, { message: 'Đơn giá phải lớn hơn 0.' })
  @Max(100_000_000, { message: 'Đơn giá tối đa 100.000.000 đồng.' })
  unitPrice!: number;

  @ValidateIf((dto: BidDto) => !dto.lineItems || dto.quantity !== undefined)
  @ToInt()
  @IsInt({ message: 'Số lượng phải là số nguyên.' })
  @Min(1, { message: 'Số lượng từ 1.' })
  quantity!: number;

  @IsDay({ message: 'Ngày giao được không hợp lệ.' })
  deliverableOn!: string;

  @IsDay({ message: 'Ngày hết hiệu lực không hợp lệ.' })
  validUntil!: string;

  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Ghi chú tối đa 500 ký tự.' })
  note?: string | null;

  /** Phiên bản chào giá người dùng đã thấy khi sửa; lệch thì bị từ chối xung đột (QT-DT-03). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}

/** Hạn nhận chào giá mới khi gia hạn (QT-BG-20): thời điểm ISO 8601 bắt buộc. */
export class ExtendBiddingDto {
  @IsISO8601({ strict: true }, { message: 'Hạn nhận chào giá không hợp lệ.' })
  bidDeadline!: string;
}

export class DeclineDto {
  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'Lý do tối đa 300 ký tự.' })
  reason?: string | null;
}

export class CancelDto {
  @EmptyToNull()
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự.' })
  reason?: string | null;
}

export class RequestListQuery {
  @IsOptional()
  @IsIn([
    'draft',
    'sent',
    'bidding',
    'accepted',
    'in_production',
    'delivered',
    'cancelled',
    'unfulfilled',
  ])
  status?: string;

  @IsOptional()
  @IsIn(['1', 'waiting'])
  coordination?: string;

  /** Chỉ các yêu cầu đang đến lượt khách mua quyết định (khách mua). */
  @IsOptional()
  @IsIn(['1'])
  turn?: string;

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
