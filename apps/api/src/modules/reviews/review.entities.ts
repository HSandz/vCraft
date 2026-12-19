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
import { numeric } from '../../common/columns.js';
import { vndBigInt } from '../orders/valuation.js';

export type ReviewStatus = 'published' | 'hidden';

@Entity('farm_metrics')
@Check('farm_metrics_completedOrdersCount_check', '("completedOrdersCount" >= 0)')
@Check('farm_metrics_reviewCount_check', '("reviewCount" >= 0)')
@Check('farm_metrics_totalUnitsSold_check', '("totalUnitsSold" >= 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'farm_metrics_artisanId_fkey',
  onDelete: 'CASCADE',
})
export class FarmMetrics {
  @PrimaryColumn({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'decimal', precision: 3, scale: 2, default: 0, transformer: numeric })
  averageRating!: number;

  @Column({ type: 'int', default: 0 })
  reviewCount!: number;

  @Column({ type: 'int', default: 0 })
  completedOrdersCount!: number;

  @Column({ type: 'bigint', default: 0, transformer: vndBigInt })
  totalUnitsSold!: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true, transformer: numeric })
  onTimeDeliveryRate!: number | null;

  @Column({ type: 'int', nullable: true })
  medianResponseMinutes!: number | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}

@Entity('reviews')
@Index('idx_reviews_artisan_status', ['artisanId', 'status', 'createdAt'])
@Index('idx_reviews_buyer', ['buyerId'])
@Index('review_retail_purchase_unique', ['retailOrderId'], {
  unique: true,
  where: '("retailOrderId" IS NOT NULL)',
})
@Index('review_tour_booking_unique', ['tourBookingId'], {
  unique: true,
  where: '("tourBookingId" IS NOT NULL)',
})
@Index('uq_reviews_allocation', ['allocationId'], {
  unique: true,
  where: '("allocationId" IS NOT NULL)',
})
@Check(
  'review_order_context',
  '(num_nonnulls("allocationId", "retailOrderId", "tourBookingId") <= 1)',
)
@Check('reviews_freshnessRating_check', '(("freshnessRating" >= 1) AND ("freshnessRating" <= 5))')
@Check('reviews_overallRating_check', '(("overallRating" >= 1) AND ("overallRating" <= 5))')
@Check('reviews_packagingRating_check', '(("packagingRating" >= 1) AND ("packagingRating" <= 5))')
@Check('reviews_status_check', "(status IN ('published', 'hidden'))")
@Check(
  'reviews_timelinessRating_check',
  '(("timelinessRating" >= 1) AND ("timelinessRating" <= 5))',
)
@ForeignKey('allocations', ['allocationId'], ['id'], {
  name: 'reviews_allocationId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'reviews_artisanId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['buyerId'], ['id'], { name: 'reviews_buyerId_fkey', onDelete: 'RESTRICT' })
@ForeignKey('accounts', ['moderatedById'], ['id'], {
  name: 'reviews_moderatedById_fkey',
  onDelete: 'SET NULL',
})
@ForeignKey('orders', ['orderId'], ['id'], { name: 'reviews_orderId_fkey', onDelete: 'RESTRICT' })
@ForeignKey('retail_orders', ['retailOrderId'], ['id'], {
  name: 'reviews_retailOrderId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('tour_bookings', ['tourBookingId'], ['id'], {
  name: 'reviews_tourBookingId_fkey',
  onDelete: 'RESTRICT',
})
export class Review {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'uuid' })
  buyerId!: string;

  @Column({ type: 'uuid', nullable: true })
  orderId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  allocationId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  retailOrderId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  tourBookingId!: string | null;

  @Column({ type: 'smallint' })
  overallRating!: number;

  @Column({ type: 'smallint' })
  freshnessRating!: number;

  @Column({ type: 'smallint' })
  packagingRating!: number;

  @Column({ type: 'smallint' })
  timelinessRating!: number;

  @Column({ type: 'text', nullable: true })
  comment!: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  contextLabel!: string | null;

  @Column({ type: 'text', nullable: true })
  vendorReply!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  vendorRepliedAt!: Date | null;

  @Column({ type: 'varchar', length: 16, default: 'published' })
  status!: ReviewStatus;

  @Column({ type: 'text', nullable: true })
  moderationReason!: string | null;

  @Column({ type: 'uuid', nullable: true })
  moderatedById!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
