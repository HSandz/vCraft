import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import type { GatewayProvider } from '../payments/gateways.js';

/** Giỏ hàng bán lẻ của tài khoản hoặc khách vãng lai (băm mã khách). */
@Entity('carts')
@Unique('carts_accountId_key', ['accountId'])
@Unique('carts_guestTokenHash_key', ['guestTokenHash'])
@Check('carts_check', '(num_nonnulls("accountId", "guestTokenHash") = 1)')
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'carts_accountId_fkey',
  onDelete: 'CASCADE',
})
export class Cart {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: true })
  accountId!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  guestTokenHash!: string | null;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

/** Dòng hàng trong giỏ bán lẻ: biến thể, lô và số lượng. */
@Entity('cart_items')
@Unique('cart_variant_batch', ['cartId', 'variantId', 'batchId']) // NULLS NOT DISTINCT trong migration (TypeORM chưa mô tả được)
@Check('cart_items_quantity_check', '((quantity >= 1) AND (quantity <= 1000000))')
@ForeignKey('batches', ['batchId'], ['id'], {
  name: 'cart_items_batchId_fkey',
  onDelete: 'SET NULL',
})
@ForeignKey('carts', ['cartId'], ['id'], { name: 'cart_items_cartId_fkey', onDelete: 'CASCADE' })
@ForeignKey('product_variants', ['variantId'], ['id'], {
  name: 'cart_items_variantId_fkey',
  onDelete: 'CASCADE',
})
export class CartItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  cartId!: string;

  @Column({ type: 'uuid' })
  variantId!: string;

  @Column({ type: 'uuid', nullable: true })
  batchId!: string | null;

  @Column({ type: 'int' })
  quantity!: number;
}

/** Nhóm thanh toán một lần cho nhiều đơn lẻ (mỗi nhà vườn một đơn). */
@Entity('retail_checkout_groups')
@ForeignKey('accounts', ['buyerId'], ['id'], {
  name: 'retail_checkout_groups_buyerId_fkey',
  onDelete: 'RESTRICT',
})
export class RetailCheckoutGroup {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  buyerId!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Ảnh chụp địa chỉ giao hàng lúc đặt (sao chép từ địa chỉ đã lưu, không đổi theo sổ địa chỉ). */
export interface DeliveryAddressSnapshot {
  recipientName: string;
  recipientPhone: string;
  address: string;
  ward: string;
  district: string;
  province?: string;
  lat?: number | null;
  lng?: number | null;
}

export const RETAIL_ORDER_STATUSES = [
  'pending_payment',
  'confirmed',
  'preparing',
  'in_transit',
  'delivered',
  'completed',
  'disputed',
  'refunded',
  'cancelled',
] as const;
export type RetailOrderStatus = (typeof RETAIL_ORDER_STATUSES)[number];

/** Đơn bán lẻ của một nhà vườn trong nhóm thanh toán. */
@Entity('retail_orders')
@Unique('retail_orders_checkoutGroupId_artisanId_key', ['checkoutGroupId', 'artisanId'])
@Unique('retail_orders_code_key', ['code'])
@Index('retail_buyer_order', ['buyerId', 'createdAt'])
@Index('retail_farm_order', ['artisanId', 'createdAt'])
@Index('retail_inspection', ['inspectionEndsAt'], { where: "(status = 'delivered')" })
@Index('retail_unpaid', ['paymentExpiresAt'], { where: "(status = 'pending_payment')" })
@Check('retail_orders_check', '("totalVnd" = ("subtotalVnd" + "shippingFeeVnd"))')
@Check(
  'retail_orders_commissionBps_check',
  '(("commissionBps" >= 0) AND ("commissionBps" <= 10000))',
)
@Check(
  'retail_orders_paymentMethod_check',
  "((\"paymentMethod\") IN ('vietqr', 'vnpay', 'momo', 'sepay', 'cod'))",
)
@Check('retail_orders_shippingFeeVnd_check', '("shippingFeeVnd" >= 0)')
@Check(
  'retail_orders_status_check',
  "(status IN ('pending_payment', 'confirmed', 'preparing', 'in_transit', 'delivered', 'completed', 'disputed', 'refunded', 'cancelled'))",
)
@Check('retail_orders_subtotalVnd_check', '("subtotalVnd" > 0)')
@Check(
  'retail_orders_timeSlot_check',
  "((\"timeSlot\") IN ('04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'))",
)
@Check('retail_orders_version_check', '(version > 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'retail_orders_artisanId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['buyerId'], ['id'], {
  name: 'retail_orders_buyerId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('retail_checkout_groups', ['checkoutGroupId'], ['id'], {
  name: 'retail_orders_checkoutGroupId_fkey',
  onDelete: 'RESTRICT',
})
export class RetailOrder {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /**
   * Mã đơn "BL-" + 16 ký tự hoa. Mặc định thật nằm ở migration 1795737000000-commercial-retail
   * (`'BL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))`); chuỗi dưới đây là dạng
   * TypeORM đọc ngược từ CSDL (đã bỏ ép kiểu) để schema builder thấy khớp. Không dùng để tạo cột.
   */
  @Column({
    type: 'varchar',
    length: 24,
    default: () => "('BL-'|| upper(substr(replace((gen_random_uuid()), '-', ''), 1, 16)))",
  })
  code!: string;

  @Column({ type: 'uuid' })
  buyerId!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'uuid' })
  checkoutGroupId!: string;

  @Column({ type: 'varchar', length: 24 })
  status!: RetailOrderStatus;

  @Column({ type: 'varchar', length: 8 })
  paymentMethod!: GatewayProvider | 'cod';

  @Column({ type: 'jsonb' })
  deliveryAddressSnapshot!: DeliveryAddressSnapshot;

  @Column({ type: 'varchar', length: 11 })
  timeSlot!: string;

  @Column({ type: 'timestamptz', nullable: true })
  reportedMissingAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  missingAcknowledgedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  missingRemindedAt!: Date | null;

  @Column({ type: 'bigint' })
  subtotalVnd!: string;

  @Column({ type: 'bigint' })
  shippingFeeVnd!: string;

  @Column({ type: 'bigint' })
  totalVnd!: string;

  @Column({ type: 'int', default: 500 })
  commissionBps!: number;

  @Column({ type: 'boolean', default: false })
  isSampleOrder!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  paymentExpiresAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  inspectionEndsAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'varchar', length: 64, nullable: true })
  otpHash!: string | null;

  @Column({ type: 'text', nullable: true })
  otpEncrypted!: string | null;

  @Column({ type: 'int', default: 0 })
  otpAttempts!: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  recipientName!: string | null;

  @Column({ type: 'int', default: 1 })
  version!: number;
}

/** Dòng hàng của đơn lẻ, kèm biến thể và lô giữ chỗ. */
@Entity('retail_order_items')
@Unique('order_variant_batch', ['retailOrderId', 'variantId', 'batchId']) // NULLS NOT DISTINCT trong migration (TypeORM chưa mô tả được)
@Check('retail_order_items_check', '("lineTotalVnd" = ("unitPriceVnd" * quantity))')
@Check('retail_order_items_quantity_check', '(quantity > 0)')
@Check('retail_order_items_unitPriceVnd_check', '("unitPriceVnd" > 0)')
@ForeignKey('batches', ['batchId'], ['id'], {
  name: 'retail_order_items_batchId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('products', ['productId'], ['id'], {
  name: 'retail_order_items_productId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('retail_orders', ['retailOrderId'], ['id'], {
  name: 'retail_order_items_retailOrderId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('product_variants', ['variantId'], ['id'], {
  name: 'retail_order_items_variantId_fkey',
  onDelete: 'RESTRICT',
})
export class RetailOrderItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  retailOrderId!: string;

  @Column({ type: 'uuid' })
  productId!: string;

  @Column({ type: 'uuid' })
  variantId!: string;

  @Column({ type: 'uuid', nullable: true })
  batchId!: string | null;

  @Column({ type: 'varchar', length: 270 })
  titleSnapshot!: string;

  @Column({ type: 'varchar', length: 8 })
  unitSnapshot!: string;

  @Column({ type: 'int', nullable: true })
  bundleSizeSnapshot!: number | null;

  @Column({ type: 'bigint' })
  unitPriceVnd!: string;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'bigint' })
  lineTotalVnd!: string;

  @Column({ type: 'boolean' })
  isSample!: boolean;
}
