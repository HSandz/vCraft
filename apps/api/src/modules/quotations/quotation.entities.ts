import type { DeliveryTimeSlot, ReceiveMethod } from './rfq-lines.dto.js';
import { conflict } from '../../common/http.js';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Sáu trạng thái của đề (QT-QUO-02) cộng hai trạng thái kết thúc bổ sung (QĐ-04).
 * Yêu cầu báo giá và đơn hàng dùng chung trạng thái này, lưu ở yêu cầu (QĐ-03).
 */
export type RequestStatus =
  | 'draft'
  | 'sent'
  | 'bidding'
  | 'accepted'
  | 'in_production'
  | 'delivered'
  | 'cancelled'
  | 'unfulfilled';

import type { ProductUnit } from '../catalog/catalog.entities.js';

export type RequestUnit = ProductUnit;

@Entity('quotation_requests')
export class QuotationRequest {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 24 })
  code!: string;

  @Index()
  @Column({ type: 'uuid' })
  buyerId!: string;

  @Column({ type: 'uuid', nullable: true })
  categoryId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  referenceProductId!: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  title!: string | null;

  @Column({ type: 'text', nullable: true })
  specification!: string | null;

  @Column({ type: 'int', nullable: true })
  quantity!: number | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  unit!: RequestUnit | null;

  @Column({ type: 'date', nullable: true })
  neededOn!: string | null;

  /** Thời điểm có giờ phút (QĐ-23). */
  @Column({ type: 'timestamp', nullable: true })
  bidDeadline!: Date | null;

  /** Hạn nhận chào giá ban đầu, ghi lại ở lần gia hạn đầu tiên (QT-BG-20); null nếu chưa từng gia hạn. */
  @Column({ type: 'timestamp', nullable: true })
  originalBidDeadline!: Date | null;

  @Column({ type: 'varchar', length: 24, nullable: true })
  receiveMethod!: ReceiveMethod | null;

  @Column({ type: 'varchar', length: 11, nullable: true })
  deliveryTimeSlot!: DeliveryTimeSlot | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  deliveryAddress!: string | null;

  @Column({ type: 'int', nullable: true })
  desiredUnitPrice!: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  scope!: 'general' | 'targeted' | null;

  @Column({ type: 'uuid', nullable: true })
  targetArtisanId!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  contactName!: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  contactPhone!: string | null;

  @Column({ type: 'varchar', length: 254, nullable: true })
  contactEmail!: string | null;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'draft' })
  status!: RequestStatus;

  /** Tăng mỗi lần yêu cầu đổi; dùng cho thao tác lặp và xung đột. */
  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'timestamp', nullable: true })
  sentAt!: Date | null;

  /** Khách đóng nhận chào giá sớm, hoặc chấp nhận lúc còn đang nhận. */
  @Column({ type: 'timestamp', nullable: true })
  bidsClosedAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  coordinationRequestedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  cancelReason!: string | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  cancelledBy!: 'buyer' | 'admin' | null;

  @Column({ type: 'timestamp', nullable: true })
  acceptedAt!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  copiedFromId!: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}

/** Danh sách nhà vườn nhận, chốt tại thời điểm gửi (QT-BG-05). */
@Entity('quotation_invitations')
@Unique(['requestId', 'artisanId'])
export class Invitation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  requestId!: string;

  @Index()
  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'timestamp', nullable: true })
  declinedAt!: Date | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  declineReason!: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

export type BidStatus = 'submitted' | 'withdrawn' | 'chosen' | 'not_chosen' | 'expired';

/** Ràng buộc duy nhất là chốt chặn cuối cho "một chào giá mỗi nhà vườn mỗi yêu cầu" (KT-07). */
@Entity('bids')
@Unique(['requestId', 'artisanId'])
export class Bid {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  requestId!: string;

  @Index()
  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'int' })
  unitPrice!: number;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'date' })
  deliverableOn!: string;

  @Column({ type: 'date' })
  validUntil!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note!: string | null;

  @Column({ type: 'varchar', length: 12, default: 'submitted' })
  status!: BidStatus;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'timestamp' })
  submittedAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}

/** Các trường nghiệp vụ chỉ chắc chắn đầy đủ sau khi đã gửi. */
export type CompleteQuotationRequest = QuotationRequest & {
  categoryId: NonNullable<QuotationRequest['categoryId']>;
  title: NonNullable<QuotationRequest['title']>;
  specification: NonNullable<QuotationRequest['specification']>;
  quantity: NonNullable<QuotationRequest['quantity']>;
  unit: NonNullable<QuotationRequest['unit']>;
  neededOn: NonNullable<QuotationRequest['neededOn']>;
  bidDeadline: NonNullable<QuotationRequest['bidDeadline']>;
  receiveMethod: NonNullable<QuotationRequest['receiveMethod']>;
  scope: NonNullable<QuotationRequest['scope']>;
  contactName: NonNullable<QuotationRequest['contactName']>;
  contactPhone: NonNullable<QuotationRequest['contactPhone']>;
  contactEmail: NonNullable<QuotationRequest['contactEmail']>;
};

export function assertCompleteRequest(
  request: QuotationRequest,
): asserts request is CompleteQuotationRequest {
  if (
    [
      request.categoryId === null,
      request.title === null,
      request.specification === null,
      request.quantity === null,
      request.unit === null,
      request.neededOn === null,
      request.bidDeadline === null,
      request.receiveMethod === null,
      request.scope === null,
      request.contactName === null,
      request.contactPhone === null,
      request.contactEmail === null,
    ].some(Boolean)
  ) {
    throw conflict('Yêu cầu chưa có đủ dữ liệu nghiệp vụ.', 'REQUEST_INCOMPLETE');
  }
}
