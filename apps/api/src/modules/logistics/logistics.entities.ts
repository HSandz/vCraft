import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { DeliveryItem } from '../orders/order.entities.js';

/** Bảng kê chuyến giao: một mã gom nhiều lô hàng giao cùng chuyến. */
@Entity('shipment_manifests')
@ForeignKey('accounts', ['createdById'], ['id'], {
  name: 'shipment_manifests_createdById_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('orders', ['orderId'], ['id'], {
  name: 'shipment_manifests_orderId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['shipperId'], ['id'], {
  name: 'shipment_manifests_shipperId_fkey',
  onDelete: 'RESTRICT',
})
export class ShipmentManifest {
  @PrimaryGeneratedColumn('uuid')
  code!: string;

  @Column({ type: 'uuid' })
  orderId!: string;

  @Column({ type: 'uuid' })
  shipperId!: string;

  @Column({ type: 'uuid' })
  createdById!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

export type ShipmentMode = 'pickup' | 'farm_delivery' | 'cooperative_cold_truck' | '3pl';
export type ShipmentStatus = 'planned' | 'in_transit' | 'delivered' | 'cancelled';

/** Chuyến giao của một phần phân bổ hoặc đơn lẻ: OTP nhận hàng, số lượng đã giao, ảnh bàn giao. */
@Entity('shipments')
@Unique('shipments_replacementDisputeId_key', ['replacementDisputeId'])
@Index('shipment_allocation', ['allocationId'])
@Index('shipment_shipper', ['shipperId'])
@Check(
  'shipment_delivered_quantity',
  '((status <> \'delivered\') OR (("replacementDisputeId" IS NULL) AND ("deliveredQty" > 0)) OR (("replacementDisputeId" IS NOT NULL) AND ("deliveredQty" = 0)))',
)
@Check('shipments_check', '(("deliveredQty" >= 0) AND ("deliveredQty" <= "plannedQty"))')
@Check(
  'shipments_check1',
  '((status <> \'delivered\') OR (("otpVerifiedAt" IS NOT NULL) AND ("deliveredAt" IS NOT NULL) AND ("recipientName" IS NOT NULL)))',
)
@Check(
  'shipments_mode_check',
  "(mode IN ('pickup', 'farm_delivery', 'cooperative_cold_truck', '3pl'))",
)
@Check('shipments_plannedQty_check', '("plannedQty" > 0)')
@Check('shipments_status_check', "(status IN ('planned', 'in_transit', 'delivered', 'cancelled'))")
@Check(
  'shipments_timeSlot_check',
  "((\"timeSlot\") IN ('04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'))",
)
@ForeignKey('allocations', ['allocationId'], ['id'], {
  name: 'shipments_allocationId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('shipment_manifests', ['manifestCode'], ['code'], {
  name: 'shipments_manifestCode_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('disputes', ['replacementDisputeId'], ['id'], {
  name: 'shipments_replacementDisputeId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['shipperId'], ['id'], {
  name: 'shipments_shipperId_fkey',
  onDelete: 'RESTRICT',
})
export class Shipment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  allocationId!: string;

  @Column({ type: 'varchar', length: 24 })
  mode!: ShipmentMode;

  @Column({ type: 'varchar', length: 11 })
  timeSlot!: string;

  @Column({ type: 'date', nullable: true })
  scheduledOn!: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  changeNote!: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  agreedAddress!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  items!: DeliveryItem[] | null;

  @Column({ type: 'uuid', nullable: true })
  shipperId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  manifestCode!: string | null;

  @Column({ type: 'int' })
  plannedQty!: number;

  @Column({ type: 'int', default: 0 })
  deliveredQty!: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  recipientName!: string | null;

  @Column({ type: 'text', nullable: true })
  deliveryOtpHash!: string | null;

  @Column({ type: 'text', nullable: true })
  deliveryOtpSecret!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  otpVerifiedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  podNotes!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt!: Date | null;

  @Column({ type: 'varchar', length: 16, default: 'planned' })
  status!: ShipmentStatus;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'uuid', nullable: true })
  replacementDisputeId!: string | null;
}
