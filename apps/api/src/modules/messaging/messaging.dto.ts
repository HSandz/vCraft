import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Trim } from '../../common/dto.js';

export const contextTypes = [
  'farm_inquiry',
  'rfq_thread',
  'order_thread',
  'dispute_thread',
] as const;
export type ContextType = (typeof contextTypes)[number];

export class ConversationDto {
  @IsIn(contextTypes)
  contextType!: ContextType;

  @IsUUID()
  contextId!: string;

  @IsOptional()
  @IsUUID()
  artisanId?: string;
}

class CardDto {
  @IsIn(['product', 'batch', 'bid'])
  type!: 'product' | 'batch' | 'bid';

  @IsUUID()
  id!: string;
}

export class SendMessageDto {
  @Trim()
  @IsString()
  @MaxLength(4000)
  body!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CardDto)
  card?: CardDto;
}

export class MessageVersionDto {
  @IsInt()
  @Min(1)
  version!: number;
}

export class EditMessageDto extends MessageVersionDto {
  @Trim()
  @IsString()
  @MaxLength(4000)
  body!: string;
}

export class ReadConversationDto {
  @IsUUID()
  messageId!: string;
}
