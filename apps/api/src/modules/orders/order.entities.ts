import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { vndBigInt } from './valuation.js';

export type PlanStatus =
  'draft' | 'awaiting_buyer' | 'accepted' | 'rejected' | 'superseded' | 'expired';

@Entity('supply_plans')
export class SupplyPlan {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  requestId!: string;

  @Column({ type: 'varchar', length: 16, default: 'draft' })
  status!: PlanStatus;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  rejectReason!: string | null;

  @Column({ type: 'uuid' })
  createdById!: string;

  @Column({ type: 'timestamp', nullable: true })
  sentAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  decidedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}

/** Một dòng phương án gắn với một chào giá; đơn giá và ngày giao là bản chụp lúc lập. */
@Entity('supply_plan_lines')
export class PlanLine {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  planId!: string;

  @Column({ type: 'uuid' })
  bidId!: string;

  @Column({ type: 'uuid', nullable: true })
  rfqLineItemId!: string | null;

  @Column({ type: 'int', nullable: true })
  bidVersion!: number | null;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'int' })
  unitPrice!: number;

  @Column({ type: 'date' })
  deliverableOn!: string;
}

/** Mỗi yêu cầu có tối đa một đơn hàng (ràng buộc duy nhất, KT-07). */
@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'uuid' })
  requestId!: string;

  @Column({ type: 'uuid', nullable: true })
  planId!: string | null;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'bigint', transformer: vndBigInt })
  totalValue!: number;

  @Column({ type: 'varchar', length: 24, nullable: true })
  status!:
    | 'awaiting_deposit'
    | 'in_production'
    | 'delivered'
    | 'disputed'
    | 'completed'
    | 'cancelled'
    | null;

  @Column({ type: 'timestamptz', nullable: true })
  depositDueAt!: Date | null;

  @Column({ type: 'int', default: 3000 })
  depositBps!: number;

  @Column({ type: 'int', default: 300 })
  commissionBps!: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

export type AllocationStatus =
  | 'pending'
  | 'in_production'
  | 'packed'
  | 'in_transit'
  | 'delivered'
  | 'confirmed'
  | 'disputed'
  | 'reallocated'
  | 'cancelled';

@Entity('allocations')
export class Allocation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  orderId!: string;

  @Index()
  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'uuid' })
  bidId!: string;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'int' })
  unitPrice!: number;

  /** Ngày giao cam kết, lấy từ chào giá. */
  @Column({ type: 'date' })
  committedOn!: string;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status!: AllocationStatus;

  @Column({ type: 'date', nullable: true })
  startedOn!: string | null;

  @Column({ type: 'date', nullable: true })
  deliveredOn!: string | null;

  @Column({ type: 'int', nullable: true })
  deliveredQty!: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  shortfallReason!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  cancelReason!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  receivedAt!: Date | null;

  @Column({ type: 'bigint', nullable: true })
  valuationVnd!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  contractSnapshot!: {
    farmName: string;
    productName: string | null;
    bundleSize: number | null;
    unit: string | null;
    lines?: {
      rfqLineItemId: string;
      title: string;
      productId: string | null;
      variantId: string | null;
      unit: string;
      quantity: number;
      unitPriceVnd: string;
      batchId: string | null;
    }[];
  } | null;

  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  inspectionEndsAt!: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}

@Entity('allocation_notes')
export class AllocationNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  allocationId!: string;

  @Column({ type: 'varchar', length: 1000 })
  note!: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

/** Lô hoa dùng để giao một phần phân bổ (QT-PB-16) kèm số lượng giữ chỗ. */
@Entity('allocation_batches')
export class AllocationBatch {
  @PrimaryColumn({ type: 'uuid' })
  allocationId!: string;

  @PrimaryColumn({ type: 'uuid' })
  batchId!: string;

  @Column({ type: 'int', default: 0 })
  allocatedQty!: number;
}
