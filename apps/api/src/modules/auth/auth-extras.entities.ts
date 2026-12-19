import { Column, Entity, ForeignKey, PrimaryColumn, Unique } from 'typeorm';

/** Khóa xác thực hai yếu tố (TOTP) của tài khoản BQL tài chính/quản trị; bí mật được mã hóa AES-GCM ở lớp ứng dụng. */
@Entity('account_factors')
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'account_factors_accountId_fkey',
  onDelete: 'CASCADE',
})
export class AccountFactor {
  @PrimaryColumn({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'text' })
  secret!: string;

  @Column({ type: 'timestamptz', nullable: true })
  enabledAt!: Date | null;

  @Column({ type: 'timestamptz' })
  setupExpiresAt!: Date;

  @Column({ type: 'bigint', default: -1 })
  lastCounter!: string;
}

/** Mã xác minh email của tài khoản; chỉ lưu băm SHA-256 của mã. */
@Entity('email_verification_tokens')
@Unique('email_verification_tokens_tokenHash_key', ['tokenHash'])
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'email_verification_tokens_accountId_fkey',
  onDelete: 'CASCADE',
})
export class EmailVerificationToken {
  @PrimaryColumn({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'varchar', length: 64 })
  tokenHash!: string;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;
}
