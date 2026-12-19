import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { vndBigInt } from './valuation.js';

/** Chờ xác nhận → Đã áp dụng, Bị từ chối, Đã rút (BQL) hoặc Hết hiệu lực (QT-PB-18, QĐ-18). */
export type ReallocationStatus = 'pending' | 'applied' | 'declined' | 'withdrawn' | 'expired';

/**
 * Đề nghị điều phối lại sau khi khách đã chấp nhận (QT-PB-18): BQL chuyển một phần số lượng của một phần phân bổ
 * sang nhà vườn khác đã chào giá cho cùng yêu cầu. Giá và ngày giao của phần mới lấy từ chào giá của nhà vườn
 * nhận và được chụp lại tại đây. Chỉ khi đủ xác nhận (nhà vườn nhận; thêm khách mua nếu tổng giá trị tăng) mới áp
 * dụng, trong một giao dịch dưới khóa của yêu cầu. Mỗi phần nguồn có tối đa một đề nghị đang chờ (chỉ mục
 * duy nhất từng phần trong migration là chốt chặn cuối).
 */
@Entity('reallocation_proposals')
@Index('IDX_reallocation_proposals_orderId', ['orderId'])
@Index('IDX_reallocation_proposals_receiverArtisanId', ['receiverArtisanId'])
@Index('IDX_reallocation_proposals_requestId', ['requestId'])
@Index('IDX_reallocation_proposals_sourceAllocationId', ['sourceAllocationId'])
@Index('UQ_reallocation_proposals_pending_source', ['sourceAllocationId'], {
  unique: true,
  where: "(status = 'pending')",
})
@ForeignKey('allocations', ['appliedAllocationId'], ['id'], {
  name: 'fk_reallocation_proposals_appliedAllocationId',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['createdById'], ['id'], {
  name: 'fk_reallocation_proposals_createdById',
  onDelete: 'RESTRICT',
})
@ForeignKey('orders', ['orderId'], ['id'], {
  name: 'fk_reallocation_proposals_orderId',
  onDelete: 'RESTRICT',
})
@ForeignKey('artisan_profiles', ['receiverArtisanId'], ['id'], {
  name: 'fk_reallocation_proposals_receiverArtisanId',
  onDelete: 'RESTRICT',
})
@ForeignKey('bids', ['receiverBidId'], ['id'], {
  name: 'fk_reallocation_proposals_receiverBidId',
  onDelete: 'RESTRICT',
})
@ForeignKey('quotation_requests', ['requestId'], ['id'], {
  name: 'fk_reallocation_proposals_requestId',
  onDelete: 'RESTRICT',
})
@ForeignKey('allocations', ['sourceAllocationId'], ['id'], {
  name: 'fk_reallocation_proposals_sourceAllocationId',
  onDelete: 'RESTRICT',
})
export class ReallocationProposal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  orderId!: string;

  @Column({ type: 'uuid' })
  requestId!: string;

  @Column({ type: 'uuid' })
  sourceAllocationId!: string;

  @Column({ type: 'uuid' })
  receiverArtisanId!: string;

  @Column({ type: 'uuid' })
  receiverBidId!: string;

  @Column({ type: 'int' })
  quantity!: number;

  /** Đơn giá và ngày giao của phần mới: chụp từ chào giá của nhà vườn nhận. */
  @Column({ type: 'int' })
  unitPrice!: number;

  @Column({ type: 'date' })
  committedOn!: string;

  @Column({ type: 'varchar', length: 500 })
  reason!: string;

  @Column({ type: 'varchar', length: 10, default: 'pending' })
  status!: ReallocationStatus;

  /** Khách mua phải xác nhận khi tổng giá trị đơn tăng (giá nhận cao hơn giá phần nguồn). */
  @Column({ type: 'boolean', default: false })
  buyerRequired!: boolean;

  /** Thay đổi tổng giá trị đơn nếu áp dụng: số lượng × (giá nhận − giá phần nguồn). */
  @Column({ type: 'bigint', default: 0, transformer: vndBigInt })
  valueDelta!: number;

  @Column({ type: 'timestamp', nullable: true })
  receiverConfirmedAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  buyerConfirmedAt!: Date | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  declinedBy!: 'receiver' | 'buyer' | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  declineReason!: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  expiredReason!: string | null;

  /** Phần phân bổ mới của nhà vườn nhận, có khi đã áp dụng. */
  @Column({ type: 'uuid', nullable: true })
  appliedAllocationId!: string | null;

  @Column({ type: 'uuid' })
  createdById!: string;

  @Column({ type: 'timestamp', nullable: true })
  decidedAt!: Date | null;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
