import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { numeric } from '../../common/columns.js';
import type { FarmStatus } from '../auth/auth.types.js';

export interface VisitDay {
  /** "HH:MM"; null nghĩa là nghỉ cả ngày. */
  open: string;
  close: string;
}

/**
 * Hồ sơ nhà vườn gồm hai phần (QĐ-22): phần đăng ký (BQL duyệt) và phần công khai
 * (chỉ sửa khi nhà vườn Hoạt động). Thông tin tham quan và vị trí thuộc phần công khai.
 */
@Entity('artisan_profiles')
export class ArtisanProfile {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'uuid' })
  accountId!: string;

  /** Sinh một lần, không đổi khi đổi tên (QT-HS-08). */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100 })
  slug!: string;

  /** Trạng thái duyệt/hoạt động của nhà vườn, tách khỏi trạng thái tài khoản chủ (plans/003). */
  @Index()
  @Column({ type: 'varchar', length: 16 })
  status!: FarmStatus;

  /** Lý do từ chối hoặc tạm ngưng. */
  @Column({ type: 'text', nullable: true })
  statusReason!: string | null;

  /** Tăng mỗi lần phần đăng ký thay đổi; quyết định duyệt gắn với phiên bản đã xem (QT-HS-04). */
  @Column({ type: 'int', default: 1 })
  version!: number;

  // --- phần đăng ký ---
  @Column({ type: 'varchar', length: 120 })
  ownerName!: string;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({ type: 'varchar', length: 255 })
  address!: string;

  @Column({ type: 'uuid' })
  mainCategoryId!: string;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'text', nullable: true })
  reviewReason!: string | null;

  @Column({ type: 'uuid', nullable: true })
  reviewedBy!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  reviewedAt!: Date | null;

  // --- tài khoản ngân hàng nhận thanh toán (riêng tư, KYC) ---
  @Column({ type: 'varchar', length: 32, nullable: true })
  bankCode!: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  bankAccountNumber!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  bankAccountHolder!: string | null;

  // --- phần công khai ---
  @Column({ type: 'text', nullable: true })
  story!: string | null;

  @Column({ type: 'int', nullable: true })
  foundedYear!: number | null;

  @Column({ type: 'int', nullable: true })
  generations!: number | null;

  @Column({ type: 'boolean', default: false })
  showPhone!: boolean;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true, transformer: numeric })
  lat!: number | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true, transformer: numeric })
  lng!: number | null;

  @Column({ type: 'boolean', default: false })
  outsideArea!: boolean;

  // --- thông tin tham quan (MAP-02) ---
  @Column({ type: 'boolean', default: false })
  visitEnabled!: boolean;

  /** Mảng 7 phần tử theo thứ trong tuần (0 = Chủ nhật), null là nghỉ. */
  @Column({ type: 'simple-json', nullable: true })
  visitSchedule!: (VisitDay | null)[] | null;

  @Column({ type: 'simple-json', nullable: true })
  visitActivities!: string[] | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  visitFee!: string | null;

  @Column({ type: 'text', nullable: true })
  visitNotes!: string | null;

  @Column({ type: 'boolean', default: false })
  visitPaused!: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true })
  visitPausedReason!: string | null;

  @Column({ type: 'date', nullable: true })
  visitReopenOn!: string | null;

  /**
   * Đủ điều kiện công khai (QT-HS-01), tính lại mỗi khi dữ liệu liên quan đổi.
   * Trạng thái nhà vườn và tài khoản chủ được kiểm tra riêng ở mỗi truy vấn công khai (`activeFarmSql`).
   */
  @Column({ type: 'boolean', default: false })
  publicReady!: boolean;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
