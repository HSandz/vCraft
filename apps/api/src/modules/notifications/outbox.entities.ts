import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type NotificationOutboxChannel = 'email' | 'zalo_sms';
export type NotificationOutboxStatus = 'pending' | 'sent' | 'failed';

/** Hộp thư đi của thông báo ngoài hệ thống (email/SMS) có thử lại. */
@Entity('notification_outbox')
@Index('notification_outbox_due', ['nextAttemptAt', 'id'], { where: "(status = 'pending')" })
@Check('notification_outbox_attempts_check', '((attempts >= 0) AND (attempts <= 5))')
@Check('notification_outbox_channel_check', "(channel IN ('email', 'zalo_sms'))")
@Check('notification_outbox_status_check', "(status IN ('pending', 'sent', 'failed'))")
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'notification_outbox_accountId_fkey',
  onDelete: 'CASCADE',
})
export class NotificationOutbox {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'varchar', length: 16 })
  channel!: NotificationOutboxChannel;

  @Column({ type: 'varchar', length: 64 })
  eventType!: string;

  @Column({ type: 'varchar', length: 254 })
  recipient!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  subject!: string | null;

  @Column({ type: 'jsonb' })
  payloadJson!: unknown;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status!: NotificationOutboxStatus;

  @Column({ type: 'int', default: 0 })
  attempts!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  nextAttemptAt!: Date;

  @Column({ type: 'text', nullable: true })
  lastError!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  sentAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Tùy chọn nhận thông báo của từng tài khoản. */
@Entity('notification_preferences')
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'notification_preferences_accountId_fkey',
  onDelete: 'CASCADE',
})
export class NotificationPreference {
  @PrimaryColumn({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'boolean', default: true })
  emailOrders!: boolean;

  @Column({ type: 'boolean', default: true })
  emailDisputes!: boolean;

  @Column({ type: 'boolean', default: true })
  emailPayouts!: boolean;

  @Column({ type: 'boolean', default: false })
  emailMarketing!: boolean;

  @Column({ type: 'boolean', default: false })
  zaloOrders!: boolean;

  @Column({ type: 'boolean', default: true })
  zaloUrgent!: boolean;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
