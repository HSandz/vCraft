import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm';

/** Khóa idempotency 24 giờ của lệnh ghi (tài khoản, đường dẫn, UUID) kèm băm nội dung và phản hồi đã lưu. */
@Entity('idempotency_keys')
@Index('idempotency_keys_expiry', ['expiresAt'])
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'idempotency_keys_accountId_fkey',
  onDelete: 'CASCADE',
})
export class IdempotencyKey {
  @PrimaryColumn({ type: 'uuid' })
  key!: string;

  @PrimaryColumn({ type: 'uuid' })
  accountId!: string;

  @PrimaryColumn({ type: 'varchar', length: 250 })
  route!: string;

  @Column({ type: 'varchar', length: 64 })
  requestHash!: string;

  @Column({ type: 'int' })
  statusCode!: number;

  @Column({ type: 'jsonb' })
  responseBody!: unknown;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;
}
