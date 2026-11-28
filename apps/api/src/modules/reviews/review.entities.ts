import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { numeric } from '../../common/columns.js';
import { vndBigInt } from '../orders/valuation.js';

export type ReviewStatus = 'published' | 'hidden';

@Entity('farm_metrics')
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
@Index(['artisanId', 'status', 'createdAt'])
export class Review {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Index()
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
