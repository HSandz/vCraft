import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Vai trò nội bộ: tài khoản của BQL và người giao hàng, không có quyền thành viên. */
export type StaffRole =
  'admin' | 'moderator' | 'coordinator' | 'finance_admin' | 'super_admin' | 'shipper';
/** Mọi người dùng tự đăng ký là `member`; nhà vườn là quyền gắn thêm (artisan_profiles). */
export type Role = 'member' | StaffRole;
/** Duyệt hồ sơ nhà vườn nằm ở `artisan_profiles.status`, không còn ở tài khoản. */
export type AccountStatus = 'active' | 'suspended';

@Entity('accounts')
@Index('IDX_ee66de6cdc53993296d1ceb8aa', ['email'], { unique: true })
@Check('account_status', "(status IN ('active', 'suspended'))")
@Check(
  'commercial_account_role',
  "(role IN ('member', 'admin', 'moderator', 'coordinator', 'finance_admin', 'super_admin', 'shipper'))",
)
export class Account {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Lưu chữ thường: email không phân biệt hoa thường (QT-TK-01). */
  @Column({ type: 'varchar', length: 254 })
  email!: string;

  @Column({ type: 'varchar', length: 255 })
  passwordHash!: string;

  @Column({ type: 'varchar', length: 16 })
  role!: Role;

  @Column({ type: 'varchar', length: 16 })
  status!: AccountStatus;

  @Column({ type: 'varchar', length: 120 })
  fullName!: string;

  /** Hỏi khi lưu địa chỉ/thanh toán hoặc nộp hồ sơ nhà vườn nên có thể chưa có. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  phone!: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  organization!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  emailVerifiedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  privacyConsentAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  anonymizedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  statusReason!: string | null;

  @Column({ type: 'int', default: 0 })
  failedLogins!: number;

  @Column({ type: 'timestamp', nullable: true })
  failedWindowStart!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  lockedUntil!: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
