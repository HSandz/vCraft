import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('notifications')
@Index('IDX_8da0a4cd8d74c9fdcbe94afc70', ['accountId'])
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'fk_notifications_accountId',
  onDelete: 'CASCADE',
})
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'varchar', length: 40 })
  type!: string;

  @Column({ type: 'varchar', length: 160 })
  title!: string;

  @Column({ type: 'varchar', length: 400, nullable: true })
  body!: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  link!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  readAt!: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}
