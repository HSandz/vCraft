import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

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
@Index(['status', 'createdAt'])
@Index(['artisanId', 'status'])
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
