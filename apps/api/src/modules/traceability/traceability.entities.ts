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

export type BatchStatus = 'draft' | 'published' | 'closed' | 'revoked';

@Entity('batches')
@Index('IDX_01b37f16136f540d023b136d70', ['artisanId'])
@Index('IDX_4c9f441d3c72ff374f73dfbd84', ['code'], { unique: true })
@Index('IDX_e196ad8d0c5147f6e6c5694838', ['productId'])
@Check(
  'chk_batches_capacity',
  '((COALESCE("harvestedQty", "expectedQty") IS NULL) OR ("reservedQty" <= COALESCE("harvestedQty", "expectedQty")))',
)
@Check('chk_batches_delivered_nonneg', '("deliveredQty" >= 0)')
@Check(
  'chk_batches_delivered_reservation',
  '(("deliveredQty" <= "reservedQty") AND ("reservedQty" <= COALESCE("harvestedQty", "expectedQty", 0)))',
)
@Check('chk_batches_harvested_nonneg', '(("harvestedQty" IS NULL) OR ("harvestedQty" >= 0))')
@Check('chk_batches_reserved_nonneg', '("reservedQty" >= 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'fk_batches_artisanId',
  onDelete: 'RESTRICT',
})
@ForeignKey('products', ['productId'], ['id'], {
  name: 'fk_batches_productId',
  onDelete: 'RESTRICT',
})
export class Batch {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Mã lô đọc được bằng mắt, không đổi; cũng là phần cuối URL trong mã QR. */
  @Column({ type: 'varchar', length: 24 })
  code!: string;

  @Column({ type: 'uuid' })
  productId!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  variety!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  area!: string | null;

  @Column({ type: 'date' })
  startDate!: string;

  @Column({ type: 'int', nullable: true })
  expectedQty!: number | null;

  @Column({ type: 'int', nullable: true })
  harvestedQty!: number | null;

  @Column({ type: 'int', default: 0 })
  reservedQty!: number;

  @Column({ type: 'int', default: 0 })
  deliveredQty!: number;

  @Column({ type: 'varchar', length: 8, nullable: true })
  expectedUnit!: string | null;

  @Column({ type: 'date', nullable: true })
  expectedHarvestOn!: string | null;

  @Column({ type: 'date', nullable: true })
  saleEndsOn!: string | null;

  @Column({ type: 'text', nullable: true })
  story!: string | null;

  @Column({ type: 'varchar', length: 12, default: 'draft' })
  status!: BatchStatus;

  @Column({ type: 'varchar', length: 12, nullable: true })
  statusBeforeRevoke!: BatchStatus | null;

  @Column({ type: 'text', nullable: true })
  revokeReason!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  publishedAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  closedAt!: Date | null;

  /** "Cập nhật gần nhất" hiển thị trên trang truy xuất (QT-TX-08, QT-TX-11). */
  @Column({ type: 'timestamp' })
  contentUpdatedAt!: Date;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}

@Entity('milestones')
@Unique('UQ_695a2e1b3d6f0e3df1633f561e8', ['batchId', 'requestKey'])
@Index('IDX_1cd8fc77a78aa37f02b6c93605', ['batchId'])
@ForeignKey('accounts', ['authorId'], ['id'], {
  name: 'fk_milestones_authorId',
  onDelete: 'RESTRICT',
})
@ForeignKey('batches', ['batchId'], ['id'], { name: 'fk_milestones_batchId', onDelete: 'CASCADE' })
export class Milestone {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  batchId!: string;

  @Column({ type: 'varchar', length: 120 })
  stage!: string;

  @Column({ type: 'date' })
  doneOn!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  /** Khóa do client sinh; gửi lại cùng khóa không tạo mốc trùng. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  requestKey!: string | null;

  @Column({ type: 'uuid', nullable: true })
  authorId!: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
