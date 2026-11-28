import { IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { Trim } from '../../common/dto.js';
import { RetailVersionDto } from './retail.dto.js';

const reasons = [
  'damaged_in_transit',
  'wilted_or_poor_quality',
  'wrong_variety_or_spec',
  'short_quantity',
  'never_arrived',
];
export class RetailClaimDto {
  @IsIn(reasons)
  reason!: string;

  @IsIn(['full_refund', 'partial_refund'])
  requestedRemedy!: 'full_refund' | 'partial_refund';

  @IsOptional()
  @Matches(/^[1-9][0-9]{0,17}$/)
  requestedRefundVnd?: string;

  @Trim()
  @IsString()
  @Length(10, 2000)
  description!: string;
}
export class RetailClaimResponseDto extends RetailVersionDto {
  @IsIn(['accept', 'contest'])
  action!: 'accept' | 'contest';

  @Trim()
  @IsString()
  @Length(3, 1000)
  response!: string;
}
export class RetailClaimVerdictDto extends RetailVersionDto {
  @IsIn(['full_refund', 'partial_refund', 'rejected'])
  verdict!: 'full_refund' | 'partial_refund' | 'rejected';

  @IsOptional()
  @Matches(/^[1-9][0-9]{0,17}$/)
  refundVnd?: string;

  @Trim()
  @IsString()
  @MaxLength(1000)
  @Length(3, 1000)
  note!: string;
}
