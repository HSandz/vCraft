import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type ComplaintStatus = 'open' | 'closed';

/**
 * Phản ánh của khách mua gửi BQL về một phần phân bổ (QT-PB-17). Không đổi trạng thái đơn hay phần phân bổ.
 * Chỉ khách mua của đơn và BQL thấy; nhà vườn không thấy. Chỉ mục duy nhất một phần có tối đa một phản ánh
 * đang mở (khai báo trong migration) là chốt chặn cuối; kiểm tra chính nằm trong khóa của yêu cầu gốc.
 */
@Entity('order_complaints')
@Index('IDX_order_complaints_allocationId', ['allocationId'])
@Index('IDX_order_complaints_buyerId', ['buyerId'])
@Index('IDX_order_complaints_orderId', ['orderId'])
@Index('UQ_order_complaints_open_allocation', ['allocationId'], {
  unique: true,
  where: "(status = 'open')",
})
@ForeignKey('allocations', ['allocationId'], ['id'], {
  name: 'fk_order_complaints_allocationId',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['buyerId'], ['id'], {
  name: 'fk_order_complaints_buyerId',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['closedById'], ['id'], {
  name: 'fk_order_complaints_closedById',
  onDelete: 'RESTRICT',
})
@ForeignKey('orders', ['orderId'], ['id'], {
  name: 'fk_order_complaints_orderId',
  onDelete: 'RESTRICT',
})
export class OrderComplaint {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  orderId!: string;

  @Column({ type: 'uuid' })
  allocationId!: string;

  @Column({ type: 'uuid' })
  buyerId!: string;

  @Column({ type: 'varchar', length: 1000 })
  content!: string;

  @Column({ type: 'varchar', length: 8, default: 'open' })
  status!: ComplaintStatus;

  /** Tăng mỗi lần phản ánh đổi (đóng); dùng cho kiểm tra phiên bản (QT-DT-03). */
  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  reply!: string | null;

  @Column({ type: 'uuid', nullable: true })
  closedById!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  closedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
