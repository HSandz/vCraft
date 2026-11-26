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

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

export type AllocationStatus = 'pending' | 'in_production' | 'delivered' | 'cancelled';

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

/** Lô hoa dùng để giao một phần phân bổ (QT-PB-16). */
@Entity('allocation_batches')
export class AllocationBatch {
  @PrimaryColumn({ type: 'uuid' })
  allocationId!: string;

  @PrimaryColumn({ type: 'uuid' })
  batchId!: string;
}
