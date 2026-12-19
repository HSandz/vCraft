import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Mã đặt lại mật khẩu (QT-TK-08). CSDL chỉ giữ SHA-256 của mã 32 byte ngẫu nhiên: đọc được bảng này không đủ
 * để đặt lại mật khẩu của ai. Mỗi tài khoản có tối đa một mã đang dùng (yêu cầu mới thay mã cũ).
 */
@Entity('password_reset_tokens')
@Index('IDX_password_reset_tokens_account', ['accountId'])
@Index('UQ_password_reset_tokens_hash', ['tokenHash'], { unique: true })
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'fk_password_reset_tokens_accountId',
  onDelete: 'CASCADE',
})
export class PasswordResetToken {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'varchar', length: 64 })
  tokenHash!: string;

  @Column({ type: 'timestamp' })
  expiresAt!: Date;

  /** Mã chỉ dùng một lần: đặt khi mật khẩu đã được đổi. */
  @Column({ type: 'timestamp', nullable: true })
  usedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

/**
 * Bộ đếm giới hạn tần suất theo khóa (SHA-256 của "email:…" hoặc "ip:…"), lưu trong CSDL để không mất khi dịch vụ
 * khởi động lại (bộ nhớ tiến trình sẽ bị xóa mỗi lần Render khởi động lại). Cửa sổ cố định: `windowStart` đặt
 * lại khi hết cửa sổ. Không lưu email hay IP dạng rõ.
 */
@Entity('rate_limit_buckets')
export class RateLimitBucket {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  key!: string;

  @Column({ type: 'timestamp' })
  windowStart!: Date;

  @Column({ type: 'int', default: 0 })
  count!: number;
}
