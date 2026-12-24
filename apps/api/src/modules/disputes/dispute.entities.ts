import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type DisputeReason =
  | 'damaged_in_transit'
  | 'wilted_or_poor_quality'
  | 'wrong_variety_or_spec'
  | 'short_quantity'
  | 'never_arrived';
export type DisputeStatus =
  'draft' | 'awaiting_vendor_response' | 'under_mediation' | 'resolved' | 'closed';
export type DisputeVerdict = 'full_refund' | 'partial_refund' | 'replacement' | 'rejected';

/** Tranh chấp/khiếu nại có luồng phản hồi của nhà vườn và quyết định của BQL (đơn sỉ và đơn lẻ). */
@Entity('disputes')
@Index('dispute_one_live', ['allocationId'], { unique: true, where: "(status <> 'closed')" })
@Index('dispute_vendor_due', ['vendorResponseDueAt'], {
  where: "(status = 'awaiting_vendor_response')",
})
@Index('retail_dispute_live', ['retailOrderId'], {
  unique: true,
  where: '(("retailOrderId" IS NOT NULL) AND (status <> \'closed\'))',
})
@Check('dispute_order_context', '(num_nonnulls("allocationId", "retailOrderId") = 1)')
@Check(
  'disputes_reason_check',
  "(reason IN ('damaged_in_transit', 'wilted_or_poor_quality', 'wrong_variety_or_spec', 'short_quantity', 'never_arrived'))",
)
@Check('disputes_refundVnd_check', '("refundVnd" >= 0)')
@Check('disputes_requestedRefundVnd_check', '("requestedRefundVnd" > 0)')
@Check(
  'disputes_requestedRemedy_check',
  "((\"requestedRemedy\") IN ('partial_refund', 'full_refund', 'replacement_delivery'))",
)
@Check(
  'disputes_status_check',
  "(status IN ('draft', 'awaiting_vendor_response', 'under_mediation', 'resolved', 'closed'))",
)
@Check(
  'disputes_verdict_check',
  "(verdict IN ('full_refund', 'partial_refund', 'replacement', 'rejected'))",
)
@ForeignKey('allocations', ['allocationId'], ['id'], {
  name: 'disputes_allocationId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['buyerId'], ['id'], {
  name: 'disputes_buyerId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('retail_orders', ['retailOrderId'], ['id'], {
  name: 'disputes_retailOrderId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['verdictById'], ['id'], {
  name: 'disputes_verdictById_fkey',
  onDelete: 'RESTRICT',
})
export class Dispute {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: true })
  allocationId!: string | null;

  @Column({ type: 'uuid' })
  buyerId!: string;

  @Column({ type: 'varchar', length: 32 })
  reason!: DisputeReason;

  @Column({ type: 'varchar', length: 24 })
  requestedRemedy!: string;

  @Column({ type: 'bigint', nullable: true })
  requestedRefundVnd!: string | null;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'text', nullable: true })
  vendorResponse!: string | null;

  @Column({ type: 'varchar', length: 24 })
  status!: DisputeStatus;

  @Column({ type: 'timestamptz', nullable: true })
  vendorResponseDueAt!: Date | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  verdict!: DisputeVerdict | null;

  @Column({ type: 'text', nullable: true })
  verdictNote!: string | null;

  @Column({ type: 'bigint', nullable: true })
  refundVnd!: string | null;

  @Column({ type: 'uuid', nullable: true })
  verdictById!: string | null;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'uuid', nullable: true })
  retailOrderId!: string | null;

  /** Hạn giao bù tính từ lúc quyết toán; còn giữ sau khi mở lại để chặn phán quyết giao bù lần hai. */
  @Column({ type: 'timestamptz', nullable: true })
  replacementDueAt!: Date | null;
}
