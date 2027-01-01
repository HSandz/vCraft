import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { vndBigInt } from './valuation.js';

export type PlanStatus =
  'draft' | 'awaiting_buyer' | 'accepted' | 'rejected' | 'superseded' | 'expired';

@Entity('supply_plans')
@Index('IDX_4199b42734fd91cd9aec6c0877', ['requestId'])
@ForeignKey('accounts', ['createdById'], ['id'], {
  name: 'fk_supply_plans_createdById',
  onDelete: 'RESTRICT',
})
@ForeignKey('quotation_requests', ['requestId'], ['id'], {
  name: 'fk_supply_plans_requestId',
  onDelete: 'RESTRICT',
})
export class SupplyPlan {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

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
@Index('IDX_3f85d1f69897b156da44ca56d4', ['planId'])
@Index('plan_quote_line_unique', ['planId', 'bidId', 'rfqLineItemId'], {
  unique: true,
  where: '("rfqLineItemId" IS NOT NULL)',
})
@Check(
  'plan_line_quote_context',
  '(num_nonnulls("rfqLineItemId", "bidVersion") = ANY (ARRAY[0, 2]))',
)
@Check('supply_plan_lines_bidVersion_check', '("bidVersion" > 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'fk_supply_plan_lines_artisanId',
  onDelete: 'RESTRICT',
})
@ForeignKey('bids', ['bidId'], ['id'], { name: 'fk_supply_plan_lines_bidId', onDelete: 'RESTRICT' })
@ForeignKey('supply_plans', ['planId'], ['id'], {
  name: 'fk_supply_plan_lines_planId',
  onDelete: 'CASCADE',
})
@ForeignKey('rfq_line_items', ['rfqLineItemId'], ['id'], {
  name: 'supply_plan_lines_rfqLineItemId_fkey',
  onDelete: 'RESTRICT',
})
export class PlanLine {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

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
@Index('IDX_e78b6e823dc14c7f53806b1e6c', ['requestId'], { unique: true })
@Index('orders_deposit_due', ['depositDueAt'], { where: "(status = 'awaiting_deposit')" })
@Check('orders_commissionBps_check', '(("commissionBps" >= 0) AND ("commissionBps" <= 10000))')
@Check('orders_depositBps_check', '("depositBps" = ANY (ARRAY[3000, 10000]))')
@Check(
  'orders_status_check',
  "(status IN ('awaiting_deposit', 'in_production', 'delivered', 'disputed', 'completed', 'cancelled'))",
)
@ForeignKey('supply_plans', ['planId'], ['id'], { name: 'fk_orders_planId', onDelete: 'RESTRICT' })
@ForeignKey('quotation_requests', ['requestId'], ['id'], {
  name: 'fk_orders_requestId',
  onDelete: 'RESTRICT',
})
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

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

/** refId trỏ đến dòng yêu cầu đã chốt, hoặc lô giữ hàng với đơn một mặt hàng không có dòng. */
export interface DeliveryItem {
  refId: string;
  quantity: number;
}

@Entity('allocations')
@Index('IDX_51f7af2f9c9ccdddf83946a096', ['orderId'])
@Index('IDX_dfb2fa603c8045379261bf95f3', ['artisanId'])
@Index('allocations_inspection_due', ['inspectionEndsAt'], { where: "(status = 'delivered')" })
@Check(
  'allocation_phase2_status',
  "(status IN ('pending', 'in_production', 'packed', 'in_transit', 'delivered', 'confirmed', 'disputed', 'reallocated', 'cancelled'))",
)
@Check('allocations_valuationVnd_check', '("valuationVnd" > 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'fk_allocations_artisanId',
  onDelete: 'RESTRICT',
})
@ForeignKey('bids', ['bidId'], ['id'], { name: 'fk_allocations_bidId', onDelete: 'RESTRICT' })
@ForeignKey('orders', ['orderId'], ['id'], { name: 'fk_allocations_orderId', onDelete: 'RESTRICT' })
export class Allocation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  orderId!: string;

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

  /** Nguồn vườn bổ sung cho các dòng không ghim lô. Giữ nguyên hợp đồng gốc. */
  @Column({ type: 'jsonb', nullable: true })
  lineSources!: { rfqLineItemId: string; batchId: string }[] | null;

  @Column({ type: 'jsonb', nullable: true })
  deliveredItems!: DeliveryItem[] | null;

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
@Index('IDX_82e4c8bc1b3f67fbe898e8ad55', ['allocationId'])
@ForeignKey('allocations', ['allocationId'], ['id'], {
  name: 'fk_allocation_notes_allocationId',
  onDelete: 'CASCADE',
})
export class AllocationNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  allocationId!: string;

  @Column({ type: 'varchar', length: 1000 })
  note!: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

/** Lô hoa dùng để giao một phần phân bổ (QT-PB-16) kèm số lượng giữ chỗ. */
@Entity('allocation_batches')
@Check('chk_allocation_batches_qty', '("allocatedQty" >= 0)')
@ForeignKey('allocations', ['allocationId'], ['id'], {
  name: 'fk_allocation_batches_allocationId',
  onDelete: 'CASCADE',
})
@ForeignKey('batches', ['batchId'], ['id'], {
  name: 'fk_allocation_batches_batchId',
  onDelete: 'RESTRICT',
})
export class AllocationBatch {
  @PrimaryColumn({ type: 'uuid' })
  allocationId!: string;

  @PrimaryColumn({ type: 'uuid' })
  batchId!: string;

  @Column({ type: 'int', default: 0 })
  allocatedQty!: number;
}
