import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface FarmChangePayload {
  name?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  outsideArea?: boolean;
  bankCode?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
}

@Entity('farm_change_requests')
@Index('idx_farm_change_requests_artisan', ['artisanId', 'status'])
@Index('idx_farm_change_requests_status', ['status', 'createdAt'])
@Check('farm_change_requests_status_check', "(status IN ('pending', 'approved', 'rejected'))")
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'farm_change_requests_artisanId_fkey',
  onDelete: 'CASCADE',
})
@ForeignKey('accounts', ['reviewedById'], ['id'], {
  name: 'farm_change_requests_reviewedById_fkey',
  onDelete: 'SET NULL',
})
@ForeignKey('accounts', ['submittedById'], ['id'], {
  name: 'farm_change_requests_submittedById_fkey',
  onDelete: 'RESTRICT',
})
export class FarmChangeRequest {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'uuid' })
  submittedById!: string;

  @Column({ type: 'jsonb' })
  payloadJson!: FarmChangePayload;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status!: ChangeRequestStatus;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'text', nullable: true })
  reviewReason!: string | null;

  @Column({ type: 'uuid', nullable: true })
  reviewedById!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt!: Date | null;
}
