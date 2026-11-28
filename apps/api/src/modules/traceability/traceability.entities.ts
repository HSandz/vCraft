import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

export type BatchStatus = 'draft' | 'published' | 'closed' | 'revoked';

@Entity('batches')
export class Batch {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Mã lô đọc được bằng mắt, không đổi; cũng là phần cuối URL trong mã QR. */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 24 })
  code!: string;

  @Index()
  @Column({ type: 'uuid' })
  productId!: string;

  @Index()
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
@Unique(['batchId', 'requestKey'])
export class Milestone {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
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
