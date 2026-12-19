import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

@Entity('farm_staff')
@Unique('farm_staff_accountId_key', ['accountId'])
@Index('idx_farm_staff_artisan', ['artisanId'])
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'farm_staff_accountId_fkey',
  onDelete: 'CASCADE',
})
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'farm_staff_artisanId_fkey',
  onDelete: 'CASCADE',
})
@ForeignKey('accounts', ['invitedById'], ['id'], {
  name: 'farm_staff_invitedById_fkey',
  onDelete: 'RESTRICT',
})
export class FarmStaff {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  accountId!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  title!: string | null;

  @Column({ type: 'uuid' })
  invitedById!: string;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
