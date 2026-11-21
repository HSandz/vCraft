import {
  Column,
  CreateDateColumn,
  Entity,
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
export class OrderComplaint {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  orderId!: string;

  @Index()
  @Column({ type: 'uuid' })
  allocationId!: string;

  @Index()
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
