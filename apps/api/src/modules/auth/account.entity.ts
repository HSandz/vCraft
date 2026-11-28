import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type Role =
  | 'buyer'
  | 'artisan'
  | 'artisan_staff'
  | 'admin'
  | 'moderator'
  | 'coordinator'
  | 'finance_admin'
  | 'super_admin'
  | 'shipper';
/** pending/rejected chỉ dùng cho nhà vườn (SRS 7.1). */
export type AccountStatus = 'pending' | 'rejected' | 'active' | 'suspended';

@Entity('accounts')
export class Account {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Lưu chữ thường: email không phân biệt hoa thường (QT-TK-01). */
  @Index({ unique: true })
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

  @Column({ type: 'varchar', length: 20 })
  phone!: string;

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
