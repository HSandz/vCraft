import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** CSDL chỉ giữ giá trị băm của mã phiên (KT-03). */
@Entity('sessions')
@Index('IDX_6fee377066ebeed22567e4390e', ['accountId'])
@Index('IDX_bace6c68efc156fddac9b14bda', ['tokenHash'], { unique: true })
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'fk_sessions_accountId',
  onDelete: 'CASCADE',
})
export class Session {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64 })
  tokenHash!: string;

  @Column({ type: 'uuid' })
  accountId!: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @Column({ type: 'timestamp' })
  lastActiveAt!: Date;

  /** Lúc phiên vượt bước xác thực hai yếu tố (TOTP hoặc mã email) của BQL tài chính/quản trị. */
  @Column({ type: 'timestamptz', nullable: true })
  factorVerifiedAt!: Date | null;

  /** SHA-256 của mã email bước hai đang chờ; null khi không có mã. */
  @Column({ type: 'text', nullable: true })
  factorEmailHash!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  factorEmailExpiresAt!: Date | null;
}
